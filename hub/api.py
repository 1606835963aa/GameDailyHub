from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from hub.adapters.delta_force import DeltaAction, DeltaForceNasAdapter
from hub.adapters.maa_petit import MaaPetitAdapter, calculate_market_plan
from hub.adapters.zzz_onedragon import ZzzOneDragonAdapter, build_zzz_stamina_brief
from hub.config import PROJECT_ROOT, load_config, save_local_config
from hub.models import (
    AppConfig,
    PetitStore,
    PostAction,
    RunnerKey,
    ScheduleConfig,
    ZzzPlansStore,
)
from hub.scheduler import PcSerialScheduler
from hub.storage import DataStore

CN_TZ = timezone(timedelta(hours=8))
UI_DIR = PROJECT_ROOT / "ui"


class DeltaActionRequest(BaseModel):
    action: DeltaAction
    reason: str = ""


class TriggerQueueRequest(BaseModel):
    queue: list[RunnerKey] | None = None
    post_action: PostAction | None = None
    cooldown_seconds: int | None = None
    source: str = "桌面端一键接管"


class SingleLaunchRequest(BaseModel):
    runner: RunnerKey


def create_app(
    *,
    data_dir: Path | None = None,
    config_path: Path | None = None,
    dry_run_scheduler: bool = False,
    start_timer: bool = True,
) -> FastAPI:
    app = FastAPI(title="Game Daily Hub", version="0.1.0")
    store = DataStore(data_dir=data_dir)
    cfg_box: dict[str, AppConfig] = {"cfg": load_config(config_path)}

    def get_cfg() -> AppConfig:
        return cfg_box["cfg"]

    scheduler = PcSerialScheduler(store, get_cfg, dry_run=dry_run_scheduler)
    if start_timer:
        scheduler.start_timer_loop()

    app.state.store = store
    app.state.scheduler = scheduler
    app.state.config_path = config_path

    def _build_manual_todos(
        delta: dict[str, Any],
        petit_store: PetitStore,
        zzz_brief: dict[str, Any],
    ) -> list[dict[str, str]]:
        todos: list[dict[str, str]] = []
        if delta.get("stash_alert"):
            todos.append(
                {
                    "game": "三角洲行动",
                    "priority": "high",
                    "text": "检测到特勤处仓库满仓告警，请抽空手动上线清仓。",
                }
            )
        if not delta.get("reachable"):
            todos.append(
                {
                    "game": "三角洲行动",
                    "priority": "medium",
                    "text": str(delta.get("error") or "NAS 控制台当前不可达，请检查绿联 NAS 网络或地址。"),
                }
            )

        today = datetime.now(CN_TZ).date()
        for evt in petit_store.events:
            if evt.completed or not evt.end_date:
                continue
            try:
                end_d = datetime.strptime(evt.end_date, "%Y-%m-%d").date()
                days_left = (end_d - today).days
                if 0 <= days_left <= 3:
                    todos.append(
                        {
                            "game": "星布谷地",
                            "priority": "high",
                            "text": f"活动「{evt.title}」还剩 {days_left} 天截止，记得手动收尾。",
                        }
                    )
            except ValueError:
                pass

        if zzz_brief.get("recommendation"):
            todos.append(
                {
                    "game": "绝区零",
                    "priority": "normal",
                    "text": str(zzz_brief["recommendation"]),
                }
            )
        return todos

    @app.get("/healthz")
    def healthz() -> dict[str, Any]:
        return {"ok": True, "version": "0.1.0"}

    @app.get("/api/dashboard")
    def get_dashboard() -> dict[str, Any]:
        cfg = get_cfg()
        delta = DeltaForceNasAdapter(cfg.runners.delta_force_nas).get_status()
        petit_runner = MaaPetitAdapter(cfg.runners.maa_petit).get_status()
        zzz_runner = ZzzOneDragonAdapter(cfg.runners.zzz_onedragon).get_status()

        zzz_store = store.load_zzz_plans()
        zzz_brief = build_zzz_stamina_brief(zzz_store)
        petit_store = store.load_petit_store()
        petit_market = calculate_market_plan(petit_store)
        sched_snap = scheduler.get_snapshot()

        return {
            "server_time": datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M:%S"),
            "delta_force": delta,
            "maa_petit": petit_runner,
            "zzz_onedragon": zzz_runner,
            "zzz_brief": zzz_brief,
            "petit_market_summary": {
                "remaining_quota": petit_market["remaining_quota"],
                "total_best_revenue": petit_market["total_best_revenue"],
                "extra_gain_vs_home": petit_market["extra_gain_vs_home"],
                "active_events": sum(1 for e in petit_store.events if not e.completed),
            },
            "scheduler": sched_snap,
            "manual_todos": _build_manual_todos(delta, petit_store, zzz_brief),
        }

    # --- 三角洲 NAS 控制 ---
    @app.post("/api/delta/action")
    def post_delta_action(req: DeltaActionRequest) -> dict[str, Any]:
        res = DeltaForceNasAdapter(get_cfg().runners.delta_force_nas).trigger_action(
            req.action, reason=req.reason
        )
        if not res.get("ok"):
            raise HTTPException(status_code=502, detail=res.get("error") or res.get("message") or "NAS 请求失败")
        return res

    # --- 绝区零养成计划 ---
    @app.get("/api/zzz/plans")
    def get_zzz_plans() -> dict[str, Any]:
        zzz_store = store.load_zzz_plans()
        chars = []
        for c in sorted(zzz_store.characters, key=lambda x: x.priority):
            d = c.model_dump(mode="json")
            d["overall_progress"] = c.overall_progress()
            for mat_dict, mat_obj in zip(d["materials"], c.materials):
                mat_dict["progress_pct"] = mat_obj.progress_pct
            chars.append(d)
        return {
            "daily_stamina_budget": zzz_store.daily_stamina_budget,
            "characters": chars,
            "brief": build_zzz_stamina_brief(zzz_store),
        }

    @app.put("/api/zzz/plans")
    def put_zzz_plans(payload: ZzzPlansStore) -> dict[str, Any]:
        store.save_zzz_plans(payload)
        return get_zzz_plans()

    # --- 星布谷地活动日历 & 格连菜市行情 ---
    @app.get("/api/petit/planner")
    def get_petit_planner() -> dict[str, Any]:
        petit_store = store.load_petit_store()
        return {
            "store": petit_store.model_dump(mode="json"),
            "market_plan": calculate_market_plan(petit_store),
            "runner": MaaPetitAdapter(get_cfg().runners.maa_petit).get_status(),
        }

    @app.put("/api/petit/planner")
    def put_petit_planner(payload: PetitStore) -> dict[str, Any]:
        store.save_petit_store(payload)
        return get_petit_planner()

    # --- PC 定时接管与串行调度 ---
    @app.get("/api/scheduler")
    def get_scheduler_state() -> dict[str, Any]:
        return scheduler.get_snapshot()

    @app.put("/api/scheduler/config")
    def put_scheduler_config(payload: ScheduleConfig) -> dict[str, Any]:
        store.save_schedule(payload)
        return scheduler.get_snapshot()

    @app.post("/api/scheduler/trigger")
    def post_scheduler_trigger(req: TriggerQueueRequest) -> dict[str, Any]:
        ok, msg = scheduler.trigger_queue(
            queue=req.queue,
            post_action=req.post_action,
            cooldown_seconds=req.cooldown_seconds,
            source=req.source,
        )
        if not ok:
            raise HTTPException(status_code=409, detail=msg)
        return {"ok": True, "message": msg, "scheduler": scheduler.get_snapshot()}

    @app.post("/api/scheduler/stop")
    def post_scheduler_stop() -> dict[str, Any]:
        ok, msg = scheduler.stop_current()
        return {"ok": ok, "message": msg, "scheduler": scheduler.get_snapshot()}

    @app.post("/api/runners/launch")
    def post_launch_single(req: SingleLaunchRequest) -> dict[str, Any]:
        ok, msg = scheduler.trigger_queue(
            queue=[req.runner],
            post_action="none",
            cooldown_seconds=0,
            source=f"单游戏拉起 ({req.runner})",
        )
        if not ok:
            raise HTTPException(status_code=409, detail=msg)
        return {"ok": True, "message": msg}

    # --- 本机运行器与连接设置 ---
    @app.get("/api/settings")
    def get_settings() -> dict[str, Any]:
        return get_cfg().model_dump(mode="json")

    @app.put("/api/settings")
    def put_settings(payload: AppConfig) -> dict[str, Any]:
        save_local_config(payload, config_path=config_path)
        cfg_box["cfg"] = payload
        return {"ok": True, "settings": payload.model_dump(mode="json")}

    if UI_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(UI_DIR)), name="ui-assets")

        @app.get("/")
        def serve_index() -> FileResponse:
            return FileResponse(str(UI_DIR / "index.html"))

    return app

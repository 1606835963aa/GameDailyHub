from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from hub.config import PROJECT_ROOT
from hub.models import CropPriceEntry, MaaPetitConfig, PetitStore, resolve_project_path

CN_TZ = timezone(timedelta(hours=8))


def _is_process_running(exe_name: str) -> bool:
    try:
        out = subprocess.check_output(
            ["tasklist", "/FI", f"IMAGENAME eq {exe_name}", "/NH"],
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=4,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return exe_name.lower() in out.lower()
    except Exception:
        return False


def compute_petit_timers(now: datetime | None = None) -> dict[str, Any]:
    """计算《星布谷地》06:00 日切与格连菜市 12:00 / 20:00 刷价倒计时（服务器东八区）。"""
    cur = (now or datetime.now(CN_TZ)).astimezone(CN_TZ)

    next_reset = cur.replace(hour=6, minute=0, second=0, microsecond=0)
    if cur >= next_reset:
        next_reset += timedelta(days=1)

    market_candidates = [
        cur.replace(hour=12, minute=0, second=0, microsecond=0),
        cur.replace(hour=20, minute=0, second=0, microsecond=0),
        (cur + timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0),
    ]
    next_market = next(t for t in market_candidates if t > cur)
    market_slot = "12:00 午市" if next_market.hour == 12 else "20:00 晚市"

    return {
        "server_time": cur.strftime("%Y-%m-%d %H:%M:%S"),
        "next_daily_reset_at": next_reset.strftime("%Y-%m-%d %H:%M"),
        "next_daily_reset_sec": int((next_reset - cur).total_seconds()),
        "next_market_at": next_market.strftime("%Y-%m-%d %H:%M"),
        "next_market_slot": market_slot,
        "next_market_sec": int((next_market - cur).total_seconds()),
    }


def calculate_market_plan(store: PetitStore) -> dict[str, Any]:
    """根据格连菜市每日 200 收购上限，计算本星卖 vs 好友串门卖的最优出货方案。"""
    remaining_quota = max(0, store.daily_sell_limit - store.sold_today)
    ranked: list[dict[str, Any]] = []

    for crop in store.crops:
        season_factor = 1.0 if crop.in_season else 0.5
        home_unit = round(crop.base_price * crop.home_multiplier * season_factor, 1)
        friend_unit = round(crop.base_price * crop.friend_multiplier * season_factor, 1)
        best_channel = "friend" if friend_unit > home_unit else "home"
        best_unit = max(home_unit, friend_unit)
        extra_per_unit = round(max(0.0, friend_unit - home_unit), 1)
        ranked.append(
            {
                "id": crop.id,
                "crop_name": crop.crop_name,
                "stock": crop.stock,
                "in_season": crop.in_season,
                "home_multiplier": crop.home_multiplier,
                "friend_multiplier": crop.friend_multiplier,
                "home_unit_price": home_unit,
                "friend_unit_price": friend_unit,
                "best_channel": best_channel,
                "best_unit_price": best_unit,
                "extra_per_unit": extra_per_unit,
            }
        )

    # 按最优单价降序，优先把宝贵的每日 200 配额留给单价最高的作物
    ranked.sort(key=lambda x: x["best_unit_price"], reverse=True)

    quota_left = remaining_quota
    total_best_revenue = 0.0
    total_home_baseline = 0.0

    for item in ranked:
        sell_qty = min(item["stock"], quota_left)
        quota_left -= sell_qty
        best_rev = round(sell_qty * item["best_unit_price"], 1)
        home_rev = round(sell_qty * item["home_unit_price"], 1)
        item["recommended_qty"] = sell_qty
        item["estimated_revenue"] = best_rev
        item["extra_vs_home"] = round(best_rev - home_rev, 1)
        total_best_revenue += best_rev
        total_home_baseline += home_rev

    return {
        "daily_sell_limit": store.daily_sell_limit,
        "sold_today": store.sold_today,
        "remaining_quota": remaining_quota,
        "total_best_revenue": round(total_best_revenue, 1),
        "extra_gain_vs_home": round(total_best_revenue - total_home_baseline, 1),
        "items": ranked,
    }


class MaaPetitAdapter:
    """《星布谷地》MaaPetit 本地运行器只读状态读取与受控启动适配器。"""

    def __init__(self, cfg: MaaPetitConfig, project_root: Path | None = None) -> None:
        self.cfg = cfg
        self.project_root = project_root or PROJECT_ROOT

    @property
    def root_dir(self) -> Path:
        return resolve_project_path(self.project_root, self.cfg.root_dir)

    @property
    def exe_path(self) -> Path:
        return resolve_project_path(self.project_root, self.cfg.exe_path)

    def get_status(self) -> dict[str, Any]:
        installed = self.exe_path.is_file()
        running = _is_process_running(self.exe_path.name) if installed else False
        version = ""
        instances: list[dict[str, Any]] = []
        last_log_time = ""

        iface_path = self.root_dir / "interface.json"
        if iface_path.is_file():
            try:
                version = str(json.loads(iface_path.read_text(encoding="utf-8")).get("version", ""))
            except Exception:
                pass

        mxu_cfg = self.root_dir / "config" / "mxu-MaaPetit.json"
        if mxu_cfg.is_file():
            try:
                raw = json.loads(mxu_cfg.read_text(encoding="utf-8"))
                for inst in raw.get("instances", []):
                    tasks = inst.get("tasks", [])
                    enabled_count = sum(1 for t in tasks if t.get("enabled"))
                    instances.append(
                        {
                            "name": inst.get("name", "未命名页签"),
                            "total_tasks": len(tasks),
                            "enabled_tasks": enabled_count,
                        }
                    )
            except Exception:
                pass

        log_file = self.root_dir / "debug" / "maafw.log"
        if log_file.is_file():
            mtime = datetime.fromtimestamp(log_file.stat().st_mtime, tz=CN_TZ)
            last_log_time = mtime.strftime("%Y-%m-%d %H:%M")

        return {
            "enabled": self.cfg.enabled,
            "installed": installed,
            "running": running,
            "version": version or "unknown",
            "exe_path": str(self.exe_path),
            "web_url": self.cfg.web_url,
            "daily_instance": self.cfg.daily_instance,
            "instances": instances,
            "last_log_time": last_log_time,
            "timers": compute_petit_timers(),
        }

    def launch(self) -> subprocess.Popen[Any]:
        if not self.exe_path.is_file():
            raise FileNotFoundError(f"未找到 MaaPetit 可执行文件: {self.exe_path}")
        return subprocess.Popen(
            [str(self.exe_path)],
            cwd=str(self.root_dir),
        )

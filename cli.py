"""Game Daily Hub 命令行入口（供用户与 AI 助手直接查看简报、改计划、触发一键接管）。"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

import httpx

from hub.adapters.delta_force import DeltaForceNasAdapter
from hub.adapters.maa_petit import MaaPetitAdapter, calculate_market_plan
from hub.adapters.zzz_onedragon import ZzzOneDragonAdapter, build_zzz_stamina_brief
from hub.config import load_config
from hub.storage import DataStore


def _print_json(data: Any) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def cmd_summary(as_json: bool) -> int:
    cfg = load_config()
    store = DataStore()
    delta = DeltaForceNasAdapter(cfg.runners.delta_force_nas).get_status()
    petit = MaaPetitAdapter(cfg.runners.maa_petit).get_status()
    zzz = ZzzOneDragonAdapter(cfg.runners.zzz_onedragon).get_status()
    zzz_brief = build_zzz_stamina_brief(store.load_zzz_plans())
    market = calculate_market_plan(store.load_petit_store())
    sched = store.load_schedule().model_dump(mode="json")

    payload = {
        "delta_force": {
            "reachable": delta.get("reachable"),
            "account_label": delta.get("account_label"),
            "status_note": delta.get("status_note"),
            "benches": delta.get("benches"),
        },
        "maa_petit": {
            "installed": petit.get("installed"),
            "version": petit.get("version"),
            "timers": petit.get("timers"),
            "market_remaining_quota": market["remaining_quota"],
            "market_best_revenue": market["total_best_revenue"],
        },
        "zzz": {
            "installed": zzz.get("installed"),
            "initialized": zzz.get("initialized"),
            "recommendation": zzz_brief.get("recommendation"),
        },
        "schedule": sched,
    }
    if as_json:
        _print_json(payload)
        return 0

    print("=== Game Daily Hub 今日简报 ===")
    print(f"[三角洲 NAS] 连通={delta.get('reachable')} | {delta.get('account_label', '')} | {delta.get('status_note', delta.get('error', ''))}")
    t = petit.get("timers", {})
    print(f"[星布谷地] 已安装={petit.get('installed')} (v{petit.get('version')}) | 下次日切 {t.get('next_daily_reset_at')} | 下次刷价 {t.get('next_market_at')} ({t.get('next_market_slot')})")
    print(f"[绝区零] 已安装={zzz.get('installed')} | {zzz_brief.get('recommendation')}")
    print(f"[定时接管] 启用={sched['enabled']} | 时间={sched['daily_time']} | 队列={sched['queue']} | 收尾={sched['post_action']}")
    return 0


def cmd_delta(action: str) -> int:
    cfg = load_config()
    res = DeltaForceNasAdapter(cfg.runners.delta_force_nas).trigger_action(action)  # type: ignore[arg-type]
    _print_json(res)
    return 0 if res.get("ok") else 1


def cmd_run_now(post_action: str | None) -> int:
    cfg = load_config()
    url = f"http://{cfg.hub.host}:{cfg.hub.port}/api/scheduler/trigger"
    body: dict[str, Any] = {"source": "AI / CLI 指令一键开肝"}
    if post_action:
        body["post_action"] = post_action
    try:
        resp = httpx.post(url, json=body, timeout=5.0, trust_env=False)
        _print_json(resp.json())
        return 0 if resp.is_success else 1
    except Exception as exc:
        print(f"连接运行中的桌面总控失败（请先启动 GameDailyHub 桌面软件）: {exc}", file=sys.stderr)
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Game Daily Hub CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_sum = sub.add_parser("summary", help="查看三款游戏今日状态与规划简报")
    p_sum.add_argument("--json", action="store_true", help="以 JSON 格式输出（方便 AI 解析）")

    p_delta = sub.add_parser("delta", help="控制绿联 NAS 三角洲自动收菜")
    p_delta.add_argument("action", choices=["pause", "resume", "start_loop", "stop_loop", "run_once"])

    p_run = sub.add_parser("run-now", help="向运行中的桌面总控下发一键顺序开肝指令")
    p_run.add_argument("--post-action", choices=["none", "screen_off", "sleep"], default=None)

    args = parser.parse_args()
    if args.command == "summary":
        return cmd_summary(args.json)
    if args.command == "delta":
        return cmd_delta(args.action)
    if args.command == "run-now":
        return cmd_run_now(args.post_action)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

from __future__ import annotations

import time
from typing import Any, Literal

import httpx

from hub.models import DeltaForceNasConfig

DeltaAction = Literal["pause", "resume", "start_loop", "stop_loop", "run_once", "refresh_profits"]

BENCH_LABELS = {
    "tech": "技术中心",
    "work": "工作台",
    "medical": "制药台",
    "armor": "防具台",
}


class DeltaForceNasAdapter:
    """《三角洲行动》绿联 NAS MaaDeltaForce-NAS HTTP 适配器。"""

    def __init__(self, cfg: DeltaForceNasConfig) -> None:
        self.cfg = cfg

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.cfg.password:
            headers["Authorization"] = f"Bearer {self.cfg.password}"
        return headers

    def is_configured(self) -> bool:
        url = self.cfg.base_url.strip()
        return bool(self.cfg.enabled and url and "192.168.x.x" not in url)

    def get_status(self, timeout: float = 3.5) -> dict[str, Any]:
        if not self.is_configured():
            return {
                "enabled": self.cfg.enabled,
                "configured": False,
                "reachable": False,
                "base_url": self.cfg.base_url,
                "error": "尚未在「定时与设置」中填写绿联 NAS 局域网地址",
                "benches": [],
            }

        try:
            with httpx.Client(timeout=timeout, trust_env=False) as client:
                resp = client.get(f"{self.cfg.base_url}/api/status", headers=self._headers())
                resp.raise_for_status()
                raw = resp.json()
        except Exception as exc:
            return {
                "enabled": self.cfg.enabled,
                "configured": True,
                "reachable": False,
                "base_url": self.cfg.base_url,
                "error": f"连接 NAS 控制台失败: {exc}",
                "benches": [],
            }

        state = raw.get("state") or {}
        benches_raw = raw.get("benches") or {}
        metrics = raw.get("metrics") or {}
        stash_alert = raw.get("stash_alert") or {}
        now_ts = float(raw.get("server_ts") or time.time())

        benches_list: list[dict[str, Any]] = []
        for key, label in BENCH_LABELS.items():
            info = benches_raw.get(key) or {}
            finish_ts = float(info.get("finish_ts") or 0)
            rem_sec = max(0, int(finish_ts - now_ts)) if finish_ts > 0 else 0
            benches_list.append(
                {
                    "key": key,
                    "label": label,
                    "status": info.get("status") or "unknown",
                    "note": info.get("note") or "",
                    "remaining_sec": rem_sec,
                }
            )

        return {
            "enabled": self.cfg.enabled,
            "configured": True,
            "reachable": True,
            "base_url": self.cfg.base_url,
            "scheduler_status": state.get("status", "unknown"),
            "status_note": state.get("status_note", ""),
            "loop_enabled": bool(state.get("loop_enabled")),
            "paused": bool(state.get("paused")),
            "pause_reason": state.get("pause_reason", ""),
            "next_wake_in_sec": int(state.get("next_wake_in_sec") or 0),
            "last_run_at": state.get("last_run_at", ""),
            "last_run_result": state.get("last_run_result", ""),
            "account_online": bool(state.get("account_online")),
            "account_state": state.get("account_state", "offline"),
            "account_label": state.get("account_label", "未知"),
            "account_note": state.get("account_note", ""),
            "container_mem_mb": metrics.get("container_mem_mb"),
            "stash_alert": stash_alert,
            "benches": benches_list,
        }

    def trigger_action(self, action: DeltaAction, reason: str = "") -> dict[str, Any]:
        if not self.is_configured():
            return {"ok": False, "error": "NAS 地址未配置"}

        payload: dict[str, Any] = {"action": action}
        if reason:
            payload["reason"] = reason

        try:
            with httpx.Client(timeout=8.0, trust_env=False) as client:
                resp = client.post(
                    f"{self.cfg.base_url}/api/action",
                    json=payload,
                    headers=self._headers(),
                )
                data = resp.json()
                data.setdefault("ok", resp.is_success)
                return data
        except Exception as exc:
            return {"ok": False, "error": f"调用 NAS 控制接口失败: {exc}"}

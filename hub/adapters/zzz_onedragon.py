from __future__ import annotations

import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from hub.config import PROJECT_ROOT
from hub.models import ZzzOneDragonConfig, ZzzPlansStore, resolve_project_path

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


def build_zzz_stamina_brief(store: ZzzPlansStore) -> dict[str, Any]:
    """基于养成队列优先级与材料/驱动盘缺口，自动生成今日 240 体力优先建议。"""
    if not store.characters:
        return {
            "daily_stamina_budget": store.daily_stamina_budget,
            "primary_character": None,
            "recommendation": "尚未添加绝区零养成角色，点击「新增角色计划」或让 AI 按攻略写入即可自动排期。",
            "top_gaps": [],
        }

    ordered = sorted(store.characters, key=lambda c: c.priority)
    top = ordered[0]
    gaps: list[dict[str, Any]] = []

    for m in top.materials:
        missing = max(0, m.required - m.owned)
        if missing > 0:
            gaps.append(
                {
                    "type": "material",
                    "label": m.name,
                    "missing": missing,
                    "progress_pct": m.progress_pct,
                    "stage": m.farm_stage or "实战模拟室",
                }
            )

    ungraduated_discs = [d for d in top.discs if d.status != "graduated"]
    if ungraduated_discs:
        slots = " / ".join(f"{d.slot}号位" for d in ungraduated_discs[:3])
        gaps.append(
            {
                "type": "disc",
                "label": f"驱动盘待提升（{slots} 等 {len(ungraduated_discs)} 件）",
                "missing": len(ungraduated_discs),
                "progress_pct": round(((6 - len(ungraduated_discs)) / 6.0) * 100.0, 1),
                "stage": f"定期清剿 · {top.recommended_sets or '目标套装'}",
            }
        )

    if gaps:
        first_gap = gaps[0]
        rec = f"优先培养【{top.name}】：今日 {store.daily_stamina_budget} 体力建议主刷「{first_gap['stage']}」（补齐 {first_gap['label']}）"
    else:
        rec = f"【{top.name}】当前计划项已全部达标！可将下一位角色设为优先级 1。"

    return {
        "daily_stamina_budget": store.daily_stamina_budget,
        "primary_character": {
            "id": top.id,
            "name": top.name,
            "overall_progress": top.overall_progress(),
            "stamina_focus": top.stamina_focus,
        },
        "recommendation": rec,
        "top_gaps": gaps[:4],
    }


class ZzzOneDragonAdapter:
    """《绝区零》ZenlessZoneZero-OneDragon 本地运行器适配器。"""

    def __init__(self, cfg: ZzzOneDragonConfig, project_root: Path | None = None) -> None:
        self.cfg = cfg
        self.project_root = project_root or PROJECT_ROOT

    @property
    def root_dir(self) -> Path:
        return resolve_project_path(self.project_root, self.cfg.root_dir)

    @property
    def launcher_path(self) -> Path:
        return resolve_project_path(self.project_root, self.cfg.launcher_path)

    def get_status(self) -> dict[str, Any]:
        installed = self.launcher_path.is_file()
        path_ascii_safe = not any("\u4e00" <= ch <= "\u9fff" for ch in str(self.root_dir)) and (
            " " not in str(self.root_dir)
        )
        running = _is_process_running(self.launcher_path.name) if installed else False
        config_dir = self.root_dir / "config"
        initialized = config_dir.is_dir() and any(config_dir.glob("*.yml"))

        last_log_time = ""
        log_dir = self.root_dir / ".log"
        if log_dir.is_dir():
            logs = sorted(log_dir.glob("*.log"), key=lambda p: p.stat().st_mtime, reverse=True)
            if logs:
                last_log_time = datetime.fromtimestamp(logs[0].stat().st_mtime, tz=CN_TZ).strftime(
                    "%Y-%m-%d %H:%M"
                )

        return {
            "enabled": self.cfg.enabled,
            "installed": installed,
            "path_ascii_safe": path_ascii_safe,
            "initialized": initialized,
            "running": running,
            "launcher_path": str(self.launcher_path),
            "last_log_time": last_log_time,
        }

    def launch(self) -> subprocess.Popen[Any]:
        if not self.launcher_path.is_file():
            raise FileNotFoundError(f"未找到绝区零一条龙启动器: {self.launcher_path}")
        if any("\u4e00" <= ch <= "\u9fff" for ch in str(self.root_dir)) or " " in str(self.root_dir):
            raise ValueError(f"绝区零一条龙禁止在含中文或空格的路径中启动: {self.root_dir}")
        return subprocess.Popen(
            [str(self.launcher_path)],
            cwd=str(self.root_dir),
        )

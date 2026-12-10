from __future__ import annotations

import os
from pathlib import Path

import yaml

from hub.models import AppConfig

PROJECT_ROOT = Path(__file__).resolve().parent.parent
LOCAL_CONFIG_PATH = PROJECT_ROOT / "config" / "local.yaml"
EXAMPLE_CONFIG_PATH = PROJECT_ROOT / "config" / "runners.example.yaml"


def load_config(config_path: Path | None = None) -> AppConfig:
    """加载本地配置；优先读 config/local.yaml，不存在时回退至 runners.example.yaml。"""
    target = config_path or (LOCAL_CONFIG_PATH if LOCAL_CONFIG_PATH.is_file() else EXAMPLE_CONFIG_PATH)
    if not target.is_file():
        return AppConfig()
    raw = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    return AppConfig.model_validate(raw)


def save_local_config(cfg: AppConfig, config_path: Path | None = None) -> Path:
    """原子写入 config/local.yaml（已加入 .gitignore，不会泄露个人地址或凭据）。"""
    target = config_path or LOCAL_CONFIG_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target.with_suffix(".yaml.tmp")
    content = yaml.safe_dump(cfg.model_dump(mode="json"), allow_unicode=True, sort_keys=False)
    tmp_path.write_text(content, encoding="utf-8")
    os.replace(tmp_path, target)
    return target

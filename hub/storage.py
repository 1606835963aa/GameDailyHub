from __future__ import annotations

import json
import os
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from hub.config import PROJECT_ROOT
from hub.models import PetitStore, ScheduleConfig, ZzzPlansStore

T = TypeVar("T", bound=BaseModel)


class DataStore:
    """结构化 JSON 持久化层（带原子写入与示例模板回退）。"""

    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = data_dir or (PROJECT_ROOT / "data")
        self.data_dir.mkdir(parents=True, exist_ok=True)

    def _load_model(self, filename: str, example_filename: str, model_cls: type[T]) -> T:
        live_path = self.data_dir / filename
        example_path = self.data_dir / example_filename
        src = live_path if live_path.is_file() else example_path
        if not src.is_file():
            return model_cls()
        raw = json.loads(src.read_text(encoding="utf-8"))
        return model_cls.model_validate(raw)

    def _save_model(self, filename: str, model: BaseModel) -> Path:
        live_path = self.data_dir / filename
        tmp_path = live_path.with_suffix(".json.tmp")
        tmp_path.write_text(
            json.dumps(model.model_dump(mode="json"), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(tmp_path, live_path)
        return live_path

    def load_zzz_plans(self) -> ZzzPlansStore:
        return self._load_model("zzz_plans.json", "zzz_plans.example.json", ZzzPlansStore)

    def save_zzz_plans(self, store: ZzzPlansStore) -> Path:
        return self._save_model("zzz_plans.json", store)

    def load_petit_store(self) -> PetitStore:
        return self._load_model("petit_calendar.json", "petit_calendar.example.json", PetitStore)

    def save_petit_store(self, store: PetitStore) -> Path:
        return self._save_model("petit_calendar.json", store)

    def load_schedule(self) -> ScheduleConfig:
        return self._load_model("schedule.json", "schedule.example.json", ScheduleConfig)

    def save_schedule(self, cfg: ScheduleConfig) -> Path:
        return self._save_model("schedule.json", cfg)

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, field_validator

# ============================================================
# 1. 运行器与总控配置模型
# ============================================================


class HubSettings(BaseModel):
    host: str = "127.0.0.1"
    port: int = Field(default=18100, ge=1024, le=65535)


class DeltaForceNasConfig(BaseModel):
    enabled: bool = True
    base_url: str = "http://192.168.x.x:18080"
    password: str = ""
    dnd_windows: list[str] = Field(default_factory=lambda: ["20:00-23:59"])

    @field_validator("base_url")
    @classmethod
    def _strip_slash(cls, v: str) -> str:
        return v.strip().rstrip("/")


class MaaPetitConfig(BaseModel):
    enabled: bool = True
    root_dir: str = "runners/MaaPetit"
    exe_path: str = "runners/MaaPetit/MaaPetit.exe"
    web_url: str = "http://127.0.0.1:12701"
    daily_instance: str = "日常领奖"


class ZzzOneDragonConfig(BaseModel):
    enabled: bool = True
    root_dir: str = "runners/ZenlessZoneZero-OneDragon"
    launcher_path: str = "runners/ZenlessZoneZero-OneDragon/OneDragon-RuntimeLauncher.exe"


class RunnersConfig(BaseModel):
    delta_force_nas: DeltaForceNasConfig = Field(default_factory=DeltaForceNasConfig)
    maa_petit: MaaPetitConfig = Field(default_factory=MaaPetitConfig)
    zzz_onedragon: ZzzOneDragonConfig = Field(default_factory=ZzzOneDragonConfig)


class NotificationConfig(BaseModel):
    webhook_url: str = ""


class AppConfig(BaseModel):
    hub: HubSettings = Field(default_factory=HubSettings)
    runners: RunnersConfig = Field(default_factory=RunnersConfig)
    notifications: NotificationConfig = Field(default_factory=NotificationConfig)


# ============================================================
# 2. 定时接管调度模型
# ============================================================

RunnerKey = Literal["zzz_onedragon", "maa_petit"]
PostAction = Literal["none", "screen_off", "sleep"]
SchedulerPhase = Literal["idle", "running", "stopping", "error"]


class ScheduleConfig(BaseModel):
    enabled: bool = False
    daily_time: str = "07:30"  # HH:MM，固定时间将电脑交给总控
    weekdays: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5, 6, 7])  # 1=周一 ... 7=周日
    queue: list[RunnerKey] = Field(default_factory=lambda: ["zzz_onedragon", "maa_petit"])
    cooldown_seconds: int = Field(default=15, ge=0, le=300)
    post_action: PostAction = "none"
    last_triggered_date: str = ""  # YYYY-MM-DD，避免同一天重复触发

    @field_validator("daily_time")
    @classmethod
    def _validate_hhmm(cls, v: str) -> str:
        parts = v.strip().split(":")
        if len(parts) != 2:
            raise ValueError("daily_time 必须为 HH:MM 格式")
        hh, mm = int(parts[0]), int(parts[1])
        if not (0 <= hh <= 23 and 0 <= mm <= 59):
            raise ValueError("daily_time 小时或分钟超出范围")
        return f"{hh:02d}:{mm:02d}"


# ============================================================
# 3. 绝区零角色养成规划模型
# ============================================================

DiscStatus = Literal["empty", "transition", "graduated"]


class MaterialItem(BaseModel):
    id: str
    name: str
    category: Literal["ascension", "skill", "core", "wengine", "denny", "other"] = "ascension"
    owned: int = Field(default=0, ge=0)
    required: int = Field(default=1, ge=1)
    farm_stage: str = ""  # 推荐体力刷取副本

    @property
    def progress_pct(self) -> float:
        return round(min(100.0, (self.owned / max(1, self.required)) * 100.0), 1)


class DriveDiscSlot(BaseModel):
    slot: int = Field(ge=1, le=6)
    set_name: str = ""
    main_stat: str = ""
    effective_substats: int = Field(default=0, ge=0, le=10)
    status: DiscStatus = "empty"


class ZzzCharacterPlan(BaseModel):
    id: str
    name: str
    element: str = ""
    role: str = ""
    priority: int = Field(default=1, ge=1, le=99)
    current_level: int = Field(default=1, ge=1, le=60)
    target_level: int = Field(default=60, ge=1, le=60)
    core_skill_current: str = "A"
    core_skill_target: str = "F"
    recommended_sets: str = ""  # 如：折枝剑歌 4 + 啄木鸟电音 2
    stamina_focus: str = ""  # 今日推荐体力去向
    notes: str = ""
    materials: list[MaterialItem] = Field(default_factory=list)
    discs: list[DriveDiscSlot] = Field(
        default_factory=lambda: [DriveDiscSlot(slot=i) for i in range(1, 7)]
    )

    def overall_progress(self) -> float:
        parts: list[float] = []
        if self.materials:
            mat_avg = sum(m.progress_pct for m in self.materials) / len(self.materials)
            parts.append(mat_avg)
        if self.discs:
            score_map = {"empty": 0.0, "transition": 55.0, "graduated": 100.0}
            disc_avg = sum(score_map[d.status] for d in self.discs) / len(self.discs)
            parts.append(disc_avg)
        if not parts:
            return round(min(100.0, (self.current_level / max(1, self.target_level)) * 100.0), 1)
        return round(sum(parts) / len(parts), 1)


class ZzzPlansStore(BaseModel):
    daily_stamina_budget: int = Field(default=240, ge=0, le=1000)
    characters: list[ZzzCharacterPlan] = Field(default_factory=list)


# ============================================================
# 4. 星布谷地活动日历 & 格连菜市行情模型
# ============================================================


class PetitCalendarEvent(BaseModel):
    id: str
    title: str
    category: Literal["event", "weekly", "season", "goal"] = "event"
    start_date: str = ""  # YYYY-MM-DD
    end_date: str = ""  # YYYY-MM-DD
    completed: bool = False
    notes: str = ""


class CropPriceEntry(BaseModel):
    id: str
    crop_name: str
    base_price: float = Field(default=100.0, gt=0)
    stock: int = Field(default=0, ge=0)
    home_multiplier: float = Field(default=1.0, ge=0.1, le=10.0)
    friend_multiplier: float = Field(default=1.0, ge=0.1, le=10.0)
    in_season: bool = True  # 非当期作物有半价折损提醒


class PetitStore(BaseModel):
    daily_sell_limit: int = Field(default=200, ge=1, le=1000)
    sold_today: int = Field(default=0, ge=0)
    events: list[PetitCalendarEvent] = Field(default_factory=list)
    crops: list[CropPriceEntry] = Field(default_factory=list)


def resolve_project_path(project_root: Path, raw_path: str) -> Path:
    p = Path(raw_path)
    return p if p.is_absolute() else (project_root / p).resolve()

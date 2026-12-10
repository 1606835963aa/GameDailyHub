from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

from hub.adapters.maa_petit import calculate_market_plan, compute_petit_timers
from hub.adapters.zzz_onedragon import build_zzz_stamina_brief
from hub.models import (
    CropPriceEntry,
    DriveDiscSlot,
    MaterialItem,
    PetitStore,
    ScheduleConfig,
    ZzzCharacterPlan,
    ZzzPlansStore,
)
from hub.storage import DataStore

CN_TZ = timezone(timedelta(hours=8))


def test_petit_timers_before_and_after_market() -> None:
    dt_morning = datetime(2026, 12, 10, 10, 0, 0, tzinfo=CN_TZ)
    res = compute_petit_timers(dt_morning)
    assert res["next_market_slot"] == "12:00 午市"
    assert res["next_market_sec"] == 2 * 3600
    assert res["next_daily_reset_sec"] == 20 * 3600

    dt_evening = datetime(2026, 12, 10, 21, 0, 0, tzinfo=CN_TZ)
    res2 = compute_petit_timers(dt_evening)
    assert res2["next_market_slot"] == "12:00 午市"
    assert res2["next_market_sec"] == 15 * 3600


def test_market_plan_respects_200_quota_and_off_season() -> None:
    store = PetitStore(
        daily_sell_limit=200,
        sold_today=50,  # remaining 150
        crops=[
            CropPriceEntry(
                id="c1", crop_name="草莓", base_price=100, stock=100, home_multiplier=1.0, friend_multiplier=2.0, in_season=True
            ),
            CropPriceEntry(
                id="c2", crop_name="反季萝卜", base_price=100, stock=100, home_multiplier=1.6, friend_multiplier=1.2, in_season=False
            ),
        ],
    )
    plan = calculate_market_plan(store)
    assert plan["remaining_quota"] == 150
    # 草莓 best_unit = 200 (100 qty -> 20000), 反季萝卜 best_unit = 100*1.6*0.5 = 80 (50 qty -> 4000)
    assert plan["items"][0]["crop_name"] == "草莓"
    assert plan["items"][0]["best_channel"] == "friend"
    assert plan["items"][0]["recommended_qty"] == 100
    assert plan["items"][1]["recommended_qty"] == 50
    assert plan["total_best_revenue"] == 24000.0
    assert plan["extra_gain_vs_home"] == 10000.0


def test_zzz_progress_and_stamina_brief() -> None:
    char = ZzzCharacterPlan(
        id="c1",
        name="星见雅",
        priority=1,
        materials=[
            MaterialItem(id="m1", name="认证章", owned=15, required=30, farm_stage="实战模拟室"),
        ],
        discs=[
            DriveDiscSlot(slot=1, status="graduated"),
            DriveDiscSlot(slot=2, status="graduated"),
            DriveDiscSlot(slot=3, status="empty"),
            DriveDiscSlot(slot=4, status="empty"),
            DriveDiscSlot(slot=5, status="empty"),
            DriveDiscSlot(slot=6, status="empty"),
        ],
    )
    store = ZzzPlansStore(daily_stamina_budget=240, characters=[char])
    assert char.overall_progress() == 41.7  # avg(50.0, 33.333)
    brief = build_zzz_stamina_brief(store)
    assert "星见雅" in brief["recommendation"]
    assert "实战模拟室" in brief["recommendation"]
    assert len(brief["top_gaps"]) == 2


def test_storage_roundtrip(tmp_path: Path) -> None:
    ds = DataStore(data_dir=tmp_path)
    sched = ScheduleConfig(enabled=True, daily_time="08:15", post_action="sleep")
    ds.save_schedule(sched)
    loaded = ds.load_schedule()
    assert loaded.enabled is True
    assert loaded.daily_time == "08:15"
    assert loaded.post_action == "sleep"

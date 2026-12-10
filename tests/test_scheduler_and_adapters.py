from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from hub.adapters.zzz_onedragon import ZzzOneDragonAdapter
from hub.models import AppConfig, ScheduleConfig, ZzzOneDragonConfig
from hub.scheduler import PcSerialScheduler
from hub.storage import DataStore

CN_TZ = timezone(timedelta(hours=8))


def test_serial_scheduler_mutex_and_completion(tmp_path: Path) -> None:
    store = DataStore(data_dir=tmp_path)
    sched = PcSerialScheduler(store, lambda: AppConfig(), dry_run=True)

    ok, _ = sched.trigger_queue(queue=["zzz_onedragon", "maa_petit"], cooldown_seconds=1, source="测试触发")
    assert ok is True

    # 并发再次触发必须被互斥锁拦截
    ok2, msg2 = sched.trigger_queue(queue=["maa_petit"], source="冲突测试")
    assert ok2 is False
    assert "占用" in msg2

    # 等待 dry_run 跑完
    deadline = time.time() + 3.0
    while time.time() < deadline and sched.get_snapshot()["phase"] != "idle":
        time.sleep(0.05)

    snap = sched.get_snapshot()
    assert snap["phase"] == "idle"
    assert "全部完成" in snap["last_result"]


def test_schedule_tick_triggers_once_per_day(tmp_path: Path) -> None:
    store = DataStore(data_dir=tmp_path)
    store.save_schedule(ScheduleConfig(enabled=True, daily_time="07:30", queue=["maa_petit"]))
    sched = PcSerialScheduler(store, lambda: AppConfig(), dry_run=True)

    # 未到时间点不触发
    assert sched.check_schedule_tick(datetime(2026, 12, 10, 7, 29, 0, tzinfo=CN_TZ)) is False

    # 到达时间窗口触发一次
    assert sched.check_schedule_tick(datetime(2026, 12, 10, 7, 30, 30, tzinfo=CN_TZ)) is True

    # 等待完成
    time.sleep(0.2)

    # 同一天再次检查不重复触发
    assert sched.check_schedule_tick(datetime(2026, 12, 10, 7, 31, 0, tzinfo=CN_TZ)) is False


def test_zzz_adapter_blocks_chinese_path(tmp_path: Path) -> None:
    cn_dir = tmp_path / "中文目录"
    cn_dir.mkdir()
    fake_exe = cn_dir / "OneDragon-RuntimeLauncher.exe"
    fake_exe.write_bytes(b"")

    adapter = ZzzOneDragonAdapter(
        ZzzOneDragonConfig(root_dir=str(cn_dir), launcher_path=str(fake_exe)),
        project_root=tmp_path,
    )
    status = adapter.get_status()
    assert status["installed"] is True
    assert status["path_ascii_safe"] is False

    try:
        adapter.launch()
        assert False, "应拦截中文路径"
    except ValueError as exc:
        assert "中文" in str(exc)

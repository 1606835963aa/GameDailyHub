from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from hub.api import create_app


def test_api_dashboard_and_crud(tmp_path: Path) -> None:
    app = create_app(data_dir=tmp_path, dry_run_scheduler=True, start_timer=False)
    client = TestClient(app)

    r_health = client.get("/healthz")
    assert r_health.status_code == 200
    assert r_health.json()["ok"] is True

    r_dash = client.get("/api/dashboard")
    assert r_dash.status_code == 200
    body = r_dash.json()
    assert "delta_force" in body
    assert "maa_petit" in body
    assert "zzz_onedragon" in body
    assert "scheduler" in body

    # ZZZ plans roundtrip
    r_zzz = client.get("/api/zzz/plans")
    assert r_zzz.status_code == 200
    payload = {
        "daily_stamina_budget": 240,
        "characters": [
            {
                "id": "char-test",
                "name": "艾莲",
                "priority": 1,
                "current_level": 40,
                "target_level": 60,
                "materials": [
                    {"id": "m1", "name": "冰芯片", "category": "skill", "owned": 10, "required": 40, "farm_stage": "模拟室"}
                ],
                "discs": [{"slot": i, "status": "empty"} for i in range(1, 7)],
            }
        ],
    }
    r_put = client.put("/api/zzz/plans", json=payload)
    assert r_put.status_code == 200
    assert r_put.json()["characters"][0]["name"] == "艾莲"

    # Petit planner roundtrip
    r_petit = client.put(
        "/api/petit/planner",
        json={
            "daily_sell_limit": 200,
            "sold_today": 20,
            "events": [{"id": "e1", "title": "测试活动", "end_date": "2026-12-20", "completed": False}],
            "crops": [
                {
                    "id": "c1",
                    "crop_name": "蓝莓",
                    "base_price": 100,
                    "stock": 50,
                    "home_multiplier": 1.0,
                    "friend_multiplier": 1.6,
                    "in_season": True,
                }
            ],
        },
    )
    assert r_petit.status_code == 200
    assert r_petit.json()["market_plan"]["total_best_revenue"] == 8000.0

    # Trigger serial run
    r_trig = client.post("/api/scheduler/trigger", json={"queue": ["maa_petit"], "source": "API测试"})
    assert r_trig.status_code == 200
    time.sleep(0.2)
    r_sched = client.get("/api/scheduler")
    assert r_sched.json()["phase"] == "idle"

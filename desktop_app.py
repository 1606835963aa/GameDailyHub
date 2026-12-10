"""Game Daily Hub — 独立 Windows 桌面应用主入口（pywebview 原生窗口 + 内置本地调度核心）。"""

from __future__ import annotations

import socket
import threading
import time
from pathlib import Path

import uvicorn
import webview

from hub.api import create_app
from hub.config import load_config


def _pick_port(host: str, preferred_port: int) -> int:
    for p in range(preferred_port, preferred_port + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex((host, p)) != 0:
                return p
    return preferred_port


def _wait_ready(host: str, port: int, timeout: float = 8.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex((host, port)) == 0:
                return
        time.sleep(0.1)


def main() -> int:
    cfg = load_config()
    host = cfg.hub.host
    port = _pick_port(host, cfg.hub.port)

    fastapi_app = create_app(start_timer=True)
    server_config = uvicorn.Config(
        fastapi_app,
        host=host,
        port=port,
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(server_config)

    t = threading.Thread(target=server.run, name="HubLocalServer", daemon=True)
    t.start()
    _wait_ready(host, port)

    url = f"http://{host}:{port}/"
    window = webview.create_window(
        title="Game Daily Hub · 游戏日常自动化总控中心",
        url=url,
        width=1360,
        height=860,
        min_size=(1060, 680),
        background_color="#0D1218",
    )

    icon_path = Path(__file__).resolve().parent / "ui" / "app.ico"
    try:
        webview.start(
            gui="edgechromium",
            icon=str(icon_path) if icon_path.is_file() else None,
        )
    finally:
        fastapi_app.state.scheduler.shutdown()
        server.should_exit = True
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

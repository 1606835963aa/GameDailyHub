"""次元总控 (Dimension Daily Hub) — 无边框独立 Windows 桌面应用主入口（pywebview 原生窗口）。"""

from __future__ import annotations

import ctypes
import socket
import threading
import time
from pathlib import Path
from typing import Any

import uvicorn
import webview

from hub.api import create_app
from hub.config import load_config


class WindowBridge:
    """暴露给前端无边框自定义标题栏的原生窗口控制桥接接口。"""

    def __init__(self) -> None:
        self._window: Any = None
        self._maximized = False

    def bind(self, window: Any) -> None:
        self._window = window

    def minimize(self) -> bool:
        if self._window:
            self._window.minimize()
            return True
        return False

    def toggle_maximize(self) -> bool:
        if not self._window:
            return False
        if self._maximized:
            self._window.restore()
            self._maximized = False
        else:
            self._window.maximize()
            self._maximized = True
        return self._maximized

    def close(self) -> bool:
        if self._window:
            self._window.destroy()
            return True
        return False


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


def _apply_win11_rounded_corners() -> None:
    """为 Windows 11 无边框窗口启用原生平滑圆角（不影响旧版系统）。"""
    try:
        user32 = ctypes.windll.user32
        dwmapi = ctypes.windll.dwmapi
        hwnd = user32.FindWindowW(None, "次元总控 · Dimension Daily Hub")
        if hwnd:
            pref = ctypes.c_int(2)  # DWMWCP_ROUND
            dwmapi.DwmSetWindowAttribute(hwnd, 33, ctypes.byref(pref), ctypes.sizeof(pref))
    except Exception:
        pass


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

    bridge = WindowBridge()
    url = f"http://{host}:{port}/"
    window = webview.create_window(
        title="次元总控 · Dimension Daily Hub",
        url=url,
        width=1380,
        height=880,
        min_size=(1080, 700),
        resizable=True,
        frameless=True,
        easy_drag=False,
        shadow=True,
        background_color="#0B0D13",
        js_api=bridge,
    )
    bridge.bind(window)

    icon_path = Path(__file__).resolve().parent / "ui" / "app.ico"
    try:
        webview.start(
            func=_apply_win11_rounded_corners,
            gui="edgechromium",
            icon=str(icon_path) if icon_path.is_file() else None,
        )
    finally:
        fastapi_app.state.scheduler.shutdown()
        server.should_exit = True
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

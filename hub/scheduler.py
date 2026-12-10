from __future__ import annotations

import ctypes
import subprocess
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from hub.adapters.maa_petit import MaaPetitAdapter
from hub.adapters.zzz_onedragon import ZzzOneDragonAdapter
from hub.models import AppConfig, PostAction, RunnerKey, ScheduleConfig, SchedulerPhase
from hub.storage import DataStore

CN_TZ = timezone(timedelta(hours=8))

RUNNER_DISPLAY_NAMES: dict[RunnerKey, str] = {
    "zzz_onedragon": "《绝区零》OneDragon",
    "maa_petit": "《星布谷地》MaaPetit",
}


class PcSerialScheduler:
    """确定性 PC 串行互斥调度器：仅由「固定定时接管」或「手动/AI 一键触发」驱动。"""

    def __init__(
        self,
        store: DataStore,
        config_getter: Callable[[], AppConfig],
        *,
        dry_run: bool = False,
    ) -> None:
        self._store = store
        self._config_getter = config_getter
        self._dry_run = dry_run

        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._shutdown_event = threading.Event()

        self._phase: SchedulerPhase = "idle"
        self._current_runner: RunnerKey | None = None
        self._current_proc: subprocess.Popen[Any] | None = None
        self._last_trigger_source: str = ""
        self._last_run_at: str = ""
        self._last_result: str = "尚未执行过一键串行接管"
        self._logs: deque[dict[str, str]] = deque(maxlen=200)

        self._worker_thread: threading.Thread | None = None
        self._timer_thread: threading.Thread | None = None

    def _log(self, level: str, message: str) -> None:
        now_str = datetime.now(CN_TZ).strftime("%H:%M:%S")
        self._logs.append({"time": now_str, "level": level, "message": message})

    def start_timer_loop(self) -> None:
        if self._timer_thread and self._timer_thread.is_alive():
            return
        self._shutdown_event.clear()
        self._timer_thread = threading.Thread(target=self._timer_loop, name="HubTimerLoop", daemon=True)
        self._timer_thread.start()

    def shutdown(self) -> None:
        self._shutdown_event.set()
        self.stop_current()

    def _timer_loop(self) -> None:
        while not self._shutdown_event.wait(15.0):
            try:
                self.check_schedule_tick()
            except Exception as exc:
                self._log("error", f"定时检查异常: {exc}")

    def check_schedule_tick(self, now: datetime | None = None) -> bool:
        """检查是否到达固定定时接管窗口；到达且今日未触发则启动串行队列。"""
        sched = self._store.load_schedule()
        if not sched.enabled:
            return False

        cur = (now or datetime.now(CN_TZ)).astimezone(CN_TZ)
        today_str = cur.strftime("%Y-%m-%d")
        weekday = cur.isoweekday()  # 1=Mon ... 7=Sun
        if weekday not in sched.weekdays:
            return False
        if sched.last_triggered_date == today_str:
            return False

        hh, mm = map(int, sched.daily_time.split(":"))
        target = cur.replace(hour=hh, minute=mm, second=0, microsecond=0)
        delta_sec = (cur - target).total_seconds()
        # 在目标时间点后的 0 ~ 120 秒窗口内触发一次
        if 0 <= delta_sec <= 120:
            sched.last_triggered_date = today_str
            self._store.save_schedule(sched)
            ok, _ = self.trigger_queue(
                queue=sched.queue,
                post_action=sched.post_action,
                cooldown_seconds=sched.cooldown_seconds,
                source=f"定时接管 ({sched.daily_time})",
            )
            return ok
        return False

    def trigger_queue(
        self,
        queue: list[RunnerKey] | None = None,
        post_action: PostAction | None = None,
        cooldown_seconds: int | None = None,
        source: str = "手动一键接管",
    ) -> tuple[bool, str]:
        """获取 PC 串行互斥锁并按顺序执行队列；若已有任务在跑则直接拒绝防止抢键鼠。"""
        with self._lock:
            if self._phase in ("running", "stopping"):
                return False, f"已有任务正在占用 PC（{self._current_runner or '调度中'}），已阻止重复启动"

            sched = self._store.load_schedule()
            run_queue = list(queue if queue is not None else sched.queue)
            if not run_queue:
                return False, "执行队列为空，请至少勾选一款 PC 游戏"

            final_post = post_action if post_action is not None else sched.post_action
            final_cd = cooldown_seconds if cooldown_seconds is not None else sched.cooldown_seconds

            self._phase = "running"
            self._stop_event.clear()
            self._last_trigger_source = source
            self._last_run_at = datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M:%S")
            self._log("info", f"[{source}] 启动串行接管队列: {' -> '.join(RUNNER_DISPLAY_NAMES[k] for k in run_queue)}")

            self._worker_thread = threading.Thread(
                target=self._run_worker,
                args=(run_queue, final_cd, final_post),
                name="PcSerialWorker",
                daemon=True,
            )
            self._worker_thread.start()
            return True, "已启动 PC 串行接管队列"

    def stop_current(self) -> tuple[bool, str]:
        with self._lock:
            if self._phase != "running":
                return False, "当前没有运行中的 PC 接管任务"
            self._phase = "stopping"
            self._stop_event.set()
            proc = self._current_proc

        self._log("warn", "收到中止指令，正在停止当前串行队列...")
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
        return True, "已发送中止信号"

    def _run_worker(self, queue: list[RunnerKey], cooldown: int, post_action: PostAction) -> None:
        cfg = self._config_getter()
        completed: list[str] = []
        failed: list[str] = []

        try:
            for idx, key in enumerate(queue):
                if self._stop_event.is_set():
                    break
                with self._lock:
                    self._current_runner = key

                name = RUNNER_DISPLAY_NAMES[key]
                self._log("info", f"开始执行 ({idx + 1}/{len(queue)}): {name}")

                if self._dry_run:
                    time.sleep(0.05)
                    completed.append(name)
                    self._log("info", f"[DryRun] {name} 模拟执行完成")
                else:
                    try:
                        proc = self._launch_runner(cfg, key)
                        with self._lock:
                            self._current_proc = proc
                        self._log("info", f"已拉起 {name} (PID={proc.pid})，等待该运行器退出以释放前台窗口...")
                        while proc.poll() is None:
                            if self._stop_event.wait(1.0):
                                proc.terminate()
                                break
                        code = proc.returncode
                        if code in (0, None):
                            completed.append(name)
                            self._log("info", f"{name} 已退出 (exit={code})")
                        else:
                            failed.append(f"{name}(exit={code})")
                            self._log("warn", f"{name} 非零退出 (exit={code})")
                    except Exception as exc:
                        failed.append(f"{name}({exc})")
                        self._log("error", f"{name} 启动失败: {exc}")
                    finally:
                        with self._lock:
                            self._current_proc = None

                if idx < len(queue) - 1 and cooldown > 0 and not self._stop_event.is_set():
                    self._log("info", f"冷却 {cooldown} 秒，等待显卡与前台窗口彻底释放...")
                    wait_sec = 0.02 if self._dry_run else float(cooldown)
                    if self._stop_event.wait(wait_sec):
                        break

            if self._stop_event.is_set():
                result_msg = f"已手动中止（已完成 {len(completed)} 项）"
            elif failed:
                result_msg = f"完成 {len(completed)} 项，异常 {len(failed)} 项: {', '.join(failed)}"
            else:
                result_msg = f"全部完成（{', '.join(completed)}）"
                if post_action != "none" and not self._dry_run:
                    self._execute_post_action(post_action)

            with self._lock:
                self._last_result = result_msg
                self._phase = "idle"
                self._current_runner = None
            self._log("info", f"本轮接管结束：{result_msg}")
        except Exception as exc:
            with self._lock:
                self._last_result = f"调度异常: {exc}"
                self._phase = "error"
                self._current_runner = None
            self._log("error", f"串行调度器异常退出: {exc}")

    def _launch_runner(self, cfg: AppConfig, key: RunnerKey) -> subprocess.Popen[Any]:
        if key == "maa_petit":
            return MaaPetitAdapter(cfg.runners.maa_petit).launch()
        if key == "zzz_onedragon":
            return ZzzOneDragonAdapter(cfg.runners.zzz_onedragon).launch()
        raise ValueError(f"不支持的运行器类型: {key}")

    def _execute_post_action(self, action: PostAction) -> None:
        if action == "screen_off":
            self._log("info", "执行收尾动作：关闭显示器息屏")
            try:
                # WM_SYSCOMMAND = 0x0112, SC_MONITORPOWER = 0xF170, PowerOff = 2
                ctypes.windll.user32.SendMessageW(0xFFFF, 0x0112, 0xF170, 2)
            except Exception as exc:
                self._log("warn", f"息屏失败: {exc}")
        elif action == "sleep":
            self._log("info", "执行收尾动作：Windows 进入睡眠状态")
            try:
                ctypes.windll.powrprof.SetSuspendState(False, True, False)
            except Exception as exc:
                self._log("warn", f"进入睡眠失败: {exc}")

    def get_snapshot(self) -> dict[str, Any]:
        sched = self._store.load_schedule()
        next_trigger_text = "未开启定时接管"
        if sched.enabled:
            cur = datetime.now(CN_TZ)
            hh, mm = map(int, sched.daily_time.split(":"))
            candidate = cur.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if cur >= candidate or sched.last_triggered_date == cur.strftime("%Y-%m-%d"):
                candidate += timedelta(days=1)
            for _ in range(8):
                if candidate.isoweekday() in sched.weekdays:
                    break
                candidate += timedelta(days=1)
            next_trigger_text = candidate.strftime("%m-%d %H:%M")

        with self._lock:
            return {
                "phase": self._phase,
                "current_runner": self._current_runner,
                "current_runner_label": RUNNER_DISPLAY_NAMES.get(self._current_runner, "")
                if self._current_runner
                else "",
                "last_trigger_source": self._last_trigger_source,
                "last_run_at": self._last_run_at,
                "last_result": self._last_result,
                "next_trigger_at": next_trigger_text,
                "schedule": sched.model_dump(mode="json"),
                "logs": list(self._logs),
            }

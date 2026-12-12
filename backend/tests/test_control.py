import asyncio
import time
from unittest.mock import Mock

import numpy as np
import pytest

from flyking.adapters import desktop_vision as vision
from flyking.core.brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine
from flyking.plugins_sdk.base import ControlAction
from flyking.server import FlyKingRuntime


def test_stop_requires_explicit_rearm():
    async def exercise():
        rt = FlyKingRuntime()
        try:
            await rt.switch_adapter("builtin_arena")
            rt.auto_rescue_guard = True
            await rt.set_autopilot(False)
            assert rt.stop_latched and not rt.auto_rescue_guard
            await rt.switch_adapter("builtin_arena")
            await rt.step_once()
            assert not rt.autopilot
            await rt.set_autopilot(None, rescue_mode=True)
            assert rt.autopilot and not rt.stop_latched
        finally:
            await rt.shutdown()
    asyncio.run(exercise())


def test_current_frame_gates_and_recovery(monkeypatch):
    a = vision.DesktopVisionAdapter()
    a.cal.hwnd = "0x123"
    a.kb = Mock()
    monkeypatch.setattr(vision, "check_window_safety", lambda _: (True, "ok"))
    monkeypatch.setattr(a, "_grab_rgb", lambda: None)
    a.last_jpeg = b"old"
    action = ControlAction(1, 0, False, True)
    frame = a.step(action)
    assert not frame.extra["capture_live"] and a.last_jpeg is None
    assert frame.extra["focus_guard_reason"] == "capture_failed"
    a.kb.release_all.assert_called()
    frame.extra.update(capture_live=True, capture_started=time.monotonic() - 1)
    a.dispatch(frame, action, False)
    assert a.focus_guard_reason == "frame_expired"
    frame.extra.update(capture_started=time.monotonic())
    a.tracker.lost_player_frames = 3
    a.dispatch(frame, action, False)
    assert a.focus_guard_reason == "player_lost"
    a.tracker.lost_player_frames = 0
    a.menu_paused = True
    a.dispatch(frame, action, False)
    assert a.focus_guard_reason == "menu_paused"
    a.menu_paused = False
    frame.extra["capture_focus"] = False
    a.dispatch(frame, action, False)
    assert a.focus_guard_reason == "focus_changed"
    frame.extra["capture_focus"] = True
    a.kb.apply.assert_not_called()
    a.dispatch(frame, action, False)
    a.kb.apply.assert_called_once()
    monkeypatch.setattr(vision, "check_window_safety", lambda _: (False, "blur"))
    a.dispatch(frame, action, False)
    assert a.focus_guard_reason == "blur"
    a.kb.apply.assert_called_once()


def test_roi_follows_negative_monitor_and_resize():
    a = vision.DesktopVisionAdapter()
    c = a.cal
    c.left = c.top = c.win_left = c.win_top = 0
    c.width = c.win_width = 800
    c.height = c.win_height = 600
    a.apply_fractional_roi(.25, .25, .75, .75)
    a.apply_window_bounds_update(dict(left=-1600, top=-100, width=1600, height=1200))
    assert (c.left, c.top, c.width, c.height) == (-1200, 200, 800, 600)


def test_loop_releases_on_exception():
    async def exercise():
        rt = FlyKingRuntime()
        rt.adapter.kb = Mock()
        async def fail():
            raise RuntimeError("simulated failure")
        rt.step_once = fail
        try:
            with pytest.raises(RuntimeError, match="simulated failure"):
                await rt.loop()
            rt.adapter.kb.release_all.assert_called()
            assert not rt.autopilot and not rt._running
        finally:
            await rt.shutdown()
    asyncio.run(exercise())


def test_control_independent_of_checkpoint_values(tmp_path):
    m = BUILTIN_BRAINS["C0_dumb_fly"]
    with np.load(m["ckpt"]) as data:
        alternate = tmp_path / "zeros.npz"
        np.savez(alternate, **{k: np.zeros_like(data[k]) for k in (
            "brain.syn_logit", "brain.vis_gain", "brain.rec_gain", "brain.leak_logit",
            "brain.dn_scale", "actor.w1", "actor.w2")})
    a, b = [ConnectomeBrainEngine(m["variant"], path, untrained=True)
            for path in (m["ckpt"], alternate)]
    for name in ("w_eff_scaled", "vis_gain", "rec_gain", "leak", "dn_scale", "actor_w1", "actor_w2"):
        np.testing.assert_array_equal(getattr(a, name), getattr(b, name))
    a.inject_stimulus("central")
    a.reset()
    assert not a._stim_ttl and not a._stim_vec.any()


def test_watchdog_releases_without_event_loop():
    import threading

    driver = vision.SafeKeyboardDriver(enabled=False)
    driver.enabled = True
    driver._win_sender = Mock()
    released = threading.Event()
    driver._press_key = Mock()
    driver._release_key = lambda key: released.set()
    driver.apply(ControlAction(1, 0, False, False))
    driver._press_key.assert_called()
    assert released.wait(2)
    with driver._input_lock:
        assert not driver._pressed and not driver._watching


def test_performance_percentiles():
    rt = FlyKingRuntime.__new__(FlyKingRuntime)
    rt._timings = [(float(i), i + 2.) for i in range(1, 101)]
    rt._skipped_packets = 3
    report = rt.performance()
    assert report["work_ms"] == {"p50": 50., "p95": 95., "p99": 99.}
    assert report["period_ms"]["p95"] == 97.
    assert report["over_budget"] == 84 and report["skipped_packets"] == 3

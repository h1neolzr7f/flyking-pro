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


def test_zero_synapses_disconnects_dn_and_holds_still():
    m = BUILTIN_BRAINS["L2_slim2k_noMB"]
    eng = ConnectomeBrainEngine(m["variant"], m["ckpt"], ablation="zero_synapses")
    assert eng.ablation_stats["vis_dn_overlap"] == 0
    assert eng.ablation_stats["kept_edges"] == 0
    assert eng.ablation_stats["reachable_dn"] == 0
    bullets = np.array([[220.0, 300.0, 0.0, 4.0, 4.0]], dtype=np.float32)
    for _ in range(5):
        d = eng.step(230.0, 450.0, 230.0, 120.0, bullets, playstyle="zen_lnn", auto_deathbomb=False)
        assert d.action_id == 0 and d.move_x == 0.0 and d.move_y == 0.0
        assert not np.any(eng.h[eng.spec.dn_indices])


def test_feedforward_dag_is_acyclic_and_reaches_dn():
    m = BUILTIN_BRAINS["L2_slim2k_noMB"]
    eng = ConnectomeBrainEngine(m["variant"], m["ckpt"], ablation="feedforward_dag")
    stats = eng.ablation_stats
    assert stats["kept_edges"] == stats["feedforward_edges"] > 0
    assert stats["reachable_dn"] == stats["total_dn"] > 0
    # Every surviving non-zero edge must strictly increase BFS depth (acyclic DAG guarantee).
    nz = np.abs(eng.w_eff_scaled) > 1e-12
    assert np.all(eng.vis_depths[eng.spec.edge_pre[nz]] < eng.vis_depths[eng.spec.edge_post[nz]])
    b1 = np.array([[220.0, 380.0, 0.0, 4.0, 4.0]], dtype=np.float32)
    b2 = np.array([[260.0, 380.0, 0.0, 4.0, 4.0]], dtype=np.float32)
    eng.reset()
    eng.step(230.0, 450.0, 230.0, 120.0, b1, playstyle="zen_lnn", auto_deathbomb=False)
    dn1 = eng.h[eng.spec.dn_indices].copy()
    eng.reset()
    eng.step(230.0, 450.0, 230.0, 120.0, b2, playstyle="zen_lnn", auto_deathbomb=False)
    dn2 = eng.h[eng.spec.dn_indices].copy()
    assert np.linalg.norm(dn1) > 0.0
    assert not np.allclose(dn1, dn2)


def test_no_feedback_drops_only_reverse_edges():
    m = BUILTIN_BRAINS["L2_slim2k_noMB"]
    eng = ConnectomeBrainEngine(m["variant"], m["ckpt"], ablation="no_feedback")
    stats = eng.ablation_stats
    assert stats["dropped_edges"] == stats["feedback_edges"] > 0
    assert stats["kept_edges"] == stats["feedforward_edges"] + stats["lateral_edges"]
    assert stats["reachable_dn"] == stats["total_dn"]
    nz = np.abs(eng.w_eff_scaled) > 1e-12
    assert np.all(eng.vis_depths[eng.spec.edge_pre[nz]] <= eng.vis_depths[eng.spec.edge_post[nz]])


def test_stateless_resets_cross_frame_memory_but_keeps_intra_frame_flow():
    m = BUILTIN_BRAINS["L2_slim2k_noMB"]
    stateless = ConnectomeBrainEngine(m["variant"], m["ckpt"], ablation="stateless")
    stateful = ConnectomeBrainEngine(m["variant"], m["ckpt"], ablation="none")
    assert stateless.ablation_stats["kept_edges"] == stateful.ablation_stats["kept_edges"]
    assert stateless.ablation_stats["reachable_dn"] == stateless.ablation_stats["total_dn"]

    probe = np.array([[230.0, 390.0, 0.0, 3.0, 4.0]], dtype=np.float32)
    history = np.array([[210.0, 410.0, 2.0, 2.0, 5.0], [250.0, 420.0, -2.0, 3.0, 5.0]], dtype=np.float32)

    stateless.reset()
    stateless.step(230.0, 450.0, 230.0, 120.0, probe, playstyle="zen_lnn", auto_deathbomb=False)
    dn_fresh = stateless.h[stateless.spec.dn_indices].copy()
    assert np.linalg.norm(dn_fresh) > 0.0

    stateless.reset()
    stateless.step(180.0, 460.0, 230.0, 120.0, history, playstyle="zen_lnn", auto_deathbomb=False)
    # Match proprioceptive inputs so only neural membrane state `h` can differ across frames.
    stateless.prev_vx = stateless.prev_vy = stateless.prev_focus = 0.0
    stateless.step(230.0, 450.0, 230.0, 120.0, probe, playstyle="zen_lnn", auto_deathbomb=False)
    np.testing.assert_allclose(stateless.h[stateless.spec.dn_indices], dn_fresh)

    stateful.reset()
    stateful.step(230.0, 450.0, 230.0, 120.0, probe, playstyle="zen_lnn", auto_deathbomb=False)
    dn_stateful_fresh = stateful.h[stateful.spec.dn_indices].copy()
    stateful.reset()
    stateful.step(180.0, 460.0, 230.0, 120.0, history, playstyle="zen_lnn", auto_deathbomb=False)
    stateful.prev_vx = stateful.prev_vy = stateful.prev_focus = 0.0
    stateful.step(230.0, 450.0, 230.0, 120.0, probe, playstyle="zen_lnn", auto_deathbomb=False)
    assert not np.allclose(stateful.h[stateful.spec.dn_indices], dn_stateful_fresh)


def test_watchdog_exits_promptly_on_release_all():
    driver = vision.SafeKeyboardDriver(enabled=False)
    driver.enabled = True
    driver._win_sender = Mock()
    driver._press_key = Mock()
    driver._release_key = Mock()
    driver.apply(ControlAction(1, 0, False, False))
    t0 = time.monotonic()
    driver.release_all()
    # Wait briefly for the woken watchdog thread to clear _watching (well under 250ms timeout).
    deadline = time.monotonic() + 0.15
    while time.monotonic() < deadline:
        with driver._input_lock:
            if not driver._watching:
                break
        time.sleep(0.005)
    elapsed = time.monotonic() - t0
    with driver._input_lock:
        assert not driver._watching and not driver._pressed
    assert elapsed < 0.15


def test_start_resets_custom_roi_and_releases_previous_keys(monkeypatch):
    a = vision.DesktopVisionAdapter()
    prev_kb = Mock()
    a.kb = prev_kb
    a._custom_roi = True
    a.last_jpeg = b"stale"
    a.last_rgb = np.zeros((4, 4, 3), dtype=np.uint8)
    monkeypatch.setattr(vision, "SafeKeyboardDriver", lambda *args, **kwargs: Mock())
    a.start({"left": 10, "top": 20, "width": 400, "height": 500, "send_inputs": False})
    prev_kb.release_all.assert_called_once()
    assert not a._custom_roi and a.last_jpeg is None and a.last_rgb is None

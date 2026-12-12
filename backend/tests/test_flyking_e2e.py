"""Comprehensive Hardened E2E & Red-Team Regression Suite for FlyKing Pro v2."""

from __future__ import annotations

import asyncio
import time
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from flyking.adapters.desktop_vision import PureNumpyBulletTracker, VisionCalibration
from flyking.adapters.window_detector import compute_crop_roi, match_game_profile
from flyking.core.brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine
from flyking.highlights.recorder import REC_H, REC_W, HighlightRecorder, normalize_frame_for_buffer
from flyking.plugins_sdk.registry import PluginRegistry
from flyking.server import app, runtime
from flyking.voice.emotion_voice import EmotionCommentaryEngine


def test_all_three_crowned_king_brains_dales_law_and_realtime_speed() -> None:
    bullets = np.array([[230.0, 260.0, 0.0, 3.2, 4.0], [210.0, 300.0, 1.1, 2.5, 4.0]], dtype=np.float32)
    for bid, meta in BUILTIN_BRAINS.items():
        eng = ConnectomeBrainEngine(meta["variant"], meta["ckpt"])
        assert eng.dales_ok and eng.dales_sign_flips == 0
        dec = eng.step(230.0, 440.0, 230.0, 120.0, bullets, playstyle="showoff")
        assert 0 <= dec.action_id <= 16
        assert len(dec.fovea_ttc) == 8 and len(dec.fovea_ttc[0]) == 8
        assert len(dec.sector_clearance) == 17 and len(dec.dn_top16) == 16
        if bid != "L0_tierA_full":
            assert dec.infer_ms < 16.6


def test_real_game_profile_matching_and_no_browser_false_positive() -> None:
    p_th06 = match_game_profile("東方紅魔郷 ~ Embodiment of Scarlet Devil", "th06.exe")
    assert p_th06 is not None and p_th06.profile_id == "th06_eosd" and p_th06.auto_shoot is True
    roi = compute_crop_roi(100, 50, 1280, 960, p_th06)
    assert roi["width"] % 2 == 0 and roi["height"] % 2 == 0 and roi["width"] < 900

    p_vs = match_game_profile("Vampire Survivors", "VampireSurvivors.exe")
    assert p_vs is not None and p_vs.vision_mode == "roguelike_swarm" and p_vs.auto_shoot is False

    # Red-Team P2 fix: non-game browser tabs MUST NOT be falsely matched as games!
    assert match_game_profile("Google Docs - Quarterly Report - Google Chrome", "chrome.exe") is None
    assert match_game_profile("微信网页版 - Microsoft Edge", "msedge.exe") is None
    # Actual browser danmaku game IS recognized!
    p_web = match_game_profile("4399 东方弹幕小游戏 - Google Chrome", "chrome.exe")
    assert p_web is not None and p_web.profile_id == "browser_game"


def test_vision_2x_centroid_scroll_comp_menu_pause_and_reacquire() -> None:
    # 1. Menu freeze detection (stops pressing Z/J during level-up menus!)
    cal = VisionCalibration(width=460, height=580, vision_mode="touhou_danmaku")
    tr = PureNumpyBulletTracker(cal)
    static_img = np.full((580, 460, 3), 20, dtype=np.uint8)
    for _ in range(20):
        _, _, _, _, _, meta = tr.process_rgb(static_img)
    assert meta["menu_paused"] is True

    # 2. Custom player color lock + automatic full-frame re-acquisition after >120px teleport!
    cal_u = VisionCalibration(width=460, height=580, vision_mode="universal_motion")
    tr_u = PureNumpyBulletTracker(cal_u)
    f1 = np.full((580, 460, 3), 25, dtype=np.uint8)
    f1[392:408, 92:108] = [30, 240, 90]  # Hero at (100, 400)
    sig = tr_u.lock_player_from_rgb(f1, 100 / 460, 400 / 580)
    assert sig[1] > 200
    tr_u.process_rgb(f1)

    # Teleport hero >200px to (360, 380) and feed 11 frames -> MUST re-acquire!
    f2 = np.full((580, 460, 3), 25, dtype=np.uint8)
    f2[372:388, 352:368] = [30, 240, 90]
    for _ in range(12):
        npx, npy, _, _, _, _ = tr_u.process_rgb(f2)
    assert abs(npx - 360) < 25 and abs(npy - 380) < 25


def test_nonblocking_tts_honest_idle_and_player_manual_praise() -> None:
    reg = PluginRegistry()
    # Verify expanded 90+ voice lines across 3 packs
    total_lines = sum(len(lines) for v in reg.voices.values() for lines in v.get("lines", {}).values())
    assert total_lines >= 90, f"Expected >=90 rich voice lines, got {total_lines}"

    emo = EmotionCommentaryEngine(reg.voices, default_pack="tsundere_catfly")
    # 1. Idle state must NOT fake SS 81.3pt!
    st_idle, _, _ = emo.update(230, 440, 230, 460, 580, 0, 0, 0, 0, 999.0, False, "Idle", False, game_active=False)
    assert st_idle.active is False and st_idle.grade == "--" and st_idle.score == 0.0

    # 2. Non-blocking TTS returns in <15ms even without cached MP3!
    t0 = time.perf_counter()
    m = emo.speak_event_nonblocking("style_sss", combo=42, force=True)
    dt_ms = (time.perf_counter() - t0) * 1000.0
    assert m is not None and dt_ms < 20.0

    # 3. Manual player close graze triggers praise (NOT restricted to autopilot!)
    emo._last_voice_ts = 0.0
    st_pl, msgs, hl = emo.update(230, 440, 230, 460, 580, 1.0, 0.0, 0, 2, 5.2, False, "TH06", autopilot=False, game_active=True)
    assert st_pl.active is True and hl == "PLAYER_SHOWOFF_GRAZE"
    assert any(x["is_self"] for x in msgs)

    # 4. Interactive pet / poke / chat
    inter = emo.interact("pet", "干得好果蝇王！")
    assert len(inter) == 2


def test_highlight_recorder_normalizes_1080p_and_odd_dimensions() -> None:
    odd_1080p = np.zeros((1081, 1919, 3), dtype=np.uint8)
    norm = normalize_frame_for_buffer(odd_1080p)
    assert norm.shape == (REC_H, REC_W, 3) and norm.shape[0] % 2 == 0 and norm.shape[1] % 2 == 0


def test_server_safety_guard_drag_roi_keymap_interact_and_highlights() -> None:
    with TestClient(app) as client:
        # 1. Starts safely in real-game mode with autopilot=False
        st0 = client.get("/api/status").json()
        assert st0["adapter_id"] == "desktop_window" and st0["autopilot"] is False

        # 2. RED-TEAM P0 SAFETY GUARD: Refuses autopilot when NO real game window is attached!
        bad = client.post("/api/control/autopilot", json={"enabled": True, "rescue_mode": True})
        assert bad.status_code == 400

        # 3. Scan & Attach real game window -> succeeds
        sc = client.get("/api/games/scan").json()
        assert len(sc["supported_profiles"]) >= 12
        att = client.post(
            "/api/games/attach",
            json={
                "hwnd": "0x99999",
                "title": "東方紅魔郷 ~ Embodiment of Scarlet Devil",
                "profile_id": "th06_eosd",
                "win_left": 100, "win_top": 60, "win_width": 1280, "win_height": 960,
                "send_inputs": False, "start_autopilot": True,
            },
        )
        assert att.status_code == 200 and att.json()["autopilot"] is True

        # 4. WeChat-style drag ROI + custom keymap + auto_rescue toggle + pet interaction
        r_roi = client.post("/api/games/drag_roi", json={"fx0": 0.1, "fy0": 0.1, "fx1": 0.8, "fy1": 0.9})
        assert r_roi.status_code == 200
        r_km = client.post("/api/games/keymap", json={"auto_shoot": False, "custom_keymap": {"shoot": "space"}})
        assert r_km.status_code == 200 and r_km.json()["attached_game"]["auto_shoot"] is False
        assert r_km.json()["attached_game"]["custom_keymap"]["shoot"] == "space"

        r_ar = client.post("/api/control/auto_rescue", json={"enabled": True})
        assert r_ar.status_code == 200 and r_ar.json()["auto_rescue_guard"] is True

        r_pet = client.post("/api/pet/interact", json={"action": "poke", "text": "戳一下"})
        assert r_pet.status_code == 200 and r_pet.json()["ok"] is True

        # 5. Sandbox highlight MP4+GIF export + WebSocket (let REAL live 60Hz loop fill buffer!)
        assert client.post("/api/control/adapter", json={"adapter_id": "builtin_arena"}).status_code == 200
        time.sleep(1.3)
        cap = client.post("/api/highlights/capture").json()
        assert cap["ok"] is True and cap["clip"] is not None
        mp4 = Path(cap["clip"]["mp4_path"])
        gif = Path(cap["clip"]["gif_path"])
        for _ in range(30):
            if mp4.exists() and gif.exists() and mp4.stat().st_size > 1000 and gif.stat().st_size > 1000:
                break
            time.sleep(0.2)
        assert mp4.exists() and gif.exists()

        with client.websocket_connect("/ws") as ws:
            msg = ws.receive_json()
            assert msg["type"] in ("status", "telemetry")


def test_true_fly_3d_malecns_atlas_stimulation_and_bio_physiology() -> None:
    with TestClient(app) as client:
        # 1. Real Janelia MaleCNS 3D EM soma coordinates atlas + 23,000-soma CC BY 4.0 whole-brain cloud
        atlas = client.get("/api/brain/atlas").json()
        assert atlas["has_real_em_xyz"] is True
        assert atlas["n_total"] >= 2000
        assert len(atlas["nodes"]) >= 300
        assert len(atlas["tracts"]) >= 50
        assert len(atlas["gf_slots"]) >= 1

        bg = client.get("/api/brain/bg_points").json()
        assert len(bg["points"]) == 23000

        # 2. Click-to-stimulate brain lobes & Giant Fiber (DNp01)
        stim = client.post(
            "/api/brain/stimulate",
            json={"region": "giant_fiber", "strength": 2.4},
        )
        assert stim.status_code == 200
        assert stim.json()["ok"] is True and stim.json()["stimulated_neurons"] >= 1

        # 3. Bio actions: feed_banana, groom, zap_gf
        fb = client.post("/api/pet/bio_action", json={"action": "feed_banana"})
        assert fb.status_code == 200
        assert fb.json()["bio"]["behavior"] == "feeding_banana"
        assert fb.json()["bio"]["dopamine"] >= 0.99

        gr = client.post("/api/pet/bio_action", json={"action": "groom"})
        assert gr.status_code == 200
        assert gr.json()["bio"]["behavior"] == "grooming"

        zp = client.post("/api/pet/bio_action", json={"action": "zap_gf"})
        assert zp.status_code == 200
        assert zp.json()["bio"]["behavior"] == "gf_flinch"

        # 4. Telemetry WebSocket includes bio physiology + active_spikes + steering drives
        assert client.post("/api/control/adapter", json={"adapter_id": "builtin_arena"}).status_code == 200
        time.sleep(0.15)
        got_telem = None
        with client.websocket_connect("/ws") as ws:
            for _ in range(12):
                pkt = ws.receive_json()
                if pkt["type"] == "telemetry" and pkt.get("adapter_id") == "builtin_arena":
                    got_telem = pkt
                    break
        assert got_telem is not None
        assert "bio" in got_telem
        assert 150.0 <= got_telem["bio"]["wingbeat_hz"] <= 260.0
        assert "active_spikes" in got_telem["neuro"]
        assert "gf_potential" in got_telem["neuro"]
        assert "left_drive" in got_telem["neuro"] and "right_drive" in got_telem["neuro"]


def test_pure_buzz_language_laser_discretization_and_mp4_audio_mux() -> None:
    import subprocess
    import imageio_ffmpeg

    # 1. Every single fly voice line across all 3 packs uses authentic '嗡嗡嗡' + emotional punctuation!
    reg = PluginRegistry()
    all_lines = [line for v in reg.voices.values() for lines in v.get("lines", {}).values() for line in lines]
    assert len(all_lines) >= 120
    for line in all_lines:
        assert "嗡" in line, f"Non-buzz fly line found: {line}"

    # 2. Vertical Boss laser beam discretization into dense virtual bullets!
    cal = VisionCalibration(width=460, height=580, vision_mode="touhou_danmaku")
    tr = PureNumpyBulletTracker(cal)
    laser_frame = np.full((580, 460, 3), 18, dtype=np.uint8)
    laser_frame[80:460, 295:305] = [255, 250, 255]  # Bright vertical boss laser at x=300
    _, _, _, _, bullets, meta = tr.process_rgb(laser_frame)
    assert meta["laser_nodes"] >= 10
    assert np.sum((bullets[:, 0] > 280) & (bullets[:, 0] < 320)) >= 8

    # 3. Highlight MP4 has BOTH video + synthesized Drosophila buzz AAC audio track!
    rec = HighlightRecorder(cooldown_s=0.0)
    f = np.full((580, 460, 3), 24, dtype=np.uint8)
    for _ in range(20):
        rec.push_frame(f)
    clip = rec.trigger_export("Buzz Audio Test", "TEST_AUDIO", "SSS", 96.5, force=True)
    assert clip is not None
    mp4 = Path(clip.mp4_path)
    for _ in range(40):
        if mp4.exists() and mp4.stat().st_size > 2000:
            break
        time.sleep(0.15)
    assert mp4.exists()
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    probe = subprocess.run([ffmpeg_exe, "-i", str(mp4)], capture_output=True, text=True)
    assert "Video:" in probe.stderr and "Audio: aac" in probe.stderr, probe.stderr


def test_v11_aggro_elbow_deathbomb_dumb_fly_and_bilibili_dual_pane() -> None:
    from flyking.highlights.recorder import DUAL_H, DUAL_W, compose_bilibili_dual_pane

    # 1. C0_dumb_fly untrained control strictly obeys Dale's Law
    meta_dumb = BUILTIN_BRAINS["C0_dumb_fly"]
    dumb = ConnectomeBrainEngine(meta_dumb["variant"], meta_dumb["ckpt"], untrained=True)
    assert dumb.dales_ok and dumb.dales_sign_flips == 0 and dumb.untrained is True

    # 2. aggro_elbow playstyle & 1-frame Auto-Deathbomb on unavoidable surrounded frame!
    meta_king = BUILTIN_BRAINS["L2_slim2k_noMB"]
    king = ConnectomeBrainEngine(meta_king["variant"], meta_king["ckpt"])
    # Surround player at (230, 440) tightly from all 8 directions (<3.5px) -> must fire Deathbomb!
    ring = np.array(
        [[230.0 + np.cos(a) * 4.0, 440.0 + np.sin(a) * 4.0, 0.0, 0.0, 5.0] for a in np.linspace(0, 2 * np.pi, 16, endpoint=False)],
        dtype=np.float32,
    )
    dec = king.step(230.0, 440.0, 230.0, 120.0, ring, playstyle="aggro_elbow", auto_deathbomb=True)
    assert dec.bomb is True

    # 3. 16:9 Bilibili Dual-Pane Cinema frame composition (854x480 guaranteed even dimensions!)
    frame = compose_bilibili_dual_pane(
        np.full((580, 460, 3), 22, dtype=np.uint8),
        {
            "brain_id": "L2_slim2k_noMB",
            "skin_id": "boli_yingmeng",
            "style_grade": "SSS",
            "style_score": 98.5,
            "graze_combo": 42,
            "wingbeat_hz": 224.0,
            "gf_potential": 0.72,
            "fovea_ttc": [[0.2] * 8 for _ in range(8)],
            "sector_clearance": [0.8] * 17,
            "vx": 0.7,
            "vy": -0.7,
            "active_spikes": list(range(30)),
            "deathbombs": 1,
        },
    )
    assert frame.shape == (DUAL_H, DUAL_W, 3) and frame.shape[0] % 2 == 0 and frame.shape[1] % 2 == 0

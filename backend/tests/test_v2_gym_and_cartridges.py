"""FlyKing Pro v2.0 Unit & E2E Tests: Game Cartridges, Dale-Locked Train Gym, & Compound-Eye ONNX Peaks."""

from __future__ import annotations

import time
import numpy as np
from fastapi.testclient import TestClient

from flyking.adapters.desktop_vision import OptionalOnnxHazardDetector
from flyking.adapters.game_cartridges import delete_cartridge, list_all_cartridges, save_cartridge
from flyking.core.trainer import FlyGymTrainer
from flyking.plugins_sdk.registry import PluginRegistry
from flyking.server import app


def test_game_cartridge_crud_and_api() -> None:
    saved = save_cartridge(
        {
            "title": "Test Touhou Custom Cartridge",
            "vision_mode": "touhou_danmaku",
            "key_scheme": "touhou",
            "crop_frac": [0.05, 0.03, 0.65, 0.96],
            "match_keywords": ["th99", "custom"],
            "locked_player_rgb": [240, 50, 60],
        }
    )
    cid = saved["id"]
    try:
        all_c = list_all_cartridges()
        assert any(c["id"] == cid for c in all_c)

        with TestClient(app) as client:
            r = client.get("/api/games/cartridges")
            assert r.status_code == 200
            assert any(c["id"] == cid for c in r.json()["cartridges"])
    finally:
        assert delete_cartridge(cid) is True


def test_compound_eye_heatmap_peak_extractor() -> None:
    hm = np.zeros((64, 64), dtype=np.float32)
    hm[16, 32] = 0.92
    hm[40, 20] = 0.78
    peaks = OptionalOnnxHazardDetector._extract_peaks(hm, 0.35, w=480, h=560)
    assert peaks.shape == (2, 2)
    target = OptionalOnnxHazardDetector._extract_single_target(hm, 0.30, w=480, h=560)
    assert target is not None
    cx, cy, conf = target
    assert abs(cx - (32.5 * 480.0 / 64.0)) < 2.0
    assert abs(cy - (16.5 * 560.0 / 64.0)) < 2.0
    assert conf > 0.9


def test_trainer_personality_es_and_watch_me_imitation() -> None:
    reg = PluginRegistry()
    trainer = FlyGymTrainer()

    # 1. Fast 4-generation Dale-Law-locked ES check
    trainer.start_personality_training(
        name="pytest_aggro_fly",
        base_brain_id="L2_slim2k_noMB",
        registry_brains=reg.brains,
        aggression=0.9,
        caution=0.7,
        graze_greed=0.6,
        generations=4,
        eval_steps=180,
    )
    deadline = time.time() + 25.0
    st = trainer.get_status()
    while time.time() < deadline and st["state"] == "running":
        time.sleep(0.2)
        st = trainer.get_status()

    assert st["state"] == "completed", st
    assert st["dale_violations"] == 0
    assert st["output_brain_id"].startswith("custom_")
    out_id = st["output_brain_id"]

    # Clean up temp brain files created by pytest
    from flyking.core.paths import get_plugins_dir

    for ext in (".npz", ".json"):
        p = get_plugins_dir() / "brains" / f"{out_id}{ext}"
        if p.exists():
            p.unlink()

    # 2. Pure-Vision "Watch Me Play" Imitation check
    trainer.start_watch_me(name="pytest_apprentice", base_brain_id="L2_slim2k_noMB")
    rng = np.random.default_rng(42)
    for k in range(48):
        dn = rng.normal(0.0, 0.5, size=(56,)).astype(np.float32)
        trainer.record_demo_step(dn, obs_vx=3.0 if k % 2 == 0 else -3.0, obs_vy=0.0, focused=False)
    st2 = trainer.finish_watch_me_and_learn(reg.brains)
    assert st2["state"] == "completed", st2
    assert st2["dale_violations"] == 0
    out_id2 = st2["output_brain_id"]
    for ext in (".npz", ".json"):
        p = get_plugins_dir() / "brains" / f"{out_id2}{ext}"
        if p.exists():
            p.unlink()

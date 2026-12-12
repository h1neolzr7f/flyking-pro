"""Paired closed-loop arena evaluation. stdout is JSON Lines."""
import argparse
import hashlib
import json
import os
import platform
import subprocess
from pathlib import Path
from time import perf_counter

import numpy as np

from flyking.adapters.builtin_arena import BuiltinArenaAdapter, STAGES
from flyking.core.brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine, DIRS
from flyking.plugins_sdk.base import ControlAction

ALL_MODES = (
    "trained",
    "fixed_random_readout",
    "geometry",
    "geometry_aimed",
    "stateless",
    "no_feedback",
    "feedforward_dag",
    "zero_synapses",
)

MODE_ABLATION = {
    "trained": "none",
    "fixed_random_readout": "none",
    "stateless": "stateless",
    "no_feedback": "no_feedback",
    "feedforward_dag": "feedforward_dag",
    "zero_synapses": "zero_synapses",
}


def resolve_revision() -> str | None:
    env_sha = os.getenv("GITHUB_SHA")
    if env_sha:
        return env_sha
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "HEAD"],
            cwd=Path(__file__).resolve().parent.parent,
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return out or None
    except Exception:
        return None


def geometry_aimed_action(px: float, py: float, bx: float, tel: dict) -> ControlAction:
    """Short-horizon clearance with boss horizontal alignment on safe frames."""
    clearance = tel["sector_clearance"]
    dx = bx - px
    dx_dir = 1.0 if dx > 10.0 else (-1.0 if dx < -10.0 else 0.0)
    y_dir = 1.0 if py < 360.0 else (-1.0 if py > 480.0 else 0.0)
    safe = clearance > 0.35
    align_bonus = np.where(safe, 0.14 * (DIRS[:, 0] * dx_dir) - 0.03 * np.abs(DIRS[:, 1]) + 0.03 * (DIRS[:, 1] * y_dir), 0.0)
    index = int(np.argmax(clearance + align_bonus))
    x, y = DIRS[index]
    return ControlAction(float(x), float(y), index >= 9, True)


def evaluate(engine, mode, seed, limit):
    arena = BuiltinArenaAdapter()
    arena.start()
    p = arena.reset(seed)
    engine.reset()
    hits = bosses = grazes = 0
    times = []
    outcome = "timeout"
    for frame in range(1, limit + 1):
        start = perf_counter()
        if mode == "geometry":
            _, tel = engine.extract_eye(p.px, p.py, p.bx, p.by, p.bullets)
            index = int(np.argmax(tel["sector_clearance"]))
            x, y = DIRS[index]
            action = ControlAction(float(x), float(y), index >= 9, True)
        elif mode == "geometry_aimed":
            _, tel = engine.extract_eye(p.px, p.py, p.bx, p.by, p.bullets)
            action = geometry_aimed_action(p.px, p.py, p.bx, tel)
        else:
            d = engine.step(p.px, p.py, p.bx, p.by, p.bullets, playstyle="zen_lnn", auto_deathbomb=False)
            action = ControlAction(d.move_x, d.move_y, d.focus, True)
        times.append((perf_counter() - start) * 1000)
        p = arena.step(action)
        hits += p.hits_delta
        grazes += p.graze_delta
        bosses += int(p.boss_defeated)
        # The demo refills lives automatically. Stop before counting a continue.
        if hits >= 3:
            outcome = "lost"
            break
        if bosses == len(STAGES):
            outcome = "clear"
            break
    arena.stop()
    row = dict(
        mode=mode,
        seed=seed,
        frames=frame,
        limit=limit,
        bosses=bosses,
        hits=hits,
        grazes=grazes,
        outcome=outcome,
        no_hit_clear=outcome == "clear" and hits == 0,
        decision_ms=dict(zip(("p50", "p95", "p99"), np.percentile(times, [50, 95, 99]).round(4).tolist())),
    )
    if mode in MODE_ABLATION:
        row["ablation_stats"] = dict(engine.ablation_stats)
    return row


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seeds", type=int, nargs="+", default=[90009, 90010, 90011])
    parser.add_argument("--frames", type=int, default=36000)
    parser.add_argument("--modes", nargs="+", choices=ALL_MODES, default=list(ALL_MODES))
    parser.add_argument(
        "--brain",
        choices=[k for k, m in BUILTIN_BRAINS.items() if not m.get("untrained")],
        default="L2_slim2k_noMB",
    )
    args = parser.parse_args()
    if args.frames < 1:
        parser.error("--frames must be positive")
    m = BUILTIN_BRAINS[args.brain]
    digest = hashlib.sha256(Path(m["ckpt"]).read_bytes()).hexdigest()
    revision = resolve_revision()
    for mode in args.modes:
        ablation = MODE_ABLATION.get(mode, "none")
        engine = ConnectomeBrainEngine(
            m["variant"],
            m["ckpt"],
            untrained=(mode == "fixed_random_readout"),
            ablation=ablation,
        )
        for seed in args.seeds:
            row = evaluate(engine, mode, seed, args.frames)
            row.update(
                brain=args.brain,
                checkpoint_sha256=digest,
                revision=revision,
                python=platform.python_version(),
                numpy=np.__version__,
            )
            print(json.dumps(row, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()

"""Paired closed-loop arena evaluation. stdout is JSON Lines."""
import argparse
import hashlib
import json
import os
import platform
from pathlib import Path
from time import perf_counter

import numpy as np

from flyking.adapters.builtin_arena import BuiltinArenaAdapter, STAGES
from flyking.core.brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine, DIRS
from flyking.plugins_sdk.base import ControlAction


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
    return dict(mode=mode, seed=seed, frames=frame, limit=limit, bosses=bosses,
                hits=hits, grazes=grazes, outcome=outcome, no_hit_clear=outcome == "clear" and hits == 0,
                decision_ms=dict(zip(("p50", "p95", "p99"), np.percentile(times, [50, 95, 99]).round(4).tolist())))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seeds", type=int, nargs="+", default=[90009, 90010, 90011])
    parser.add_argument("--frames", type=int, default=36000)
    parser.add_argument("--brain", choices=[k for k, m in BUILTIN_BRAINS.items() if not m.get("untrained")],
                        default="L2_slim2k_noMB")
    args = parser.parse_args()
    if args.frames < 1:
        parser.error("--frames must be positive")
    m = BUILTIN_BRAINS[args.brain]
    digest = hashlib.sha256(Path(m["ckpt"]).read_bytes()).hexdigest()
    for mode in ("trained", "fixed_random_readout", "geometry", "no_recurrence"):
        engine = ConnectomeBrainEngine(m["variant"], m["ckpt"], untrained=mode == "fixed_random_readout")
        if mode == "no_recurrence":
            engine.rec_gain = 0.0
        for seed in args.seeds:
            row = evaluate(engine, mode, seed, args.frames)
            row.update(brain=args.brain, checkpoint_sha256=digest, revision=os.getenv("GITHUB_SHA"),
                       python=platform.python_version(), numpy=np.__version__)
            print(json.dumps(row, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()

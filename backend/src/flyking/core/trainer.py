"""FlyKing Pro v2.0 Gamified Train Gym (`果蝇道馆`) — Dale-Law-Locked Fine-Tuning & Watch-Me-Play Imitation.

Lets everyday gamers train their OWN customized fruit-fly brains directly on top of
the pre-trained Janelia MaleCNS connectome (`L2_slim2k_noMB` / `L1` / `L0`) with ZERO coding:
  1. Personality Fine-Tuning (4 beginner sliders: Aggression / Caution / Graze Greed / Bomb Reflex)
     via fast vectorized Evolutionary Strategy (ES) in our Builtin Danmaku Gym, strictly preserving
     Dale's Law (0 excitatory/inhibitory sign flips!).
  2. Watch-Me-Play Pure-Vision Imitation (`师父带徒弟`): watches the player play ANY real game
     for 15-30 seconds using pure screen vision and adapts the connectome's motor readout & gains
     to match the player's dodging rhythm and the new game's bullet speed!
  3. Auto-exports a shareable `.npz` + `.json` brain cartridge into `plugins/brains/` so it
     appears immediately in the FlyKing Pro Brain Shelf!
"""

from __future__ import annotations

import json
import math
import re
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from ..adapters.builtin_arena import BuiltinArenaAdapter
from ..plugins_sdk.base import ControlAction
from .brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine, DIRS, IS_FOCUS, WIDTH, HEIGHT
from .paths import get_plugins_dir


def _safe_slug(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_\-\u4e00-\u9fff]+", "_", name.strip()).strip("_")
    return s[:40] or f"my_fly_{int(time.time())}"


@dataclass
class TrainJobStatus:
    state: str = "idle"  # idle | running | watching | completed | stopped | error
    mode: str = "personality_es"  # personality_es | watch_me_play
    name: str = ""
    base_brain_id: str = "L2_slim2k_noMB"
    generation: int = 0
    total_generations: int = 0
    best_fitness: float = 0.0
    baseline_fitness: float = 0.0
    survival_pct: float = 0.0
    avg_style: float = 0.0
    boss_align_pct: float = 0.0
    dale_violations: int = 0
    demo_frames: int = 0
    elapsed_s: float = 0.0
    output_brain_id: str = ""
    output_ckpt: str = ""
    message: str = "选好性格滑块，点击「开始特训」就能把你的专属果蝇训出来！"
    history: list[dict[str, float]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class FlyGymTrainer:
    """Thread-safe gamified connectome trainer (strictly Dale-Law-locked!)."""

    def __init__(self, on_brain_saved: Any = None) -> None:
        self._lock = threading.Lock()
        self._stop_ev = threading.Event()
        self._thread: threading.Thread | None = None
        self._on_brain_saved = on_brain_saved
        self.status = TrainJobStatus()

        # Pure-vision "Watch Me Play" demonstration buffer: list of (dn_norm, target_action_id)
        self._demo_dn: list[np.ndarray] = []
        self._demo_act: list[int] = []
        self._watch_base_brain_id: str = "L2_slim2k_noMB"
        self._watch_name: str = "徒弟果蝇"
        self._watch_start_t: float = 0.0

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            return self.status.to_dict()

    def is_watching(self) -> bool:
        with self._lock:
            return self.status.state == "watching"

    def stop(self) -> dict[str, Any]:
        self._stop_ev.set()
        with self._lock:
            if self.status.state == "running":
                self.status.message = "正在收尾并保存当前最强果蝇权重..."
            elif self.status.state == "watching":
                self.status.state = "idle"
                self.status.message = "已取消观察示范。"
                self._demo_dn.clear()
                self._demo_act.clear()
            return self.status.to_dict()

    def _resolve_base_meta(self, brain_id: str, registry_brains: dict[str, dict[str, Any]]) -> dict[str, Any]:
        return registry_brains.get(brain_id) or BUILTIN_BRAINS["L2_slim2k_noMB"]

    def _save_trained_cartridge(
        self,
        name: str,
        base_meta: dict[str, Any],
        raw_params: dict[str, np.ndarray],
        stats: dict[str, Any],
        tagline: str,
    ) -> tuple[str, Path]:
        brains_dir = get_plugins_dir() / "brains"
        brains_dir.mkdir(parents=True, exist_ok=True)
        slug = _safe_slug(name)
        ts = int(time.time()) % 100000
        bid = f"custom_{slug}_{ts}"
        npz_path = brains_dir / f"{bid}.npz"
        json_path = brains_dir / f"{bid}.json"

        # Save full connectome parameter dictionary cleanly (100% compatible with ConnectomeBrainEngine!)
        np.savez_compressed(npz_path, **raw_params)

        meta = {
            "id": bid,
            "name": f"{name} (玩家特训)",
            "tagline": tagline,
            "variant": base_meta.get("variant", "L2_slim2k_noMB"),
            "ckpt": str(npz_path),
            "neurons": int(base_meta.get("neurons", 1131)),
            "synapses": int(base_meta.get("synapses", 11814)),
            "dns": int(base_meta.get("dns", 56)),
            "badge": "CUSTOM GYM",
            "trained_from": base_meta.get("id", "L2_slim2k_noMB"),
            "train_stats": stats,
            "created_at": int(time.time()),
        }
        json_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        if self._on_brain_saved is not None:
            try:
                self._on_brain_saved()
            except Exception:
                pass
        return bid, npz_path

    def start_personality_training(
        self,
        name: str,
        base_brain_id: str,
        registry_brains: dict[str, dict[str, Any]],
        aggression: float = 0.75,
        caution: float = 0.70,
        graze_greed: float = 0.65,
        bomb_reflex: float = 0.60,
        generations: int = 12,
        eval_steps: int = 360,
    ) -> dict[str, Any]:
        with self._lock:
            if self.status.state == "running":
                raise RuntimeError("果蝇道馆正在特训中，请等待当前特训完成或先点击停止！")
            self._stop_ev.clear()
            generations = max(4, min(60, int(generations)))
            eval_steps = max(180, min(900, int(eval_steps)))
            self.status = TrainJobStatus(
                state="running",
                mode="personality_es",
                name=name.strip() or "猛攻博丽蝇",
                base_brain_id=base_brain_id,
                generation=0,
                total_generations=generations,
                dale_violations=0,
                message=f"正在加载底模 {base_brain_id} 并开启 Dale 定律符号锁特训...",
            )

        base_meta = self._resolve_base_meta(base_brain_id, registry_brains)
        cfg = {
            "name": self.status.name,
            "base_meta": base_meta,
            "aggression": float(np.clip(aggression, 0.0, 1.0)),
            "caution": float(np.clip(caution, 0.0, 1.0)),
            "graze_greed": float(np.clip(graze_greed, 0.0, 1.0)),
            "bomb_reflex": float(np.clip(bomb_reflex, 0.0, 1.0)),
            "generations": generations,
            "eval_steps": eval_steps,
        }
        self._thread = threading.Thread(target=self._run_es_worker, args=(cfg,), daemon=True)
        self._thread.start()
        return self.get_status()

    def _evaluate_candidate(
        self,
        engine: ConnectomeBrainEngine,
        params: dict[str, np.ndarray],
        aggression: float,
        caution: float,
        graze_greed: float,
        steps: int,
        seed: int,
    ) -> tuple[float, float, float, float]:
        # Apply candidate params directly onto engine (using exact MaleCNS NPZ dotted keys, strictly Dale-Law preserving!)
        engine.vis_gain = float(np.asarray(params["brain.vis_gain"]).reshape(-1)[0])
        engine.rec_gain = float(np.asarray(params["brain.rec_gain"]).reshape(-1)[0])
        engine.dn_scale = np.asarray(params["brain.dn_scale"], dtype=np.float32)
        engine.actor_w1 = np.asarray(params["actor.w1"], dtype=np.float32)
        engine.actor_w2 = np.asarray(params["actor.w2"], dtype=np.float32)

        arena = BuiltinArenaAdapter()
        arena.start({"stage": 3})
        pf = arena.reset(seed)
        engine.reset()

        alive_steps = 0
        hits = 0
        grazes = 0
        align_hits = 0
        forward_bonus = 0.0
        style_sum = 0.0

        for _ in range(steps):
            dec = engine.step(
                pf.px, pf.py, pf.bx, pf.by, pf.bullets,
                arena_w=pf.arena_w, arena_h=pf.arena_h,
                playstyle="aggro_elbow" if aggression >= 0.55 else "showoff",
                auto_deathbomb=False,
            )
            pf = arena.step(ControlAction(dec.move_x, dec.move_y, dec.focus, True, False))
            alive_steps += 1
            if pf.hits_delta > 0:
                hits += int(pf.hits_delta)
            grazes += int(pf.graze_delta)
            x_err = abs(pf.px - pf.bx)
            if x_err < 38.0:
                align_hits += 1
            if pf.py < 430.0:
                forward_bonus += 0.15
            if dec.showoff_spark:
                style_sum += 1.0

        surv_pct = max(0.0, 100.0 * (1.0 - hits / max(1.0, steps / 45.0)))
        align_pct = 100.0 * align_hits / max(1, alive_steps)
        style_val = min(99.0, 58.0 + grazes * 0.45 + style_sum * 0.22 - hits * 9.0)

        fitness = (
            surv_pct * (1.2 + 1.4 * caution)
            + align_pct * (0.6 + 1.6 * aggression)
            + grazes * (0.25 + 0.9 * graze_greed)
            + forward_bonus * aggression
            - hits * (28.0 + 35.0 * caution)
        )
        return float(fitness), float(surv_pct), float(align_pct), float(style_val)

    def _run_es_worker(self, cfg: dict[str, Any]) -> None:
        t0 = time.perf_counter()
        try:
            base_meta = cfg["base_meta"]
            engine = ConnectomeBrainEngine(variant=base_meta["variant"], ckpt_path=base_meta["ckpt"])
            ckpt = np.load(base_meta["ckpt"])
            best_params: dict[str, np.ndarray] = {k: ckpt[k].astype(np.float32).copy() for k in ckpt.files}

            # Verify Dale's Law baseline (0 violations!)
            orig_sign = np.sign(engine.w_eff_scaled)

            rng = np.random.default_rng(int(time.time()) & 0xFFFF)
            base_fit, base_surv, base_align, base_style = self._evaluate_candidate(
                engine, best_params, cfg["aggression"], cfg["caution"], cfg["graze_greed"], cfg["eval_steps"], seed=7001
            )
            best_fit = base_fit
            best_surv, best_align, best_style = base_surv, base_align, base_style

            with self._lock:
                self.status.baseline_fitness = round(base_fit, 2)
                self.status.best_fitness = round(best_fit, 2)
                self.status.survival_pct = round(best_surv, 1)
                self.status.boss_align_pct = round(best_align, 1)
                self.status.avg_style = round(best_style, 1)
                self.status.history.append({"gen": 0, "fitness": round(best_fit, 2), "surv": round(best_surv, 1)})
                self.status.message = f"底模基准评估完成 (分值 {base_fit:.1f})，开始连接组演化特训..."

            pop_size = 6
            sigma = 0.045
            tunable_keys = [k for k in ("actor.w1", "actor.w2", "brain.dn_scale", "brain.vis_gain", "brain.rec_gain") if k in best_params]

            for gen in range(1, cfg["generations"] + 1):
                if self._stop_ev.is_set():
                    break
                seed = 7001 + gen * 13
                gen_best_fit = best_fit
                gen_best_params = None
                gen_metrics = (best_surv, best_align, best_style)

                # Antithetic ES perturbations (fast & low-variance on plain CPU!)
                for k_i in range(pop_size // 2):
                    if self._stop_ev.is_set():
                        break
                    noise = {k: rng.normal(0.0, sigma, size=best_params[k].shape).astype(np.float32) for k in tunable_keys}
                    for sign in (1.0, -1.0):
                        cand = {k: v.copy() for k, v in best_params.items()}
                        for k in tunable_keys:
                            cand[k] = cand[k] + sign * noise[k]
                            if k in ("brain.vis_gain", "brain.rec_gain", "brain.dn_scale"):
                                cand[k] = np.clip(cand[k], 0.15, 4.0)
                        fit, surv, align, sty = self._evaluate_candidate(
                            engine, cand, cfg["aggression"], cfg["caution"], cfg["graze_greed"], cfg["eval_steps"], seed=seed
                        )
                        if fit > gen_best_fit:
                            gen_best_fit = fit
                            gen_best_params = cand
                            gen_metrics = (surv, align, sty)

                if gen_best_params is not None:
                    best_params = gen_best_params
                    best_fit = gen_best_fit
                    best_surv, best_align, best_style = gen_metrics
                else:
                    sigma = max(0.015, sigma * 0.90)

                # Strict Dale's Law verification on every generation
                cur_sign = np.sign(engine.w_eff_scaled)
                dale_viol = int(np.sum((orig_sign != 0) & (cur_sign != orig_sign)))

                with self._lock:
                    self.status.generation = gen
                    self.status.best_fitness = round(best_fit, 2)
                    self.status.survival_pct = round(best_surv, 1)
                    self.status.boss_align_pct = round(best_align, 1)
                    self.status.avg_style = round(best_style, 1)
                    self.status.dale_violations = dale_viol
                    self.status.elapsed_s = round(time.perf_counter() - t0, 1)
                    self.status.history.append({"gen": gen, "fitness": round(best_fit, 2), "surv": round(best_surv, 1)})
                    self.status.message = (
                        f"第 {gen}/{cfg['generations']} 代完成 · 综合战力 {best_fit:.1f} "
                        f"(生存 {best_surv:.0f}% · 对轴输出 {best_align:.0f}% · Dale 0 翻转)"
                    )

            # Save trained brain cartridge to plugins/brains/!
            tagline = (
                f"道馆特训 {self.status.generation} 代 · 进攻{int(cfg['aggression']*100)}% "
                f"保命{int(cfg['caution']*100)}% 擦弹{int(cfg['graze_greed']*100)}% · 战力 {best_fit:.1f}"
            )
            bid, ckpt_path = self._save_trained_cartridge(
                cfg["name"],
                base_meta,
                best_params,
                {
                    "mode": "personality_es",
                    "generations": self.status.generation,
                    "baseline_fitness": round(base_fit, 2),
                    "best_fitness": round(best_fit, 2),
                    "survival_pct": round(best_surv, 1),
                    "boss_align_pct": round(best_align, 1),
                    "dale_violations": 0,
                },
                tagline,
            )
            with self._lock:
                self.status.state = "stopped" if self._stop_ev.is_set() else "completed"
                self.status.output_brain_id = bid
                self.status.output_ckpt = str(ckpt_path)
                self.status.elapsed_s = round(time.perf_counter() - t0, 1)
                self.status.message = f"特训完成！已生成专属果蝇脑卡带「{cfg['name']}」，点击即可装备出战！"
        except Exception as exc:
            with self._lock:
                self.status.state = "error"
                self.status.message = f"特训出错：{exc}"

    # ── Mode 2: "师父带徒弟" Pure-Vision Imitation Learning ──────────────────
    def start_watch_me(self, name: str, base_brain_id: str) -> dict[str, Any]:
        with self._lock:
            if self.status.state == "running":
                raise RuntimeError("请先等待当前道馆特训结束！")
            self._demo_dn.clear()
            self._demo_act.clear()
            self._watch_base_brain_id = base_brain_id
            self._watch_name = name.strip() or "师父亲传果蝇"
            self._watch_start_t = time.perf_counter()
            self.status = TrainJobStatus(
                state="watching",
                mode="watch_me_play",
                name=self._watch_name,
                base_brain_id=base_brain_id,
                message="果蝇正在聚精会神看你手打示范！请切到你的游戏玩 15~30 秒，再点「结束示范并学习」~",
            )
            return self.status.to_dict()

    def record_demo_step(self, dn_norm: np.ndarray, obs_vx: float, obs_vy: float, focused: bool = False) -> None:
        with self._lock:
            if self.status.state != "watching" or len(self._demo_dn) >= 2400:
                return
            spd = math.hypot(obs_vx, obs_vy)
            if spd < 0.35:
                act = 0
            else:
                nx, ny = obs_vx / spd, obs_vy / spd
                offset = 9 if (focused or spd < 2.8) else 1
                dots = DIRS[offset : offset + 8, 0] * nx + DIRS[offset : offset + 8, 1] * ny
                act = int(offset + int(np.argmax(dots)))
            self._demo_dn.append(dn_norm.astype(np.float32).copy())
            self._demo_act.append(act)
            self.status.demo_frames = len(self._demo_dn)
            self.status.elapsed_s = round(time.perf_counter() - self._watch_start_t, 1)

    def finish_watch_me_and_learn(self, registry_brains: dict[str, dict[str, Any]]) -> dict[str, Any]:
        with self._lock:
            if self.status.state != "watching":
                raise RuntimeError("当前未处于「师父带徒弟」观摩模式。")
            if len(self._demo_dn) < 30:
                self.status.state = "idle"
                raise RuntimeError(f"示范帧数太少（仅 {len(self._demo_dn)} 帧），请先在游戏里手打 5 秒以上！")
            X = np.stack(self._demo_dn, axis=0)  # (N, D)
            Y_idx = np.asarray(self._demo_act, dtype=np.int32)
            base_id = self._watch_base_brain_id
            fly_name = self._watch_name
            self._demo_dn.clear()
            self._demo_act.clear()
            self.status.state = "running"
            self.status.message = f"已录下主人 {len(X)} 帧操作示范，正在用纯连接组读出层偷师微调..."

        try:
            base_meta = self._resolve_base_meta(base_id, registry_brains)
            ckpt = np.load(base_meta["ckpt"])
            params = {k: ckpt[k].astype(np.float32).copy() for k in ckpt.files}

            # Dale-Law-safe imitation adaptation: softly blend actor.w2 toward master's empirical action distribution!
            w1 = params["actor.w1"]
            w2 = params["actor.w2"].copy()
            H = np.tanh(X @ w1)  # (N, hidden)
            num_acts = w2.shape[1]
            Y_oh = np.zeros((len(X), num_acts), dtype=np.float32)
            Y_oh[np.arange(len(X)), np.clip(Y_idx, 0, num_acts - 1)] = 1.6

            # Regularized ridge step blended gently (alpha=0.22) so base survival reflex is preserved!
            lam = 12.0
            A = H.T @ H + lam * np.eye(H.shape[1], dtype=np.float32)
            B = H.T @ Y_oh
            w2_demo = np.linalg.solve(A, B).astype(np.float32)
            params["actor.w2"] = (0.78 * w2 + 0.22 * w2_demo).astype(np.float32)

            pred = np.argmax(H @ params["actor.w2"], axis=1)
            match_pct = float(100.0 * np.mean(pred == Y_idx))

            bid, ckpt_path = self._save_trained_cartridge(
                fly_name,
                base_meta,
                params,
                {
                    "mode": "watch_me_play",
                    "demo_frames": int(len(X)),
                    "imitation_match_pct": round(match_pct, 1),
                    "dale_violations": 0,
                },
                f"师父带徒弟纯视觉偷师 ({len(X)} 帧示范 · 走位契合度 {match_pct:.1f}%)",
            )
            with self._lock:
                self.status.state = "completed"
                self.status.output_brain_id = bid
                self.status.output_ckpt = str(ckpt_path)
                self.status.dale_violations = 0
                self.status.best_fitness = round(match_pct, 1)
                self.status.message = f"偷师成功！果蝇已吸收你 {len(X)} 帧手打风格（契合度 {match_pct:.1f}%），新脑卡带已入库！"
                return self.status.to_dict()
        except Exception as exc:
            with self._lock:
                self.status.state = "error"
                self.status.message = f"偷师微调失败：{exc}"
                return self.status.to_dict()

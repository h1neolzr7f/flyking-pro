"""FlyKing Pro 60Hz Pure-Connectome Brain Engine (Zero-JAX, Dale's-Law Compliant).

Loads any trained MaleCNS Drosophila connectome `.npz` cartridge and runs sparse
recurrent synaptic propagation (`np.bincount`) at 60Hz+ on plain CPU (<1.5ms/frame
for 1,131N-2,000N kings), exposing rich real-time neuro-telemetry for the
transparent HUD overlay (compound eye LPLC2+LC10, LC4 global retinotopy,
17-sector safety rays, Top-16 DN bars, and 3 playstyles: showoff / zen_lnn / clutch_rescue).
"""

from __future__ import annotations

from collections import deque
import math
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import numpy as np

from .brain_atlas import build_brain_atlas
from .connectome import FV, GC, GR, ConnectomeSpec, load_connectome
from .paths import get_brains_dir

BRAINS_DIR = get_brains_dir()

WIDTH = 460.0
HEIGHT = 580.0
WALL_MARGIN = 28.0
PLAYER_RADIUS = 3.5
BOSS_RADIUS = 24.0
SPEED_NORMAL = 5.0
SPEED_FOCUS = 3.0
EDGE_X_MIN = 35.0
EDGE_X_MAX = WIDTH - 35.0
EDGE_Y_MIN = 150.0
EDGE_Y_MAX = HEIGHT - 70.0
FOVEA_CELL_PX = 12.0

_D = 0.70710678
DIRS = np.array(
    [
        [0.0, 0.0],
        [0.0, -1.0], [_D, -_D], [1.0, 0.0], [_D, _D],
        [0.0, 1.0], [-_D, _D], [-1.0, 0.0], [-_D, -_D],
        [0.0, -1.0], [_D, -_D], [1.0, 0.0], [_D, _D],
        [0.0, 1.0], [-_D, _D], [-1.0, 0.0], [-_D, -_D],
    ],
    dtype=np.float32,
)
IS_FOCUS = np.array([0.0] + [0.0] * 8 + [1.0] * 8, dtype=np.float32)
CAND_SPD = np.where(IS_FOCUS > 0.5, SPEED_FOCUS, SPEED_NORMAL)
CAND_VX = DIRS[:, 0] * CAND_SPD
CAND_VY = DIRS[:, 1] * CAND_SPD

AZ_CENTERS = np.linspace(0.0, 2.0 * np.pi, 16, endpoint=False, dtype=np.float32)
BDX_CENTERS = np.linspace(-230.0, 230.0, 8, dtype=np.float32)
BDY_CENTERS = np.linspace(0.0, 450.0, 8, dtype=np.float32)
PX_CENTERS = np.linspace(0.10, 0.90, 4, dtype=np.float32)
PY_CENTERS = np.linspace(0.18, 0.90, 5, dtype=np.float32)

PlayStyle = Literal["showoff", "zen_lnn", "clutch_rescue", "aggro_elbow"]
AblationMode = Literal["none", "stateless", "no_feedback", "feedforward_dag", "zero_synapses"]
VALID_ABLATIONS: tuple[AblationMode, ...] = ("none", "stateless", "no_feedback", "feedforward_dag", "zero_synapses")

BUILTIN_BRAINS: dict[str, dict[str, Any]] = {
    "L2_slim2k_noMB": {
        "id": "L2_slim2k_noMB",
        "name": "蝇王·极速全能 (L2 1,131N)",
        "tagline": "轻量视觉回路 · 56 个下降神经元",
        "variant": "L2_slim2k_noMB",
        "ckpt": str(BRAINS_DIR / "L2_slim2k_noMB_DANMAKU_KING.npz"),
        "neurons": 1131,
        "synapses": 11814,
        "dns": 56,
        "badge": "ALL-ROUND KING",
    },
    "L1_slim2k_mb": {
        "id": "L1_slim2k_mb",
        "name": "蝇王·蘑菇体学霸 (L1 2,000N)",
        "tagline": "含蘑菇体的回路 · 56 个下降神经元",
        "variant": "L1_slim2k_mb",
        "ckpt": str(BRAINS_DIR / "L1_slim2k_mb_DANMAKU_KING.npz"),
        "neurons": 2000,
        "synapses": 25346,
        "dns": 56,
        "badge": "WITH MB",
    },
    "L0_tierA_full": {
        "id": "L0_tierA_full",
        "name": "蝇皇·Tier-A 大型回路 (L0 6,497N)",
        "tagline": "305,852 条连接 · 161 个下降神经元",
        "variant": "L0_tierA_full",
        "ckpt": str(BRAINS_DIR / "L0_tierA_full_DANMAKU_KING.npz"),
        "neurons": 6497,
        "synapses": 305852,
        "dns": 161,
        "badge": "TIER A",
    },
    "C0_dumb_fly": {
        "id": "C0_dumb_fly",
        "name": "C0 固定参数对照",
        "tagline": "L2 拓扑与原始边权，固定增益，随机读出（种子 2026）",
        "variant": "L2_slim2k_noMB",
        "ckpt": str(BRAINS_DIR / "L2_slim2k_noMB_DANMAKU_KING.npz"),
        "neurons": 1131,
        "synapses": 11814,
        "dns": 56,
        "badge": "FIXED CONTROL",
        "untrained": True,
    },
}


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -30.0, 30.0)))


def _softplus(x: np.ndarray) -> np.ndarray:
    return np.log1p(np.exp(-np.abs(x))) + np.maximum(x, 0.0)


@dataclass
class BrainDecision:
    action_id: int
    move_x: float
    move_y: float
    focus: bool
    shoot: bool
    bomb: bool
    lplc2_peak: float
    dn_energy: float
    min_bullet_dist: float
    danger_level: float
    infer_ms: float
    # Rich neuro-telemetry for transparent HUD widgets
    fovea_ttc: list[list[float]]
    fovea_dens: list[list[float]]
    global_ttc: list[list[float]]
    sector_clearance: list[float]
    dn_top16: list[float]
    showoff_spark: bool
    # True-fly 3D glass brain & spike raster telemetry
    active_spikes: list[int]
    left_drive: float
    right_drive: float
    gf_potential: float


class ConnectomeBrainEngine:
    """Zero-JAX, Dale's-Law sparse recurrent fruit-fly brain engine for real-time play."""

    def __init__(
        self,
        variant: str,
        ckpt_path: str | Path,
        silenced: bool = False,
        untrained: bool = False,
        ablation: AblationMode = "none",
    ):
        if ablation not in VALID_ABLATIONS:
            raise ValueError(f"Unknown ablation mode: {ablation!r}")
        self.variant = variant
        self.ckpt_path = Path(ckpt_path)
        self.spec: ConnectomeSpec = load_connectome(variant)
        self.silenced = silenced
        self.untrained = untrained
        self.ablation: AblationMode = ablation
        data = np.load(self.ckpt_path)

        syn_logit = data["brain.syn_logit"].astype(np.float32)
        gain = np.ones_like(syn_logit) if untrained else 0.1 + 3.9 * _sigmoid(syn_logit)
        w_eff = (self.spec.edge_bio_weight * gain).astype(np.float32)

        # Verify Dale's Law at load time (0 sign flips!)
        nz = np.abs(self.spec.edge_bio_weight) > 1e-12
        self.dales_sign_flips = int(np.sum(np.sign(w_eff[nz]) != np.sign(self.spec.edge_bio_weight[nz])))
        self.dales_ok = self.dales_sign_flips == 0

        col_l1 = np.bincount(self.spec.edge_post, weights=np.abs(w_eff), minlength=self.spec.n_nodes).astype(np.float32)
        scale = np.minimum(1.0, 2.5 / np.maximum(col_l1, 1e-6))
        self.w_eff_scaled = (w_eff * scale[self.spec.edge_post]).astype(np.float32)

        self.vis_gain = _softplus(data["brain.vis_gain"].astype(np.float32))
        self.rec_gain = float(_softplus(np.asarray(data["brain.rec_gain"], dtype=np.float32)))
        ll = data["brain.leak_logit"].astype(np.float32)
        if ll.ndim == 0:
            self.leak = np.full((self.spec.n_nodes,), float(_sigmoid(ll)), dtype=np.float32)
        else:
            self.leak = _sigmoid(ll[self.spec.node_type_id]).astype(np.float32)
        self.dn_scale = data["brain.dn_scale"].astype(np.float32)
        if untrained:
            # Only shapes come from the trained checkpoint in this control.
            self.vis_gain = np.ones_like(self.vis_gain)
            self.rec_gain = 1.0
            self.leak = np.full_like(self.leak, 0.5)
            self.dn_scale = np.ones_like(self.dn_scale)
            rng = np.random.default_rng(2026)
            self.actor_w1 = (rng.standard_normal(data["actor.w1"].shape) * 0.25).astype(np.float32)
            self.actor_w2 = (rng.standard_normal(data["actor.w2"].shape) * 0.25).astype(np.float32)
        else:
            self.actor_w1 = data["actor.w1"].astype(np.float32)
            self.actor_w2 = data["actor.w2"].astype(np.float32)

        # Build authentic MaleCNS 3D Glass Brain anatomical atlas
        self.atlas = build_brain_atlas(self.spec)
        self._sampled_idx = np.asarray(self.atlas["sampled_node_ids"], dtype=np.int32)
        self._gf_nodes = np.asarray(self.atlas["region_node_map"].get("giant_fiber", []), dtype=np.int32)
        dn_hemi = np.asarray(self.atlas["dn_hemi"], dtype=np.int32)
        self._dn_left_mask = dn_hemi < 0
        self._dn_right_mask = dn_hemi >= 0
        self._stim_vec = np.zeros((self.spec.n_nodes,), dtype=np.float32)
        self._stim_ttl = 0
        self.vis_depths, self.ablation_stats = self._apply_ablation(ablation)

        self.reset()

    def _compute_vis_depths(self, weights: np.ndarray) -> np.ndarray:
        """BFS hop distance from active visual inputs along active non-zero synapses."""
        spec = self.spec
        active = spec.node_active_mask > 0.5
        adj: list[list[int]] = [[] for _ in range(spec.n_nodes)]
        for u, v, w in zip(spec.edge_pre.tolist(), spec.edge_post.tolist(), weights.tolist()):
            if active[u] and active[v] and abs(w) > 1e-12:
                adj[u].append(v)
        dist = np.full((spec.n_nodes,), -1, dtype=np.int32)
        q: deque[int] = deque()
        for u in spec.vis_indices.tolist():
            if active[u]:
                dist[u] = 0
                q.append(u)
        while q:
            u = q.popleft()
            du = int(dist[u])
            for v in adj[u]:
                if dist[v] == -1:
                    dist[v] = du + 1
                    q.append(v)
        return dist

    def _apply_ablation(self, mode: AblationMode) -> tuple[np.ndarray, dict[str, Any]]:
        """Apply graph/state ablation while reporting exact edge & DN reachability counts."""
        spec = self.spec
        active = spec.node_active_mask > 0.5
        base_dist = self._compute_vis_depths(self.w_eff_scaled)
        du = base_dist[spec.edge_pre]
        dv = base_dist[spec.edge_post]
        active_edge = active[spec.edge_pre] & active[spec.edge_post] & (np.abs(self.w_eff_scaled) > 1e-12)
        reachable_edge = active_edge & (du >= 0) & (dv >= 0)
        ff_mask = reachable_edge & (du < dv)
        lat_mask = reachable_edge & (du == dv)
        fb_mask = reachable_edge & (du > dv)

        if mode == "feedforward_dag":
            self.w_eff_scaled = (self.w_eff_scaled * ff_mask.astype(np.float32)).astype(np.float32)
        elif mode == "no_feedback":
            keep = reachable_edge & (du <= dv)
            self.w_eff_scaled = (self.w_eff_scaled * keep.astype(np.float32)).astype(np.float32)
        elif mode == "zero_synapses":
            self.rec_gain = 0.0

        eff_weights = np.zeros_like(self.w_eff_scaled) if abs(self.rec_gain) <= 1e-12 else self.w_eff_scaled
        post_dist = self._compute_vis_depths(eff_weights)
        kept_edge = active[spec.edge_pre] & active[spec.edge_post] & (np.abs(eff_weights) > 1e-12)
        vis_set = set(spec.vis_indices.tolist())
        dn_set = set(spec.dn_indices.tolist())
        reachable_dn = int(np.sum(post_dist[spec.dn_indices] >= 0))
        stats = {
            "mode": mode,
            "total_active_edges": int(np.sum(active_edge)),
            "kept_edges": int(np.sum(kept_edge)),
            "dropped_edges": int(np.sum(active_edge) - np.sum(kept_edge)),
            "feedforward_edges": int(np.sum(ff_mask)),
            "lateral_edges": int(np.sum(lat_mask)),
            "feedback_edges": int(np.sum(fb_mask)),
            "reachable_dn": reachable_dn,
            "total_dn": len(spec.dn_indices),
            "vis_dn_overlap": len(vis_set & dn_set),
        }
        return base_dist, stats

    def inject_stimulus(self, region: str, strength: float = 2.6, frames: int = 16) -> int:
        """Inject a simulated drive into a named MaleCNS anatomical region!"""
        ids = self.atlas["region_node_map"].get(region, [])
        if not ids:
            return 0
        self._stim_vec[:] = 0.0
        self._stim_vec[np.asarray(ids, dtype=np.int32)] = float(strength)
        self._stim_ttl = max(1, int(frames))
        return len(ids)

    def reset(self) -> None:
        self._stim_ttl = 0
        self._stim_vec.fill(0)
        self.h = np.zeros((self.spec.n_nodes,), dtype=np.float32)
        self.prev_vx = 0.0
        self.prev_vy = 0.0
        self.prev_focus = 0.0

    def extract_eye(
        self,
        px: float,
        py: float,
        bx: float,
        by: float,
        bullets: np.ndarray,
    ) -> tuple[np.ndarray, dict[str, Any]]:
        if bullets.shape[0] == 0:
            bullets = np.zeros((0, 5), dtype=np.float32)

        g_dens = np.zeros((GC * GR,), dtype=np.float32)
        g_app = np.zeros((GC * GR,), dtype=np.float32)
        g_ttc = np.zeros((GC * GR,), dtype=np.float32)
        f_dens = np.zeros((FV * FV,), dtype=np.float32)
        f_ttc = np.zeros((FV * FV,), dtype=np.float32)
        f_vxp = np.zeros((FV * FV,), dtype=np.float32)
        f_vxn = np.zeros((FV * FV,), dtype=np.float32)
        f_vyp = np.zeros((FV * FV,), dtype=np.float32)
        f_vyn = np.zeros((FV * FV,), dtype=np.float32)

        mvx, mvy = 0.0, 0.0
        min_dist = 999.0
        if bullets.shape[0] > 0:
            bx_a, by_a, bvx, bvy, br = bullets[:, 0], bullets[:, 1], bullets[:, 2], bullets[:, 3], bullets[:, 4]
            dx = bx_a - px
            dy = by_a - py
            dist = np.sqrt(dx * dx + dy * dy + 1e-6)
            min_dist = float(np.min(np.maximum(0.0, dist - (PLAYER_RADIUS + br))))
            vv = bvx * bvx + bvy * bvy
            ap_raw = np.clip(-(dx * bvx + dy * bvy) / (dist * 3.0), 0.0, 1.0)
            ap_global = ap_raw * np.maximum(0.0, 1.0 - dist / 700.0)

            ts = -(dx * bvx + dy * bvy) / np.maximum(vv, 1e-6)
            ts_c = np.clip(ts, 0.0, 45.0)
            miss_sq = (dx + bvx * ts_c) ** 2 + (dy + bvy * ts_c) ** 2
            ttc = np.where((vv > 1e-6) & (ts > 0.0) & (ts < 45.0), np.exp(-miss_sq / 242.0) * (1.0 - ts / 45.0), 0.0)

            gc = np.floor(bx_a / (WIDTH / GC)).astype(np.int32)
            gr = np.floor(by_a / (HEIGHT / GR)).astype(np.int32)
            in_g = (gc >= 0) & (gc < GC) & (gr >= 0) & (gr < GR)
            if np.any(in_g):
                gi = gr[in_g] * GC + gc[in_g]
                np.add.at(g_dens, gi, 0.5)
                np.maximum.at(g_app, gi, ap_global[in_g])
                np.maximum.at(g_ttc, gi, ttc[in_g])

            fc = np.floor(dx / FOVEA_CELL_PX + FV * 0.5).astype(np.int32)
            fr = np.floor(dy / FOVEA_CELL_PX + FV * 0.5).astype(np.int32)
            in_f = (fc >= 0) & (fc < FV) & (fr >= 0) & (fr < FV)
            if np.any(in_f):
                fi = fr[in_f] * FV + fc[in_f]
                np.add.at(f_dens, fi, 0.5)
                np.maximum.at(f_ttc, fi, ttc[in_f])
                np.maximum.at(f_vxp, fi, np.clip(bvx[in_f] / 4.0, 0.0, 1.0))
                np.maximum.at(f_vxn, fi, np.clip(-bvx[in_f] / 4.0, 0.0, 1.0))
                np.maximum.at(f_vyp, fi, np.clip(bvy[in_f] / 4.0, 0.0, 1.0))
                np.maximum.at(f_vyn, fi, np.clip(-bvy[in_f] / 4.0, 0.0, 1.0))

            near = (dist < 200.0) & (ap_raw > 0.0)
            if np.any(near):
                mvx = float(np.mean(bvx[near]))
                mvy = float(np.mean(bvy[near]))

            rvx = bvx[None, :] - CAND_VX[:, None]
            rvy = bvy[None, :] - CAND_VY[:, None]
            rv2 = rvx * rvx + rvy * rvy + 1e-6
            t_star = -(dx[None, :] * rvx + dy[None, :] * rvy) / rv2

            def h_safe(t_max: float) -> np.ndarray:
                tc = np.clip(t_star, 0.0, t_max)
                cx = dx[None, :] + rvx * tc
                cy = dy[None, :] + rvy * tc
                cb = np.sqrt(cx * cx + cy * cy + 1e-6) - (PLAYER_RADIUS + br[None, :])
                min_cb = np.min(cb, axis=-1)
                fx_e = np.clip(px + CAND_VX * t_max, WALL_MARGIN, WIDTH - WALL_MARGIN)
                fy_e = np.clip(py + CAND_VY * t_max, WALL_MARGIN, HEIGHT - WALL_MARGIN)
                c_boss = np.sqrt((bx - fx_e) ** 2 + (by - fy_e) ** 2 + 1e-6) - (BOSS_RADIUS + PLAYER_RADIUS + 8.0)
                w_clr = np.minimum(
                    np.minimum(fx_e - EDGE_X_MIN, EDGE_X_MAX - fx_e),
                    np.minimum(fy_e - EDGE_Y_MIN, EDGE_Y_MAX - fy_e),
                )
                return (
                    np.clip(np.tanh(np.maximum(0.0, min_cb) / 22.0), 0.0, 1.0)
                    * np.clip(np.tanh(np.maximum(0.0, c_boss) / 25.0), 0.0, 1.0)
                    * np.clip(0.5 + 0.5 * np.tanh(w_clr / 25.0), 0.15, 1.0)
                ).astype(np.float32)

            c6 = h_safe(6.0)
            c14 = h_safe(14.0)
            clearance = np.concatenate([c6, c14])
        else:
            c6 = np.ones((17,), dtype=np.float32)
            clearance = np.ones((34,), dtype=np.float32)

        g_dens_c = np.minimum(1.0, g_dens)
        g_dens_c = g_dens_c - np.mean(g_dens_c)
        f_dens_c = np.minimum(1.0, f_dens)

        bdx, bdy = bx - px, py - by
        bdist = math.hypot(bdx, bdy) + 1e-6
        ang = math.atan2(bdx, -bdy) % (2.0 * math.pi)
        da = np.abs(ang - AZ_CENTERS)
        da = np.minimum(da, 2.0 * np.pi - da)
        boss_az = (np.exp(-(da * da) / (2.0 * 0.35 * 0.35)) * max(0.2, 1.0 - bdist / 600.0)).astype(np.float32)
        boss_dx = np.exp(-((bdx - BDX_CENTERS) ** 2) / (2.0 * 40.0 * 40.0)).astype(np.float32)
        boss_dy = np.exp(-((bdy - BDY_CENTERS) ** 2) / (2.0 * 45.0 * 45.0)).astype(np.float32)

        px_n, py_n = px / WIDTH, py / HEIGHT
        p_x = np.exp(-((px_n - PX_CENTERS) ** 2) / (2.0 * 0.14 * 0.14)).astype(np.float32)
        p_y = np.exp(-((py_n - PY_CENTERS) ** 2) / (2.0 * 0.12 * 0.12)).astype(np.float32)
        proprio = np.concatenate([
            p_x, p_y,
            np.array([
                np.clip((EDGE_X_MIN + 65.0 - px) / 65.0, 0.0, 1.0),
                np.clip((px - (EDGE_X_MAX - 65.0)) / 65.0, 0.0, 1.0),
                np.clip((EDGE_Y_MIN + 65.0 - py) / 65.0, 0.0, 1.0),
                np.clip((py - (EDGE_Y_MAX - 65.0)) / 65.0, 0.0, 1.0),
                self.prev_vx / SPEED_NORMAL,
                self.prev_vy / SPEED_NORMAL,
                self.prev_focus,
            ], dtype=np.float32),
        ])
        g_flow = np.array([
            np.clip(mvx / 3.0, 0.0, 1.0), np.clip(-mvx / 3.0, 0.0, 1.0),
            np.clip(mvy / 3.0, 0.0, 1.0), np.clip(-mvy / 3.0, 0.0, 1.0),
        ], dtype=np.float32)

        eye = np.concatenate([
            g_dens_c, g_ttc, g_app, f_ttc, f_dens_c,
            f_vxp, f_vxn, f_vyp, f_vyn,
            boss_az, boss_dx, boss_dy, proprio, g_flow, clearance,
        ])
        telemetry = {
            "fovea_ttc": f_ttc.reshape(FV, FV),
            "fovea_dens": f_dens_c.reshape(FV, FV),
            "global_ttc": g_ttc.reshape(GR, GC),
            "sector_clearance": c6,
            "min_dist": min_dist,
        }
        return eye, telemetry

    def step(
        self,
        px: float,
        py: float,
        bx: float,
        by: float,
        bullets: np.ndarray,
        arena_w: float = WIDTH,
        arena_h: float = HEIGHT,
        playstyle: PlayStyle = "showoff",
        auto_deathbomb: bool = False,
    ) -> BrainDecision:
        t0 = time.perf_counter()
        sx = WIDTH / max(1.0, arena_w)
        sy = HEIGHT / max(1.0, arena_h)
        if sx != 1.0 or sy != 1.0:
            px, py, bx, by = px * sx, py * sy, bx * sx, by * sy
            if bullets.shape[0] > 0:
                bullets = bullets.copy()
                bullets[:, 0] *= sx
                bullets[:, 1] *= sy
                bullets[:, 2] *= sx
                bullets[:, 3] *= sy
                bullets[:, 4] *= 0.5 * (sx + sy)

        eye, tel = self.extract_eye(px, py, bx, by, bullets)
        if self.silenced:
            self.h[:] = 0.0
            dn_norm = np.zeros((len(self.spec.dn_indices),), dtype=np.float32)
        else:
            gathered = eye[self.spec.rf_feat_idx]
            vis_val = np.sum(gathered * self.spec.rf_feat_weight, axis=-1)
            drive = np.zeros((self.spec.n_nodes,), dtype=np.float32)
            drive[self.spec.vis_indices] = vis_val * self.vis_gain
            if self._stim_ttl > 0:
                drive += self._stim_vec
                self._stim_ttl -= 1
            drive *= self.spec.node_active_mask

            h = np.zeros_like(self.h) if self.ablation == "stateless" else self.h
            pre_idx = self.spec.edge_pre
            post_idx = self.spec.edge_post
            w_e = self.w_eff_scaled
            n_nodes = self.spec.n_nodes
            for _ in range(3):
                syn_in = np.bincount(post_idx, weights=h[pre_idx] * w_e, minlength=n_nodes).astype(np.float32)
                pre = drive + self.rec_gain * syn_in
                pop_rms = math.sqrt(float(np.mean(pre * pre)) + 1.0)
                h = ((1.0 - self.leak) * h + self.leak * np.tanh(pre / pop_rms)) * self.spec.node_active_mask
            self.h = h
            dn_raw = h[self.spec.dn_indices]
            dn_rms = math.sqrt(float(np.mean(dn_raw * dn_raw)) + 0.05)
            dn_norm = (dn_raw / dn_rms) * self.dn_scale
        self.last_dn_norm = dn_norm

        logits = (np.tanh(dn_norm @ self.actor_w1) @ self.actor_w2).astype(np.float32)

        # Playstyle neuromodulation (strictly modulates top connectome candidate logits without reflex override!)
        c6 = tel["sector_clearance"]
        if playstyle == "showoff" and not self.silenced and not self.untrained:
            # Prefer silky Focus micro-cuts when nearby bullets are close yet safe!
            if 5.5 < tel["min_dist"] < 26.0:
                logits[9:17] += 0.35 * (c6[9:17] > 0.35).astype(np.float32)
        elif playstyle == "clutch_rescue" and not self.silenced and not self.untrained:
            # In emergency clutch rescue, softly boost high-clearance connectome logits
            logits = logits + 0.45 * c6
        elif playstyle == "aggro_elbow" and not self.silenced and not self.untrained:
            # FlyKing Pro v2.0 Proactive Aggressive Attack + 14-tick safety clearance blend!
            # Drives forward under Boss core with Focused needles when safe, while strictly respecting c6 survival!
            dx_err = bx - px
            dx_sign = 1.0 if dx_err > 10.0 else (-1.0 if dx_err < -10.0 else 0.0)
            target_y = min(max(by + 165.0, 240.0), 390.0)
            dy_sign = 1.0 if (target_y - py) > 14.0 else (-1.0 if (target_y - py) < -14.0 else 0.0)
            safe_mask = (c6 > 0.38).astype(np.float32)
            # Strong X-alignment + forward pressure + Focus bonus when aligned under Boss!
            align_bonus = (DIRS[:, 0] * dx_sign * 0.78 + DIRS[:, 1] * dy_sign * 0.34) * safe_mask
            if abs(dx_err) < 34.0:
                align_bonus = align_bonus + (IS_FOCUS * 0.42 * safe_mask)
            # Safety guard: heavily boost highest-clearance direction whenever danger spikes!
            if tel["min_dist"] < 26.0:
                logits = logits + 1.15 * c6
            logits = logits + align_bonus

        # Auto-Deathbomb Guard: triggers X-key Bomb on unavoidable lethal frames (<4.9px & no safe escape)!
        trigger_bomb = bool(
            auto_deathbomb
            and not self.untrained
            and tel["min_dist"] < 4.9
            and float(np.max(c6)) < 0.17
        )

        act = int(np.argmax(logits))
        mx, my = float(DIRS[act, 0]), float(DIRS[act, 1])
        focus = bool(IS_FOCUS[act] > 0.5)
        spd = SPEED_FOCUS if focus else SPEED_NORMAL
        self.prev_vx = mx * spd
        self.prev_vy = my * spd
        self.prev_focus = 1.0 if focus else 0.0

        lplc2_peak = float(np.max(tel["fovea_ttc"]))
        danger = float(np.clip(lplc2_peak * 0.75 + max(0.0, 1.0 - tel["min_dist"] / 26.0) * 0.55, 0.0, 1.0))
        showoff_spark = bool(tel["min_dist"] < 14.0 and lplc2_peak > 0.15)
        infer_ms = (time.perf_counter() - t0) * 1000.0

        # Extract top firing glass-brain slots + hemisphere L/R steering drives + Giant Fiber DNp01 potential!
        h_samp = np.abs(self.h[self._sampled_idx])
        k_top = min(56, h_samp.size)
        if k_top > 0:
            top_slots = np.argpartition(h_samp, -k_top)[-k_top:]
            # Keep slots actually firing above threshold
            active_spikes = [int(s) for s in top_slots if h_samp[s] > 0.22]
        else:
            active_spikes = []
        left_drive = float(np.mean(np.abs(dn_norm[self._dn_left_mask]))) if np.any(self._dn_left_mask) else 0.0
        right_drive = float(np.mean(np.abs(dn_norm[self._dn_right_mask]))) if np.any(self._dn_right_mask) else 0.0
        gf_pot = float(np.max(np.abs(self.h[self._gf_nodes]))) if self._gf_nodes.size else 0.0

        gt = tel["global_ttc"]
        return BrainDecision(
            action_id=act,
            move_x=mx,
            move_y=my,
            focus=focus,
            shoot=True,
            bomb=trigger_bomb,
            lplc2_peak=round(lplc2_peak, 3),
            dn_energy=round(float(np.linalg.norm(dn_norm)), 3),
            min_bullet_dist=round(tel["min_dist"], 2),
            danger_level=round(danger, 3),
            infer_ms=round(infer_ms, 3),
            fovea_ttc=np.round(tel["fovea_ttc"], 2).tolist(),
            fovea_dens=np.round(tel["fovea_dens"], 2).tolist(),
            global_ttc=np.round(gt, 2).tolist(),
            sector_clearance=np.round(c6, 2).tolist(),
            dn_top16=np.round(dn_norm[:16], 2).tolist(),
            showoff_spark=showoff_spark,
            active_spikes=active_spikes,
            left_drive=round(left_drive, 3),
            right_drive=round(right_drive, 3),
            gf_potential=round(gf_pot, 3),
        )

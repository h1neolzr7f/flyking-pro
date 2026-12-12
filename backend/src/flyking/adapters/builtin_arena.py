"""Built-in 60Hz Multi-Genre 8-Stage Danmaku Showcase Arena (Pure NumPy, Zero JAX).

Lets players experience FlyKing Pro immediately upon launch even before opening an
external PC game, test all 3 crowned MaleCNS King brains (`L2`, `L1`, `L0`), switch
playstyles (`showoff` / `zen_lnn` / `clutch_rescue`), test manual-to-AI `F8` Clutch
Rescue takeover, hear TTS trash-talk, and export Highlight GIF/MP4 clips!

Stages mirror the exact 8-stage Boss Rush campaign from `fuli-jax`:
  1. Crimson Mist (TH06 T1)      5. Q.E.D. & Knives (Ultra T5)
  2. Scarlet Cross (TH06 T2)     6. DoDonPachi Rush (CAVE T6)
  3. Lunatic Storm (TH06 T3)     7. Curving Orbs (All-Shmup T6)
  4. Pristine Lunacy (Ultra T4)  8. PHANTASM KING (Final Boss)
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np

from ..core.brain_engine import BOSS_RADIUS, HEIGHT, PLAYER_RADIUS, SPEED_FOCUS, SPEED_NORMAL, WALL_MARGIN, WIDTH
from ..plugins_sdk.base import ControlAction, GameAdapter, PerceptionFrame


@dataclass(frozen=True)
class ArenaStage:
    index: int
    name: str
    subtitle: str
    pattern_mode: int
    mult: float
    boss_hp: float


STAGES: list[ArenaStage] = [
    ArenaStage(1, "Stage 1: 绯红雾幕", "TH06 经典散射", 1, 1.15, 70.0),
    ArenaStage(2, "Stage 2: 红魔交错", "TH06 螺旋+自机狙", 2, 1.35, 90.0),
    ArenaStage(3, "Stage 3: 疯魔风暴", "TH06 疯狂高密", 3, 1.45, 105.0),
    ArenaStage(4, "Stage 4: 纯粹狂气", "Ultra Patch 密环", 4, 1.50, 115.0),
    ArenaStage(5, "Stage 5: Q.E.D. 反弹飞刀", "Ultra 墙反+时停重瞄", 5, 1.55, 125.0),
    ArenaStage(6, "Stage 6: 怒首领蜂针雨", "CAVE 加速针弹", 6, 1.55, 130.0),
    ArenaStage(7, "Stage 7: 弯弧大玉狂潮", "全流派弧线+10.5px大玉", 7, 1.55, 140.0),
    ArenaStage(8, "Stage 8: 幻梦弹幕王", "全魔改终极混战", 8, 1.65, 165.0),
]

GRAZE_RADIUS = 19.0
MAX_B = 340


class BuiltinArenaAdapter(GameAdapter):
    """Fast 60Hz pure-NumPy 8-stage danmaku arena supporting seamless AI & manual play."""

    plugin_id = "builtin_arena"
    display_name = "内置 8 关全弹幕试炼场 (东方 + Ultra + CAVE)"
    genre = "stg_builtin"
    description = "零外部依赖即开即玩：涵盖红魔乡、Ultra 魔改与 CAVE 怒首领蜂 8 大 Boss 关，支持 F8 丝血救场接管测试。"
    supports_real_window = False

    def __init__(self) -> None:
        self.rng = np.random.default_rng(90009)
        self.stage_idx = 0
        self.px = WIDTH * 0.5
        self.py = HEIGHT * 0.78
        self.bx = WIDTH * 0.5
        self.by = 120.0
        self.boss_hp = STAGES[0].boss_hp
        self.lives = 3
        self.invuln = 0
        self.frame = 0
        self.stage_frame = 0
        # Bullet pool: [x, y, vx, vy, r, kind, ax, ay, omega, bounces, grazed]
        self.b_active = np.zeros((MAX_B,), dtype=bool)
        self.b_x = np.zeros((MAX_B,), dtype=np.float32)
        self.b_y = np.zeros((MAX_B,), dtype=np.float32)
        self.b_vx = np.zeros((MAX_B,), dtype=np.float32)
        self.b_vy = np.zeros((MAX_B,), dtype=np.float32)
        self.b_r = np.full((MAX_B,), 3.5, dtype=np.float32)
        self.b_kind = np.zeros((MAX_B,), dtype=np.int32)
        self.b_ax = np.zeros((MAX_B,), dtype=np.float32)
        self.b_ay = np.zeros((MAX_B,), dtype=np.float32)
        self.b_omega = np.zeros((MAX_B,), dtype=np.float32)
        self.b_bounces = np.zeros((MAX_B,), dtype=np.int32)
        self.b_grazed = np.zeros((MAX_B,), dtype=bool)

    def start(self, config: dict[str, Any] | None = None) -> None:
        cfg = config or {}
        start_stage = int(cfg.get("start_stage", 1))
        self.stage_idx = max(0, min(len(STAGES) - 1, start_stage - 1))

    def _clear_bullets(self) -> None:
        self.b_active[:] = False
        self.b_grazed[:] = False

    def reset(self, seed: int = 90009) -> PerceptionFrame:
        self.rng = np.random.default_rng(seed)
        self.stage_idx = 0
        self.px = WIDTH * 0.5
        self.py = HEIGHT * 0.78
        self.bx = WIDTH * 0.5
        self.by = 120.0
        self.boss_hp = STAGES[0].boss_hp
        self.lives = 3
        self.invuln = 0
        self.frame = 0
        self.stage_frame = 0
        self._clear_bullets()
        return self._make_frame(0, 0, False)

    def set_stage(self, stage_number: int) -> None:
        idx = max(0, min(len(STAGES) - 1, stage_number - 1))
        self.stage_idx = idx
        self.boss_hp = STAGES[idx].boss_hp
        self.stage_frame = 0
        self._clear_bullets()

    def _spawn(
        self,
        xs: np.ndarray,
        ys: np.ndarray,
        vxs: np.ndarray,
        vys: np.ndarray,
        r: float = 3.5,
        kind: int = 0,
        ax: float = 0.0,
        ay: float = 0.0,
        omega: float = 0.0,
        bounces: int = 0,
    ) -> None:
        free = np.flatnonzero(~self.b_active)
        n = min(len(xs), len(free))
        if n == 0:
            return
        idx = free[:n]
        self.b_active[idx] = True
        self.b_x[idx] = xs[:n]
        self.b_y[idx] = ys[:n]
        self.b_vx[idx] = vxs[:n]
        self.b_vy[idx] = vys[:n]
        self.b_r[idx] = r
        self.b_kind[idx] = kind
        self.b_ax[idx] = ax
        self.b_ay[idx] = ay
        self.b_omega[idx] = omega
        self.b_bounces[idx] = bounces
        self.b_grazed[idx] = False

    def _emit_patterns(self, stg: ArenaStage) -> None:
        f = self.stage_frame
        m = stg.mult
        bx, by = self.bx, self.by
        # 1. Spiral / Pristine ring
        ring_period = max(14, int(30 / m))
        if f % ring_period == 0:
            n = 14 if stg.pattern_mode <= 3 else (22 if stg.pattern_mode <= 5 else 18)
            base_a = f * 0.065 + float(self.rng.uniform(-0.15, 0.15))
            ang = base_a + np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)
            spd = (2.1 + 0.25 * (stg.pattern_mode % 3)) * min(1.35, 0.85 + 0.2 * m)
            omega = 0.011 * (1.0 if (f // ring_period) % 2 == 0 else -1.0) if stg.pattern_mode >= 7 else 0.0
            r = 6.5 if stg.pattern_mode == 7 and (f // ring_period) % 3 == 0 else 3.8
            kind = 5 if omega != 0.0 else (2 if stg.pattern_mode >= 4 else 0)
            self._spawn(
                np.full(n, bx), np.full(n, by),
                np.cos(ang) * spd, np.sin(ang) * spd,
                r=r, kind=kind, omega=omega,
            )

        # 2. Aimed fan (Touhou self-snipe)
        if f % max(26, int(44 / m)) == 10:
            aim = math.atan2(self.py - by, self.px - bx)
            spread = np.linspace(-0.34, 0.34, 5 if stg.pattern_mode <= 2 else 7)
            ang = aim + spread
            spd = 3.1 + 0.18 * stg.pattern_mode
            self._spawn(
                np.full(len(ang), bx), np.full(len(ang), by),
                np.cos(ang) * spd, np.sin(ang) * spd,
                r=3.6, kind=1,
            )

        # 3. Ultra Q.E.D. bouncing knives (Stages 5 & 8)
        if stg.pattern_mode in (5, 8) and f % 58 == 22:
            n = 10
            ang = np.linspace(0.15, math.pi - 0.15, n) + float(self.rng.uniform(-0.1, 0.1))
            spd = 3.2
            self._spawn(
                np.full(n, bx), np.full(n, by),
                np.cos(ang) * spd, np.sin(ang) * spd,
                r=4.2, kind=3, bounces=1,
            )

        # 4. CAVE DoDonPachi accelerating needles (Stages 6 & 8)
        if stg.pattern_mode in (6, 8) and f % 20 == 5:
            n = 7
            aim = math.atan2(self.py - by, self.px - bx) + math.sin(f * 0.08) * 0.45
            ang = aim + np.linspace(-0.55, 0.55, n)
            spd0 = 1.6
            self._spawn(
                np.full(n, bx), np.full(n, by),
                np.cos(ang) * spd0, np.sin(ang) * spd0,
                r=3.0, kind=4,
                ax=0.0, ay=0.055,
            )

        # 5. Giant 10.5px orbs (Stages 7 & 8)
        if stg.pattern_mode in (7, 8) and f % 68 == 35:
            n = 6
            ang = np.linspace(0.3, math.pi - 0.3, n) + float(self.rng.uniform(-0.15, 0.15))
            spd = 1.85
            self._spawn(
                np.full(n, bx), np.full(n, by),
                np.cos(ang) * spd, np.sin(ang) * spd,
                r=9.5, kind=6,
            )

    def _make_frame(self, hits_delta: int, graze_delta: int, boss_defeated: bool) -> PerceptionFrame:
        stg = STAGES[self.stage_idx]
        act = self.b_active
        if np.any(act):
            bullets = np.stack([self.b_x[act], self.b_y[act], self.b_vx[act], self.b_vy[act], self.b_r[act]], axis=-1)
            kinds = self.b_kind[act].tolist()
        else:
            bullets = np.zeros((0, 5), dtype=np.float32)
            kinds = []
        return PerceptionFrame(
            px=float(self.px),
            py=float(self.py),
            bx=float(self.bx),
            by=float(self.by),
            bullets=bullets.astype(np.float32),
            arena_w=WIDTH,
            arena_h=HEIGHT,
            hits_delta=hits_delta,
            graze_delta=graze_delta,
            boss_hp_ratio=max(0.0, float(self.boss_hp / stg.boss_hp)),
            boss_defeated=boss_defeated,
            stage_name=f"{stg.name} · {stg.subtitle}",
            stage_index=stg.index,
            total_stages=len(STAGES),
            lives=self.lives,
            extra={"bullet_kinds": kinds, "invuln": self.invuln},
        )

    def step(self, action: ControlAction, manual_override: bool = False) -> PerceptionFrame:
        self.frame += 1
        self.stage_frame += 1
        stg = STAGES[self.stage_idx]

        # Move player
        spd = SPEED_FOCUS if action.focus else SPEED_NORMAL
        mx, my = action.move_x, action.move_y
        norm = math.hypot(mx, my)
        if norm > 1.0:
            mx, my = mx / norm, my / norm
        self.px = float(np.clip(self.px + mx * spd, WALL_MARGIN, WIDTH - WALL_MARGIN))
        self.py = float(np.clip(self.py + my * spd, WALL_MARGIN, HEIGHT - WALL_MARGIN))

        # Smooth Boss figure-8 patrol
        t = self.frame / 60.0
        self.bx = float(WIDTH * 0.5 + math.sin(t * 0.85) * 125.0)
        self.by = float(116.0 + math.sin(t * 1.7) * 26.0)

        # Spawn bullets
        self._emit_patterns(stg)

        # Update bullets (with acceleration, curving omega, and Q.E.D. wall bounce!)
        act = self.b_active
        if np.any(act):
            idx = np.flatnonzero(act)
            vx = self.b_vx[idx] + self.b_ax[idx]
            vy = self.b_vy[idx] + self.b_ay[idx]
            om = self.b_omega[idx]
            nz_om = om != 0.0
            if np.any(nz_om):
                c = np.cos(om[nz_om])
                s = np.sin(om[nz_om])
                nvx = vx[nz_om] * c - vy[nz_om] * s
                nvy = vx[nz_om] * s + vy[nz_om] * c
                vx[nz_om], vy[nz_om] = nvx, nvy
            x = self.b_x[idx] + vx
            y = self.b_y[idx] + vy

            # Wall bounce for Q.E.D. bullets
            can_b = self.b_bounces[idx] > 0
            hit_lr = can_b & ((x < 8.0) | (x > WIDTH - 8.0))
            if np.any(hit_lr):
                vx[hit_lr] = -vx[hit_lr]
                x[hit_lr] = np.clip(x[hit_lr], 8.0, WIDTH - 8.0)
                self.b_bounces[idx[hit_lr]] -= 1
            hit_top = can_b & (y < 8.0)
            if np.any(hit_top):
                vy[hit_top] = -vy[hit_top]
                y[hit_top] = 8.0
                self.b_bounces[idx[hit_top]] -= 1

            self.b_x[idx], self.b_y[idx], self.b_vx[idx], self.b_vy[idx] = x, y, vx, vy
            oob = (x < -24.0) | (x > WIDTH + 24.0) | (y < -24.0) | (y > HEIGHT + 24.0)
            if np.any(oob):
                self.b_active[idx[oob]] = False

        # Auto-Deathbomb Shockwave (clears bullets in 185px radius & grants 60f invuln!)
        if action.bomb and self.invuln == 0 and np.any(self.b_active):
            idx = np.flatnonzero(self.b_active)
            d_bomb = np.hypot(self.b_x[idx] - self.px, self.b_y[idx] - self.py)
            self.b_active[idx[d_bomb < 195.0]] = False
            self.invuln = 60

        # Collision + Graze check
        hits_delta = 0
        graze_delta = 0
        if self.invuln > 0:
            self.invuln -= 1

        act = self.b_active
        if np.any(act):
            idx = np.flatnonzero(act)
            dx = self.b_x[idx] - self.px
            dy = self.b_y[idx] - self.py
            dist = np.sqrt(dx * dx + dy * dy + 1e-6)
            hit_r = PLAYER_RADIUS + self.b_r[idx]
            hit_mask = dist < hit_r
            if np.any(hit_mask) and self.invuln == 0:
                hits_delta = 1
                self.invuln = 90
                self.lives = max(0, self.lives - 1)
                self.b_active[idx[hit_mask]] = False
                if self.lives == 0:
                    # Endless arcade demo refill after recording hit
                    self.lives = 3
            elif self.invuln == 0:
                gr_mask = (dist < hit_r + GRAZE_RADIUS) & (~self.b_grazed[idx])
                if np.any(gr_mask):
                    graze_delta = int(np.sum(gr_mask))
                    self.b_grazed[idx[gr_mask]] = True

        # Player shots damage Boss when aligned horizontally
        boss_defeated = False
        if action.shoot and abs(self.px - self.bx) < (BOSS_RADIUS + 18.0) and self.py > self.by:
            dps = 0.24 if action.focus else 0.16
            self.boss_hp -= dps
            if self.boss_hp <= 0.0:
                boss_defeated = True
                self.stage_idx = (self.stage_idx + 1) % len(STAGES)
                self.boss_hp = STAGES[self.stage_idx].boss_hp
                self.stage_frame = 0
                self._clear_bullets()

        return self._make_frame(hits_delta, graze_delta, boss_defeated)

    def stop(self) -> None:
        self._clear_bullets()

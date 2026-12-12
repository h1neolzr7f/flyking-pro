"""FlyKing Pro Open Plugin SDK Contracts.

Allows community creators and players to drop new cartridges into `plugins/`:
  - `plugins/games/*.py`   -> Custom `GameAdapter` for any PC/Web/Emulator game
  - `plugins/brains/*.json` -> Custom connectome/neural brain cartridges
  - `plugins/voices/*.json` -> Custom personality / trash-talk / TTS voice packs
  - `plugins/widgets/*.json` -> Custom HUD overlay widget manifests
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

import numpy as np


@dataclass
class PerceptionFrame:
    """Canonical game-agnostic perception packet fed into the Drosophila connectome."""

    px: float
    py: float
    bx: float
    by: float
    bullets: np.ndarray  # (M, 5) float32: [x, y, vx, vy, r]
    arena_w: float = 460.0
    arena_h: float = 580.0
    hits_delta: int = 0
    graze_delta: int = 0
    boss_hp_ratio: float = 1.0
    boss_defeated: bool = False
    stage_name: str = "Live Game"
    stage_index: int = 1
    total_stages: int = 8
    lives: int = 3
    frame_rgb: np.ndarray | None = None  # Optional RGB frame for highlight recorder
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass
class ControlAction:
    move_x: float
    move_y: float
    focus: bool
    shoot: bool = True
    bomb: bool = False


class GameAdapter(ABC):
    """Base contract for any FlyKing Pro game plugin (built-in or community)."""

    plugin_id: str = "base"
    display_name: str = "Base Game Adapter"
    genre: str = "stg"
    description: str = ""
    supports_real_window: bool = False

    @abstractmethod
    def start(self, config: dict[str, Any] | None = None) -> None:
        """Initialize or attach to the target game."""

    @abstractmethod
    def reset(self, seed: int = 90009) -> PerceptionFrame:
        """Reset episode / re-sync game state."""

    @abstractmethod
    def step(self, action: ControlAction, manual_override: bool = False) -> PerceptionFrame:
        """Apply control action (unless manual_override=True) and return next PerceptionFrame."""

    @abstractmethod
    def stop(self) -> None:
        """Cleanly detach and release all virtual keys / capture handles."""

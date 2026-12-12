"""Community Plugin SDK Template: Top-Down Roguelike / Vampire Survivors Adapter.

Demonstrates how any community developer can add a brand-new game genre to FlyKing Pro
by dropping ONE Python file into `plugins/games/` implementing `GameAdapter`.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from flyking.adapters.desktop_vision import DesktopVisionAdapter


class VampireSurvivorsTemplateAdapter(DesktopVisionAdapter):
    """Example community cartridge for top-down bullet-heaven roguelikes (WASD scheme)."""

    plugin_id = "roguelike_wasd_template"
    display_name = "肉鸽幸存者通用插件 (WASD 模板 · SDK 示范)"
    genre = "roguelike_topdown"
    description = "社区插件 SDK 示范卡带：适配吸血鬼幸存者/以撒/挺进地牢等 WASD 俯视角躲避游戏，自动切换 WASD 键位。"
    supports_real_window = True

    def start(self, config: dict[str, Any] | None = None) -> None:
        cfg = dict(config or {})
        cfg.setdefault("key_scheme", "wasd")
        cfg.setdefault("bullet_luma_thresh", 195.0)
        super().start(cfg)

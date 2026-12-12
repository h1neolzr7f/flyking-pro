"""Hot-reloadable Plugin Registry for FlyKing Pro (`games`, `brains`, `voices`, `widgets`)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any

from ..core.brain_engine import BUILTIN_BRAINS
from ..core.paths import get_plugins_dir
from .base import GameAdapter

PLUGINS_DIR = get_plugins_dir()


class PluginRegistry:
    """Discovers and manages built-in + user-dropped FlyKing Pro plugin cartridges."""

    def __init__(self, plugins_dir: Path | None = None):
        self.plugins_dir = plugins_dir or PLUGINS_DIR
        self.games: dict[str, dict[str, Any]] = {}
        self.brains: dict[str, dict[str, Any]] = {}
        self.voices: dict[str, dict[str, Any]] = {}
        self.widgets: dict[str, dict[str, Any]] = {}
        self.reload()

    def reload(self) -> dict[str, Any]:
        self.brains = dict(BUILTIN_BRAINS)
        self.voices = {}
        self.widgets = {}
        self.games = {}

        # Load JSON cartridges from plugins/{brains,voices,widgets}
        for category, target in [
            ("brains", self.brains),
            ("voices", self.voices),
            ("widgets", self.widgets),
        ]:
            folder = self.plugins_dir / category
            if folder.exists():
                for p in sorted(folder.glob("*.json")):
                    try:
                        data = json.loads(p.read_text(encoding="utf-8"))
                        pid = str(data.get("id") or p.stem)
                        data["id"] = pid
                        data["_source"] = str(p)
                        target[pid] = data
                    except Exception as exc:
                        target[p.stem] = {"id": p.stem, "error": str(exc), "_source": str(p)}

        # Discover Python GameAdapter plugins in plugins/games/*.py
        gdir = self.plugins_dir / "games"
        if gdir.exists():
            for p in sorted(gdir.glob("*.py")):
                if p.name.startswith("_"):
                    continue
                try:
                    spec = importlib.util.spec_from_file_location(f"flyking_plugin_{p.stem}", p)
                    if spec and spec.loader:
                        mod = importlib.util.module_from_spec(spec)
                        spec.loader.exec_module(mod)
                        for obj in vars(mod).values():
                            if isinstance(obj, type) and issubclass(obj, GameAdapter) and obj is not GameAdapter:
                                self.games[obj.plugin_id] = {
                                    "id": obj.plugin_id,
                                    "name": obj.display_name,
                                    "genre": obj.genre,
                                    "description": obj.description,
                                    "supports_real_window": obj.supports_real_window,
                                    "cls": obj,
                                    "_source": str(p),
                                }
                except Exception as exc:
                    self.games[p.stem] = {"id": p.stem, "name": p.stem, "error": str(exc), "_source": str(p)}

        return self.catalog()

    def catalog(self) -> dict[str, Any]:
        return {
            "brains": list(self.brains.values()),
            "voices": list(self.voices.values()),
            "widgets": list(self.widgets.values()),
            "games": [
                {k: v for k, v in g.items() if k != "cls"}
                for g in self.games.values()
            ],
        }

"""Unified Read-Only Resource vs. Writable User-Data Path Resolver.

Ensures packaged Windows NSIS (`C:\\Program Files\\...`) and Linux AppImage (read-only FUSE)
installs NEVER crash with PermissionError when writing TTS cache, highlight MP4/GIFs, or user configs!
"""

from __future__ import annotations

import os
import platform
from pathlib import Path


def get_resource_root() -> Path:
    """Read-only bundle root containing `assets/connectome`, `assets/brains`, `assets/art`, `plugins`."""
    env = os.environ.get("FLYKINGS_RESOURCE_DIR")
    if env:
        return Path(env).resolve()
    # Dev layout: <repo>/backend/src/flyking/core/paths.py -> parents[4] = <repo>
    return Path(__file__).resolve().parents[4]


def get_writable_data_root() -> Path:
    """Writable directory for TTS cache, exported highlights, and user preferences."""
    env = os.environ.get("FLYKINGS_DATA_DIR")
    if env:
        p = Path(env).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p

    # In dev mode, use repo/assets if writable; otherwise fall back to OS userData dir
    repo_assets = get_resource_root() / "assets"
    try:
        repo_assets.mkdir(parents=True, exist_ok=True)
        probe = repo_assets / ".write_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return repo_assets
    except OSError:
        pass

    sys_name = platform.system()
    if sys_name == "Windows":
        base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local")) / "FlyKingPro"
    elif sys_name == "Darwin":
        base = Path.home() / "Library" / "Application Support" / "FlyKingPro"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "flyking-pro"
    base.mkdir(parents=True, exist_ok=True)
    return base


def get_connectome_dir() -> Path:
    return get_resource_root() / "assets" / "connectome"


def get_brains_dir() -> Path:
    return get_resource_root() / "assets" / "brains"


def get_art_dir() -> Path:
    return get_resource_root() / "assets" / "art"


def get_plugins_dir() -> Path:
    return get_resource_root() / "plugins"


def get_dist_dir() -> Path:
    # Packaged Electron passes FLYKINGS_DIST_DIR if needed; dev uses <repo>/desktop/dist
    env = os.environ.get("FLYKINGS_DIST_DIR")
    if env:
        return Path(env).resolve()
    return get_resource_root() / "desktop" / "dist"


def get_highlights_dir() -> Path:
    p = get_writable_data_root() / "highlights"
    p.mkdir(parents=True, exist_ok=True)
    return p


def get_tts_cache_dir() -> Path:
    p = get_writable_data_root() / "tts_cache"
    p.mkdir(parents=True, exist_ok=True)
    return p

"""FlyKing Pro v2.0 One-Click Game Cartridge Manager (`plugins/games/*.json`).

Allows beginners to turn ANY running PC/browser game into a reusable, shareable
"Game Cartridge" (ROI crop, locked player RGB, vision mode, keymap, playstyle, brain)
in one click—and drop community `.json` cartridges straight into `plugins/games/`.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import asdict
from pathlib import Path
from typing import Any

from ..core.paths import get_plugins_dir
from .window_detector import GAME_PROFILES


def _safe_id(raw: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_\-]+", "_", raw.strip().lower()).strip("_")
    return slug[:48] or f"custom_game_{int(time.time())}"


def _cartridges_dir() -> Path:
    d = get_plugins_dir() / "games"
    d.mkdir(parents=True, exist_ok=True)
    return d


def builtin_cartridges() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for p in GAME_PROFILES:
        d = asdict(p)
        d["id"] = p.profile_id
        d["builtin"] = True
        d["playstyle"] = "aggro_elbow" if p.vision_mode == "touhou_danmaku" else "showoff"
        d["custom_keymap"] = {}
        d["locked_player_rgb"] = None
        out.append(d)
    return out


def list_all_cartridges() -> list[dict[str, Any]]:
    items = builtin_cartridges()
    seen = {x["id"] for x in items}
    for f in sorted(_cartridges_dir().glob("*.json")):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
            cid = str(data.get("id") or data.get("profile_id") or f.stem)
            data["id"] = cid
            data["profile_id"] = cid
            data["builtin"] = False
            data["_file"] = f.name
            if cid in seen:
                items = [x for x in items if x["id"] != cid]
            items.insert(0, data)
            seen.add(cid)
        except Exception:
            continue
    return items


def get_cartridge(cartridge_id: str) -> dict[str, Any] | None:
    for item in list_all_cartridges():
        if item.get("id") == cartridge_id or item.get("profile_id") == cartridge_id:
            return item
    return None


def save_cartridge(payload: dict[str, Any]) -> dict[str, Any]:
    title = str(payload.get("title") or "我的弹幕游戏").strip()[:80]
    cid = _safe_id(str(payload.get("id") or payload.get("profile_id") or title))
    crop = payload.get("crop_frac") or [0.04, 0.04, 0.96, 0.96]
    if not isinstance(crop, (list, tuple)) or len(crop) != 4:
        crop = [0.04, 0.04, 0.96, 0.96]
    crop_clean = [round(max(0.0, min(1.0, float(v))), 4) for v in crop]
    if crop_clean[2] <= crop_clean[0] + 0.08:
        crop_clean[0], crop_clean[2] = 0.04, 0.96
    if crop_clean[3] <= crop_clean[1] + 0.08:
        crop_clean[1], crop_clean[3] = 0.04, 0.96

    keywords = payload.get("match_keywords") or []
    if isinstance(keywords, str):
        keywords = [k.strip().lower() for k in re.split(r"[,，;；\s]+", keywords) if k.strip()]
    else:
        keywords = [str(k).strip().lower() for k in keywords if str(k).strip()]
    if not keywords:
        keywords = [title.lower()]

    rgb = payload.get("locked_player_rgb")
    rgb_clean = [int(rgb[0]), int(rgb[1]), int(rgb[2])] if isinstance(rgb, (list, tuple)) and len(rgb) == 3 else None

    record: dict[str, Any] = {
        "id": cid,
        "profile_id": cid,
        "title": title,
        "genre": str(payload.get("genre") or "自定义游戏卡带")[:40],
        "vision_mode": str(payload.get("vision_mode") or "touhou_danmaku"),
        "key_scheme": str(payload.get("key_scheme") or "touhou"),
        "custom_keymap": dict(payload.get("custom_keymap") or {}),
        "auto_shoot": bool(payload.get("auto_shoot", True)),
        "auto_focus": bool(payload.get("auto_focus", True)),
        "recommended_brain": str(payload.get("recommended_brain") or "L2_slim2k_noMB"),
        "playstyle": str(payload.get("playstyle") or "aggro_elbow"),
        "crop_frac": crop_clean,
        "match_keywords": keywords[:12],
        "locked_player_rgb": rgb_clean,
        "tagline": str(payload.get("tagline") or "玩家自制纯视觉游戏卡带，导入即玩！")[:120],
        "created_at": int(time.time()),
        "builtin": False,
    }
    path = _cartridges_dir() / f"{cid}.json"
    path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    record["_file"] = path.name
    return record


def delete_cartridge(cartridge_id: str) -> bool:
    cid = _safe_id(cartridge_id)
    path = _cartridges_dir() / f"{cid}.json"
    if path.exists():
        path.unlink()
        return True
    return False

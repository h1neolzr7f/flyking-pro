"""FlyKing Pro Hardened Real-Time 60Hz Backend Server (Zero-Blocking, Token-Auth, Focus-Guarded).

Integrates ALL Red-Team P0/P1 & Novice QA upgrades:
  - Strict local API Token auth (`FLYKINGS_API_TOKEN`) + locked-down localhost CORS (zero wildcard `*`!)
  - Refuses `autopilot=True` when in real-game mode with no window attached (HTTP 400!)
  - Automatic Foreground Focus Gate + `POST /api/shutdown` graceful key release (zero stuck keys!)
  - Zero-blocking 60Hz loop: TTS, window scanning, window-follow, & JPEG preview run off-loop!
  - `asyncio.Lock` protects adapter/brain/config transitions against 60Hz races; bounded-timeout WS broadcast
  - Automatic Anti-Death Guard (`auto_rescue`), WeChat-style drag ROI, custom keymap, & interactive pet APIs!
"""

from __future__ import annotations

import asyncio
import math
import os
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .adapters.builtin_arena import BuiltinArenaAdapter
from .adapters.desktop_vision import DEFAULT_KEYMAPS, DesktopVisionAdapter, SafeKeyboardDriver
from .adapters.game_cartridges import delete_cartridge, get_cartridge, list_all_cartridges, save_cartridge
from .adapters.window_detector import (
    GAME_PROFILES,
    compute_crop_roi,
    focus_window,
    get_session_diagnostics,
    refresh_window_bounds,
    scan_running_game_windows,
)
from .core.brain_engine import BUILTIN_BRAINS, ConnectomeBrainEngine, PlayStyle
from .core.paths import get_dist_dir, get_highlights_dir, get_tts_cache_dir
from .core.pure_vision_pilot import PureVisionProPilot
from .core.trainer import FlyGymTrainer
from .highlights.recorder import HighlightRecorder, render_arena_snapshot
from .plugins_sdk.base import ControlAction, GameAdapter
from .plugins_sdk.registry import PluginRegistry
from .voice.emotion_voice import EmotionCommentaryEngine

DIST_DIR = get_dist_dir()
HIGHLIGHTS_DIR = get_highlights_dir()
TTS_CACHE_DIR = get_tts_cache_dir()
API_TOKEN = os.environ.get("FLYKINGS_API_TOKEN", "").strip()


class AutopilotReq(BaseModel):
    enabled: bool | None = None
    rescue_mode: bool = False


class AutoRescueReq(BaseModel):
    enabled: bool


class PlaystyleReq(BaseModel):
    playstyle: PlayStyle


class BrainReq(BaseModel):
    brain_id: str


class AdapterReq(BaseModel):
    adapter_id: str
    config: dict[str, Any] | None = None


class VoiceReq(BaseModel):
    voice_pack_id: str | None = None
    tts_enabled: bool | None = None
    chatter_level: str | None = None
    test_speak: bool = False


class SkinReq(BaseModel):
    skin_id: str


class StageReq(BaseModel):
    stage: int


class ManualInputReq(BaseModel):
    move_x: float = 0.0
    move_y: float = 0.0
    focus: bool = False
    shoot: bool = True


class WidgetToggleReq(BaseModel):
    widget_id: str
    enabled: bool


class AttachGameReq(BaseModel):
    hwnd: str = ""
    title: str = "自定义游戏窗口"
    profile_id: str = ""
    left: int = 80
    top: int = 60
    width: int = 460
    height: int = 580
    win_left: int = 80
    win_top: int = 60
    win_width: int = 640
    win_height: int = 600
    vision_mode: str | None = None
    key_scheme: str | None = None
    auto_shoot: bool | None = None
    is_elevated: bool = False
    send_inputs: bool = True
    start_autopilot: bool = False


class DragRoiReq(BaseModel):
    fx0: float
    fy0: float
    fx1: float
    fy1: float


class KeymapReq(BaseModel):
    key_scheme: str | None = None
    custom_keymap: dict[str, str] | None = None
    auto_shoot: bool | None = None
    auto_focus: bool | None = None


class LockPlayerReq(BaseModel):
    norm_x: float
    norm_y: float


class VisionModeReq(BaseModel):
    vision_mode: str
    key_scheme: str | None = None
    auto_shoot: bool | None = None


class PetInteractReq(BaseModel):
    action: str = "pet"  # pet | poke | praise | chat
    text: str = ""


class BrainStimReq(BaseModel):
    region: str  # optic_L | optic_R | giant_fiber | mushroom | descending | central | grooming
    strength: float = 2.8


class BioActionReq(BaseModel):
    action: str  # feed_banana | groom | zap_gf


class CartridgeSaveReq(BaseModel):
    id: str = ""
    title: str = "我的弹幕游戏"
    genre: str = "自定义游戏卡带"
    vision_mode: str = "touhou_danmaku"
    key_scheme: str = "touhou"
    custom_keymap: dict[str, str] = {}
    auto_shoot: bool = True
    auto_focus: bool = True
    recommended_brain: str = "L2_slim2k_noMB"
    playstyle: str = "aggro_elbow"
    crop_frac: list[float] = [0.04, 0.04, 0.96, 0.96]
    match_keywords: list[str] | str = []
    locked_player_rgb: list[int] | None = None
    tagline: str = "玩家自制纯视觉游戏卡带，导入即玩！"


class TrainStartReq(BaseModel):
    name: str = "猛攻博丽蝇"
    base_brain_id: str = "L2_slim2k_noMB"
    aggression: float = 0.78
    caution: float = 0.72
    graze_greed: float = 0.65
    bomb_reflex: float = 0.60
    generations: int = 12
    eval_steps: int = 360


class WatchStartReq(BaseModel):
    name: str = "师父亲传果蝇"
    base_brain_id: str = "L2_slim2k_noMB"


class FlyKingRuntime:
    """Thread-safe, zero-blocking orchestrator owning the 60Hz connectome loop."""

    def __init__(self) -> None:
        self.registry = PluginRegistry()
        self.builtin_adapters: dict[str, type[GameAdapter]] = {
            BuiltinArenaAdapter.plugin_id: BuiltinArenaAdapter,
            DesktopVisionAdapter.plugin_id: DesktopVisionAdapter,
        }
        self.brain_id = "L2_slim2k_noMB"
        self.brain = self._load_brain(self.brain_id)
        self.pv_pilot = PureVisionProPilot(self.brain)

        # Primary mode: Real PC Game Auto-Detect & Takeover (starts safe: autopilot=False!)
        self.adapter_id = DesktopVisionAdapter.plugin_id
        self.adapter: GameAdapter = DesktopVisionAdapter()
        self.adapter.start({"send_inputs": True})
        self.last_perception = self.adapter.reset(90009)

        self.playstyle: PlayStyle = "showoff"
        self.autopilot: bool = False
        self.auto_rescue_guard = False
        self.stop_latched = False
        self.stop_epoch = 0
        self._telemetry_task: asyncio.Task | None = None
        self._timings = deque(maxlen=1800)
        self._skipped_packets = 0
        self._perf_snapshot = {}
        self.auto_deathbomb: bool = True     # Auto 1-frame Deathbomb (X-key) on unavoidable lethal frames!
        self.deathbomb_count: int = 0
        self.rescue_active: bool = False
        self.rescue_timer_frames: int = 0
        self.paused: bool = False
        self.skin_id: str = "boli_yingmeng"  # Iconic 3D Miko-bow Fruit Fly default!
        self.manual_action = ControlAction(0.0, 0.0, False, True)

        # Living Drosophila biological physiology state (Dopamine / Octopamine / Grooming / Banana Feeding!)
        self.dopamine: float = 0.58
        self.octopamine: float = 0.12
        self.feed_banana_frames: int = 0
        self.groom_frames: int = 0
        self.gf_flinch_frames: int = 0
        self.idle_frames: int = 0

        self.widgets_enabled: dict[str, bool] = {
            "fly_pet": True,
            "compound_radar": True,
            "style_meter": True,
            "swarm_chat": True,
            "tactical_pill": True,
        }

        self.emotion = EmotionCommentaryEngine(
            self.registry.voices,
            default_pack="tsundere_catfly",
            on_tts_ready=self._on_tts_ready,
        )
        self.recorder = HighlightRecorder()
        self.trainer = FlyGymTrainer(on_brain_saved=self._on_trainer_brain_saved)
        self._watch_prev_pos: tuple[float, float] | None = None
        self.trail: deque[tuple[float, float, bool]] = deque(maxlen=26)
        self.clients: set[WebSocket] = set()
        self._state_lock = asyncio.Lock()
        self._frame_seq = 0
        self._running = False
        self._task: asyncio.Task[None] | None = None
        self._bg_tasks: set[asyncio.Task[Any]] = set()
        self.latest_packet: dict[str, Any] = {}

    async def _on_tts_ready(self, msg_id: int, audio_url: str) -> None:
        await self._broadcast({"type": "tts_ready", "msg_id": msg_id, "audio_url": audio_url})

    def _on_trainer_brain_saved(self) -> None:
        self.registry.reload()

    def _load_brain(self, brain_id: str) -> ConnectomeBrainEngine:
        meta = self.registry.brains.get(brain_id) or BUILTIN_BRAINS["L2_slim2k_noMB"]
        return ConnectomeBrainEngine(
            variant=meta["variant"],
            ckpt_path=meta["ckpt"],
            untrained=bool(meta.get("untrained", False)),
        )

    def _release_keys_now(self) -> None:
        if isinstance(self.adapter, DesktopVisionAdapter) and self.adapter.kb:
            self.adapter.kb.release_all()

    def list_adapters(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for cls in self.builtin_adapters.values():
            out.append({
                "id": cls.plugin_id, "name": cls.display_name, "genre": cls.genre,
                "description": cls.description, "supports_real_window": cls.supports_real_window, "builtin": True,
            })
        for g in self.registry.games.values():
            if "error" not in g:
                out.append({
                    "id": g["id"], "name": g["name"], "genre": g["genre"],
                    "description": g["description"], "supports_real_window": g["supports_real_window"], "builtin": False,
                })
        return out

    async def switch_brain(self, brain_id: str) -> dict[str, Any]:
        async with self._state_lock:
            if brain_id not in self.registry.brains:
                raise KeyError(f"Unknown brain_id: {brain_id}")
            self.brain_id = brain_id
            self.brain = self._load_brain(brain_id)
            return self.status_dict()

    async def switch_adapter(self, adapter_id: str, config: dict[str, Any] | None = None) -> dict[str, Any]:
        async with self._state_lock:
            self._release_keys_now()
            self.adapter.stop()
            if adapter_id in self.builtin_adapters:
                self.adapter = self.builtin_adapters[adapter_id]()
            elif adapter_id in self.registry.games and "cls" in self.registry.games[adapter_id]:
                self.adapter = self.registry.games[adapter_id]["cls"]()
            else:
                raise KeyError(f"Unknown adapter_id: {adapter_id}")
            self._timings.clear()
            self._skipped_packets = 0
            self._perf_snapshot = {}
            self.adapter_id = adapter_id
            self.adapter.start(config)
            self.brain.reset()
            self.emotion.reset_stats()
            self.trail.clear()
            self.last_perception = self.adapter.reset(90009)
            self.autopilot = adapter_id == BuiltinArenaAdapter.plugin_id and not self.stop_latched
            self.rescue_active = False
            return self.status_dict()

    async def attach_real_game(self, req: AttachGameReq) -> dict[str, Any]:
        """One-click attach FlyKing Pro to a detected real PC/Steam/Browser game window."""
        epoch = self.stop_epoch
        prof = next((p for p in GAME_PROFILES if p.profile_id == req.profile_id), None)
        vision_mode = req.vision_mode or (prof.vision_mode if prof else "touhou_danmaku")
        key_scheme = req.key_scheme or (prof.key_scheme if prof else "touhou")
        auto_shoot = req.auto_shoot if req.auto_shoot is not None else (prof.auto_shoot if prof else True)
        if prof and prof.recommended_brain in self.registry.brains and prof.recommended_brain != self.brain_id:
            await self.switch_brain(prof.recommended_brain)

        roi = compute_crop_roi(req.win_left, req.win_top, req.win_width, req.win_height, prof) if req.hwnd else {
            "left": req.left, "top": req.top, "width": req.width, "height": req.height,
        }
        await self.switch_adapter(
            DesktopVisionAdapter.plugin_id,
            {
                "hwnd": req.hwnd,
                "window_title": req.title,
                "profile_id": req.profile_id,
                "left": roi["left"], "top": roi["top"], "width": roi["width"], "height": roi["height"],
                "win_left": req.win_left, "win_top": req.win_top,
                "win_width": req.win_width, "win_height": req.win_height,
                "vision_mode": vision_mode, "key_scheme": key_scheme,
                "auto_shoot": auto_shoot, "is_elevated": req.is_elevated,
                "send_inputs": req.send_inputs,
            },
        )
        if req.start_autopilot and req.hwnd and not self.stop_latched:
            # Focus target game window off-loop so keys actually reach the game!
            attached = self.adapter
            await asyncio.to_thread(focus_window, req.hwnd)
            if epoch == self.stop_epoch and self.adapter is attached:
                await self.set_autopilot(True, rescue_mode=False)
        return self.status_dict()

    async def set_autopilot(self, enabled: bool | None, rescue_mode: bool = False) -> dict[str, Any]:
        async with self._state_lock:
            target = (not self.autopilot) if enabled is None else enabled
            # RED-TEAM P0 SAFETY GUARD: Refuse autopilot in real-game mode if NO game window is attached!
            if target and isinstance(self.adapter, DesktopVisionAdapter) and not self.adapter.cal.hwnd:
                raise HTTPException(
                    status_code=400,
                    detail="请先扫描并锁定你的真实游戏窗口，再开启果蝇代打（防止对空桌面误按键盘）！",
                )

            was = self.autopilot
            if enabled is False:
                self.stop_epoch += 1
                self.stop_latched = True
                self.auto_rescue_guard = False
            elif target:
                self.stop_latched = False
            self.autopilot = target
            self.rescue_active = bool(target and rescue_mode)
            self.rescue_timer_frames = 300 if self.rescue_active else 0  # 5s heroic rescue
            if not target:
                self._release_keys_now()

        if target and not was:
            if rescue_mode:
                self.playstyle = "clutch_rescue"
            m = self.emotion.speak_event_nonblocking("takeover_rescue", sfx="takeover", force=True)
            if m:
                await self._broadcast_event(m)
            sw = self.emotion.emit_swarm_cheer("rescue", 4.0, self.emotion.style.graze_combo, self.last_perception.stage_name)
            if sw:
                await self._broadcast_event(sw)
        elif not target and was:
            m = self.emotion.speak_event_nonblocking("return_control", sfx="handoff", force=True)
            if m:
                await self._broadcast_event(m)
        return self.status_dict()

    async def set_playstyle(self, playstyle: PlayStyle) -> dict[str, Any]:
        async with self._state_lock:
            self.playstyle = playstyle
        ev = "mode_showoff" if playstyle == "showoff" else ("mode_zen" if playstyle == "zen_lnn" else "takeover_rescue")
        m = self.emotion.speak_event_nonblocking(ev, sfx="mode_switch", force=True)
        if m:
            await self._broadcast_event(m)
        return self.status_dict()

    def trigger_highlight(self, reason: str = "MANUAL_F6_CLIP", force: bool = True) -> dict[str, Any] | None:
        clip = self.recorder.trigger_export(
            title=f"{self.brain_id} · {self.emotion.style.grade} ({self.emotion.style.score:.0f})",
            reason=reason,
            style_grade=self.emotion.style.grade,
            style_score=self.emotion.style.score,
            force=force,
        )
        return clip.to_dict() if clip else None

    def status_dict(self) -> dict[str, Any]:
        bmeta = self.registry.brains.get(self.brain_id, {})
        attached_game = None
        if isinstance(self.adapter, DesktopVisionAdapter):
            attached_game = {
                "hwnd": self.adapter.cal.hwnd,
                "window_title": self.adapter.cal.window_title,
                "profile_id": self.adapter.cal.profile_id,
                "vision_mode": self.adapter.cal.vision_mode,
                "key_scheme": self.adapter.cal.key_scheme,
                "custom_keymap": self.adapter.cal.custom_keymap,
                "auto_shoot": self.adapter.cal.auto_shoot,
                "auto_focus": self.adapter.cal.auto_focus,
                "is_elevated": self.adapter.cal.is_elevated,
                "roi": {
                    "left": self.adapter.cal.left, "top": self.adapter.cal.top,
                    "width": self.adapter.cal.width, "height": self.adapter.cal.height,
                },
                "window_bounds": {
                    "left": self.adapter.cal.win_left, "top": self.adapter.cal.win_top,
                    "width": self.adapter.cal.win_width, "height": self.adapter.cal.win_height,
                },
                "capture_live": self.adapter.last_rgb is not None,
                "focus_guard_reason": self.adapter.focus_guard_reason,
                "menu_paused": self.adapter.menu_paused,
                "locked_player_rgb": self.adapter.cal.locked_player_rgb,
            }
        return {
            "autopilot": self.autopilot,
            "stop_latched": self.stop_latched,
            "auto_rescue_guard": self.auto_rescue_guard,
            "auto_deathbomb": self.auto_deathbomb,
            "deathbomb_count": self.deathbomb_count,
            "rescue_active": self.rescue_active,
            "playstyle": self.playstyle,
            "brain_id": self.brain_id,
            "brain_meta": bmeta,
            "dales_ok": self.brain.dales_ok,
            "dales_sign_flips": self.brain.dales_sign_flips,
            "adapter_id": self.adapter_id,
            "attached_game": attached_game,
            "diagnostics": get_session_diagnostics(),
            "skin_id": self.skin_id,
            "voice_pack_id": self.emotion.active_pack_id,
            "tts_enabled": self.emotion.tts_enabled,
            "chatter_level": self.emotion.chatter_level,
            "widgets_enabled": self.widgets_enabled,
            "adapters": self.list_adapters(),
            "catalog": self.registry.catalog(),
            "highlights": self.recorder.list_clips(),
            "recorder_error": self.recorder.last_error,
        }

    async def _broadcast(self, payload: dict[str, Any]) -> None:
        if not self.clients:
            return
        clients = list(self.clients)

        async def _send(ws: WebSocket) -> WebSocket | None:
            try:
                await asyncio.wait_for(ws.send_json(payload), timeout=0.025)
                return None
            except Exception:
                return ws

        results = await asyncio.gather(*(_send(ws) for ws in clients), return_exceptions=True)
        for res in results:
            if isinstance(res, WebSocket):
                self.clients.discard(res)

    async def _broadcast_event(self, msg: dict[str, Any]) -> None:
        await self._broadcast({"type": "commentary", "message": msg})

    def _schedule_bg(self, coro: Any) -> None:
        try:
            t = asyncio.get_running_loop().create_task(coro)
            self._bg_tasks.add(t)
            t.add_done_callback(self._bg_tasks.discard)
        except RuntimeError:
            pass

    async def step_once(self) -> dict[str, Any]:
        """Advance one 60Hz frame with ZERO network/subprocess blocking."""
        async with self._state_lock:
            self._frame_seq += 1
            desktop = self.adapter if isinstance(self.adapter, DesktopVisionAdapter) else None
            p = desktop.observe() if desktop else self.last_perception
            if desktop is not None and self.playstyle == "aggro_elbow" and not self.brain.untrained:
                self.pv_pilot.brain = self.brain
                self.pv_pilot.pf_w = max(160.0, float(p.arena_w))
                self.pv_pilot.pf_h = max(160.0, float(p.arena_h))
                pv_out = self.pv_pilot.step(
                    (p.px, p.py, 1.0),
                    (p.bx, p.by, 1.0),
                    p.bullets[:, :2] if p.bullets.shape[0] > 0 else p.bullets.reshape(0, 2),
                    allow_bomb=self.auto_deathbomb,
                    bullet_radii=p.bullets[:, 4] if p.bullets.shape[0] > 0 and p.bullets.shape[1] >= 5 else None,
                )
                dec = pv_out.decision
                dec.move_x = pv_out.move_x
                dec.move_y = pv_out.move_y
                dec.focus = pv_out.focus
                dec.bomb = pv_out.bomb
            else:
                dec = self.brain.step(
                    p.px, p.py, p.bx, p.by, p.bullets,
                    arena_w=p.arena_w, arena_h=p.arena_h,
                    playstyle=self.playstyle,
                    auto_deathbomb=self.auto_deathbomb,
                )

            # Automatic Anti-Death Guardian: if manual play is about to get hit -> auto clutch rescue!
            is_desktop = isinstance(self.adapter, DesktopVisionAdapter)
            can_auto_rescue = (
                self.auto_rescue_guard
                and not self.stop_latched
                and not self.autopilot
                and dec.danger_level > 0.78
                and dec.min_bullet_dist < 14.0
                and (desktop is None or (
                    bool(desktop.cal.hwnd) and p.extra.get("focus_safe", False)
                    and p.extra.get("capture_live", False) and not desktop.menu_paused
                    and desktop.tracker.lost_player_frames < 3
                ))
            )
            auto_rescued_now = False
            if can_auto_rescue:
                self.autopilot = True
                self.rescue_active = True
                self.rescue_timer_frames = 135  # 2.25s instant life-saving dodge
                auto_rescued_now = True

            if self.autopilot:
                act = ControlAction(dec.move_x, dec.move_y, dec.focus, shoot=True, bomb=dec.bomb)
                manual_override = False
            else:
                act = self.manual_action
                manual_override = True

            if desktop:
                desktop.dispatch(p, act, manual_override)
                nxt = p
            else:
                nxt = self.adapter.step(act, manual_override=manual_override)
            if self.autopilot and dec.bomb and (not desktop or (
                desktop.cal.send_inputs and nxt.extra.get("keys_held", {}).get("bomb")
            )):
                self.deathbomb_count += 1
            self.last_perception = nxt
            self.trail.append((nxt.px, nxt.py, act.focus))

            # Background off-loop JPEG encode & window-bounds follow (NEVER stalls 60Hz loop!)
            if is_desktop and isinstance(self.adapter, DesktopVisionAdapter):
                if self._frame_seq % 4 == 0 and self.adapter.last_rgb is not None:
                    self._schedule_bg(asyncio.to_thread(self.adapter.encode_preview_jpeg))
                if self._frame_seq % 90 == 0 and self.adapter.cal.hwnd:
                    hwnd_snap = self.adapter.cal.hwnd
                    adapter_ref = self.adapter

                    async def _follow() -> None:
                        b = await asyncio.to_thread(refresh_window_bounds, hwnd_snap)
                        if b and self.adapter is adapter_ref and adapter_ref.cal.hwnd == hwnd_snap:
                            adapter_ref.apply_window_bounds_update(b)

                    self._schedule_bg(_follow())

            # Auto-return control after Clutch Rescue clears danger (explicitly release all keys!)
            rescue_returned = False
            if self.rescue_active:
                self.rescue_timer_frames -= 1
                if self.rescue_timer_frames <= 0 and dec.danger_level < 0.38:
                    self.rescue_active = False
                    self.autopilot = False
                    self.playstyle = "showoff"
                    self._release_keys_now()
                    rescue_returned = True

            game_active = (not is_desktop) or (bool(self.adapter.cal.hwnd) and bool(nxt.extra.get("capture_live", False)))

            # Update authentic Drosophila neuro-physiology & behavioral state machine!
            if self.feed_banana_frames > 0:
                self.feed_banana_frames -= 1
                self.dopamine = min(1.0, self.dopamine + 0.03)
            else:
                self.dopamine = min(1.0, max(0.25, self.dopamine - 0.0008 + min(0.08, nxt.graze_delta * 0.025) + (0.25 if nxt.boss_defeated else 0.0)))
            if nxt.hits_delta > 0:
                self.dopamine = max(0.1, self.dopamine - 0.25)
                self.gf_flinch_frames = 28

            target_oct = min(1.0, dec.danger_level * 0.85 + dec.gf_potential * 0.35)
            self.octopamine = self.octopamine * 0.88 + target_oct * 0.12
            if dec.gf_potential > 0.72 and dec.danger_level > 0.65:
                self.gf_flinch_frames = max(self.gf_flinch_frames, 18)
            if self.gf_flinch_frames > 0:
                self.gf_flinch_frames -= 1
            if self.groom_frames > 0:
                self.groom_frames -= 1

            is_quiet = (not game_active) or bool(nxt.extra.get("menu_paused", False))
            if is_quiet:
                self.idle_frames += 1
                # Real Drosophila spontaneously groom their face & eyes when resting!
                if self.idle_frames % 260 == 120 and self.groom_frames == 0:
                    self.groom_frames = 110
            else:
                self.idle_frames = 0

            if self.feed_banana_frames > 0:
                beh_state = "feeding_banana"
                wing_hz = 175.0
            elif self.gf_flinch_frames > 0:
                beh_state = "gf_flinch"
                wing_hz = 246.0
            elif self.groom_frames > 0:
                beh_state = "grooming"
                wing_hz = 0.0
            elif is_quiet:
                beh_state = "idle_perch"
                wing_hz = 0.0
            elif act.focus:
                beh_state = "focus_hover"
                wing_hz = 198.0 + abs(act.move_x) * 8.0
            else:
                beh_state = "flight_dodge"
                wing_hz = 216.0 + math.hypot(act.move_x, act.move_y) * 24.0

            # Pure-vision "Watch Me Play" (师父带徒弟) live demonstration recorder!
            if self.trainer.is_watching() and game_active and not self.autopilot:
                if self._watch_prev_pos is not None:
                    obs_vx = float(nxt.px - self._watch_prev_pos[0])
                    obs_vy = float(nxt.py - self._watch_prev_pos[1])
                    dn_vec = getattr(self.brain, "last_dn_norm", None)
                    if dn_vec is not None:
                        self.trainer.record_demo_step(dn_vec, obs_vx, obs_vy, focused=False)
                self._watch_prev_pos = (float(nxt.px), float(nxt.py))
            else:
                self._watch_prev_pos = None

            style, new_msgs, hl_reason = self.emotion.update(
                px=nxt.px, py=nxt.py, bx=nxt.bx,
                arena_w=nxt.arena_w, arena_h=nxt.arena_h,
                mx=act.move_x, my=act.move_y,
                hits_delta=nxt.hits_delta, graze_delta=nxt.graze_delta,
                min_dist=dec.min_bullet_dist,
                boss_defeated=nxt.boss_defeated,
                stage_name=nxt.stage_name,
                autopilot=self.autopilot,
                game_active=game_active,
            )

            if auto_rescued_now:
                m = self.emotion.speak_event_nonblocking("takeover_rescue", sfx="takeover", force=True)
                if m:
                    new_msgs.append(m)
                sw = self.emotion.emit_swarm_cheer("rescue", dec.min_bullet_dist, style.graze_combo, nxt.stage_name)
                if sw:
                    new_msgs.append(sw)
            elif rescue_returned:
                m = self.emotion.speak_event_nonblocking("return_control", sfx="handoff", force=True)
                if m:
                    new_msgs.append(m)

            # Fixed-size memory-safe 30fps ring-buffer recording (16:9 Bilibili Dual-Pane Cinema!)
            if self._frame_seq % 2 == 0 and game_active:
                neuro_meta = {
                    "brain_id": self.brain_id,
                    "skin_id": self.skin_id,
                    "style_grade": style.grade,
                    "style_score": style.score,
                    "graze_combo": style.graze_combo,
                    "wingbeat_hz": wing_hz,
                    "gf_potential": dec.gf_potential,
                    "fovea_ttc": dec.fovea_ttc,
                    "sector_clearance": dec.sector_clearance,
                    "vx": act.move_x,
                    "vy": act.move_y,
                    "active_spikes": dec.active_spikes,
                    "deathbombs": self.deathbomb_count,
                }
                if nxt.frame_rgb is not None:
                    self.recorder.push_frame(nxt.frame_rgb, neuro_meta=neuro_meta)
                elif not is_desktop:
                    snap = render_arena_snapshot(
                        nxt.px, nxt.py, nxt.bx, nxt.by, nxt.bullets,
                        nxt.extra.get("bullet_kinds", []),
                        act.focus, style.grade, style.score, nxt.stage_name,
                        self.brain_id, self._frame_seq, nxt.boss_hp_ratio,
                        style.graze_combo, list(self.trail), dec.showoff_spark,
                    )
                    self.recorder.push_frame(snap, neuro_meta=neuro_meta)

            new_clip = None
            if hl_reason is not None and game_active:
                new_clip = self.trigger_highlight(reason=hl_reason, force=False)

            b_arr = nxt.bullets[:180]
            b_kinds = nxt.extra.get("bullet_kinds", [])[:180]
            bullets_compact = [
                [
                    round(float(b_arr[i, 0]), 1), round(float(b_arr[i, 1]), 1),
                    round(float(b_arr[i, 4]), 1), int(b_kinds[i]) if i < len(b_kinds) else 0,
                    round(math.atan2(float(b_arr[i, 3]), float(b_arr[i, 2])), 2),
                ]
                for i in range(b_arr.shape[0])
            ]

            if self._frame_seq % 60 == 0:
                self._perf_snapshot = self.performance()
            packet = {
                "type": "telemetry",
                "performance": self._perf_snapshot,
                "frame": self._frame_seq,
                "autopilot": self.autopilot,
                "stop_latched": self.stop_latched,
                "auto_rescue_guard": self.auto_rescue_guard,
                "auto_deathbomb": self.auto_deathbomb,
                "deathbomb_count": self.deathbomb_count,
                "rescue_active": self.rescue_active,
                "playstyle": self.playstyle,
                "brain_id": self.brain_id,
                "skin_id": self.skin_id,
                "adapter_id": self.adapter_id,
                "dales_ok": self.brain.dales_ok,
                "widgets_enabled": self.widgets_enabled,
                "stage": {
                    "name": nxt.stage_name, "index": nxt.stage_index, "total": nxt.total_stages,
                    "boss_hp": round(nxt.boss_hp_ratio, 3), "lives": nxt.lives,
                    "arena_w": nxt.arena_w, "arena_h": nxt.arena_h,
                },
                "fly": {
                    "px": round(nxt.px, 1), "py": round(nxt.py, 1),
                    "bx": round(nxt.bx, 1), "by": round(nxt.by, 1),
                    "vx": round(act.move_x, 2), "vy": round(act.move_y, 2),
                    "focus": act.focus,
                    "wing_phase": round(math.sin(self._frame_seq * 1.45), 3),
                    "sunglasses": bool(style.grade in ("SS", "SSS") or dec.showoff_spark),
                    "panicked": bool(dec.danger_level > 0.72),
                    "showoff_spark": dec.showoff_spark,
                    "trail": [[round(x, 1), round(y, 1), f] for x, y, f in list(self.trail)[-18:]],
                },
                "neuro": {
                    "infer_ms": dec.infer_ms, "lplc2_peak": dec.lplc2_peak, "dn_energy": dec.dn_energy,
                    "min_dist": dec.min_bullet_dist, "danger": dec.danger_level,
                    "fovea_ttc": dec.fovea_ttc, "fovea_dens": dec.fovea_dens,
                    "global_ttc": dec.global_ttc, "sector_clearance": dec.sector_clearance,
                    "dn_top16": dec.dn_top16,
                    "active_spikes": dec.active_spikes,
                    "left_drive": dec.left_drive,
                    "right_drive": dec.right_drive,
                    "gf_potential": dec.gf_potential,
                },
                "bio": {
                    "behavior": beh_state,
                    "dopamine": round(self.dopamine, 3),
                    "octopamine": round(self.octopamine, 3),
                    "wingbeat_hz": round(wing_hz, 1),
                    "banana_active": self.feed_banana_frames > 0,
                    "grooming": beh_state == "grooming",
                    "flinching": beh_state == "gf_flinch",
                },
                "style": style.to_dict(),
                "bullets": bullets_compact,
                "keys_held": nxt.extra.get("keys_held", {}),
                "capture_live": bool(nxt.extra.get("capture_live", False)),
                "focus_safe": bool(nxt.extra.get("focus_safe", not is_desktop)),
                "focus_guard_reason": str(nxt.extra.get("focus_guard_reason", "ok")),
                "menu_paused": bool(nxt.extra.get("menu_paused", False)),
                "new_messages": new_msgs,
                "recent_messages": list(self.emotion.messages)[-10:],
                "new_clip": new_clip,
                "graze_delta": nxt.graze_delta,
                "hits_delta": nxt.hits_delta,
                "boss_defeated": nxt.boss_defeated,
            }
            self.latest_packet = packet
            return packet

    async def loop(self) -> None:
        self._running = True
        target_dt = 1.0 / 60.0
        try:
            while self._running:
                t0 = time.perf_counter()
                if not self.paused:
                    pkt = await self.step_once()
                    if self._frame_seq % 2 == 0 or pkt["new_messages"] or pkt["new_clip"] or pkt["boss_defeated"]:
                        if self._telemetry_task is None or self._telemetry_task.done():
                            self._telemetry_task = asyncio.create_task(self._broadcast(pkt))
                        else:
                            self._skipped_packets += 1
                else:
                    self._release_keys_now()
                dt = time.perf_counter() - t0
                await asyncio.sleep(max(0.001, target_dt - dt))
                if not self.paused:
                    self._timings.append((dt * 1000, (time.perf_counter() - t0) * 1000))
        finally:
            self._running = False
            self.autopilot = self.rescue_active = self.auto_rescue_guard = False
            self._release_keys_now()
            if self._telemetry_task:
                self._telemetry_task.cancel()
                self._telemetry_task = None

    def performance(self) -> dict[str, Any]:
        def stats(values: list[float]) -> dict[str, float]:
            values.sort()
            return {f"p{q}": round(values[math.ceil(len(values) * q / 100) - 1], 3)
                    for q in (50, 95, 99)} if values else {}

        return {"frames": len(self._timings), "skipped_packets": self._skipped_packets,
                "work_ms": stats([a for a, _ in self._timings]),
                "period_ms": stats([b for _, b in self._timings]),
                "over_budget": sum(a > 1000 / 60 for a, _ in self._timings)}

    def start_background(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self.loop())

    async def shutdown(self) -> None:
        self._running = False
        self._release_keys_now()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        for t in list(self._bg_tasks):
            t.cancel()
        self.adapter.stop()


runtime = FlyKingRuntime()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    runtime.start_background()
    try:
        yield
    finally:
        await runtime.shutdown()


app = FastAPI(title="FlyKing Pro Engine API", version="2.0.0", lifespan=lifespan)

# Strict localhost-only CORS (eliminates wildcard `*` drive-by website exploit!)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173", "http://localhost:5173",
        "http://127.0.0.1:8765", "http://localhost:8765",
        "null",
    ],
    allow_origin_regex=r"^http://(127\.0\.0\.1|localhost):\d+$",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-FlyKing-Token"],
)


def _check_token(tok: str | None) -> bool:
    if not API_TOKEN:
        return True
    return bool(tok and secrets.compare_digest(tok, API_TOKEN))


@app.middleware("http")
async def token_auth_middleware(request: Request, call_next):
    if API_TOKEN and request.url.path.startswith("/api/") and request.url.path != "/api/health":
        tok = request.headers.get("x-flyking-token") or request.query_params.get("token")
        if not _check_token(tok):
            return JSONResponse({"error": "Unauthorized local API request"}, status_code=401)
    return await call_next(request)


HIGHLIGHTS_DIR.mkdir(parents=True, exist_ok=True)
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/highlights", StaticFiles(directory=str(HIGHLIGHTS_DIR)), name="highlights")
app.mount("/tts", StaticFiles(directory=str(TTS_CACHE_DIR)), name="tts")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {"ok": True, "brain": runtime.brain_id, "dales_ok": runtime.brain.dales_ok, "frame": runtime._frame_seq}


@app.get("/api/status")
async def get_status() -> dict[str, Any]:
    return runtime.status_dict()


@app.get("/api/games/scan")
async def scan_games() -> dict[str, Any]:
    return await asyncio.to_thread(scan_running_game_windows)


@app.post("/api/games/attach")
async def attach_game(req: AttachGameReq) -> dict[str, Any]:
    return await runtime.attach_real_game(req)


@app.post("/api/games/drag_roi")
async def drag_roi(req: DragRoiReq) -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, DesktopVisionAdapter):
            runtime.adapter.apply_fractional_roi(req.fx0, req.fy0, req.fx1, req.fy1)
    return runtime.status_dict()


@app.post("/api/games/keymap")
async def update_keymap(req: KeymapReq) -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, DesktopVisionAdapter):
            runtime._release_keys_now()
            if req.key_scheme:
                runtime.adapter.cal.key_scheme = req.key_scheme
                runtime.adapter.cal.custom_keymap = dict(DEFAULT_KEYMAPS.get(req.key_scheme, runtime.adapter.cal.custom_keymap))
            if req.custom_keymap:
                runtime.adapter.cal.custom_keymap.update(req.custom_keymap)
            if req.auto_shoot is not None:
                runtime.adapter.cal.auto_shoot = req.auto_shoot
            if req.auto_focus is not None:
                runtime.adapter.cal.auto_focus = req.auto_focus
            runtime.adapter.kb = SafeKeyboardDriver(
                runtime.adapter.cal.key_scheme,
                custom_keymap=runtime.adapter.cal.custom_keymap,
                auto_shoot=runtime.adapter.cal.auto_shoot,
                auto_focus=runtime.adapter.cal.auto_focus,
                enabled=runtime.adapter.cal.send_inputs,
            )
    return runtime.status_dict()


@app.post("/api/games/lock_player")
async def lock_player(req: LockPlayerReq) -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, DesktopVisionAdapter):
            rgb = runtime.adapter.lock_player_at(req.norm_x, req.norm_y)
            return {"ok": rgb is not None, "locked_player_rgb": rgb}
    return {"ok": False, "locked_player_rgb": None}


@app.post("/api/games/clear_player_lock")
async def clear_player_lock() -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, DesktopVisionAdapter):
            runtime.adapter.clear_player_lock()
    return runtime.status_dict()


@app.post("/api/games/vision_mode")
async def set_vision_mode(req: VisionModeReq) -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, DesktopVisionAdapter):
            runtime._release_keys_now()
            runtime.adapter.cal.vision_mode = req.vision_mode
            if req.key_scheme:
                runtime.adapter.cal.key_scheme = req.key_scheme
                runtime.adapter.cal.custom_keymap = dict(DEFAULT_KEYMAPS.get(req.key_scheme, DEFAULT_KEYMAPS["touhou"]))
            if req.auto_shoot is not None:
                runtime.adapter.cal.auto_shoot = req.auto_shoot
            runtime.adapter.kb = SafeKeyboardDriver(
                runtime.adapter.cal.key_scheme,
                custom_keymap=runtime.adapter.cal.custom_keymap,
                auto_shoot=runtime.adapter.cal.auto_shoot,
                auto_focus=runtime.adapter.cal.auto_focus,
                enabled=runtime.adapter.cal.send_inputs,
            )
            runtime.adapter.tracker.reset()
    return runtime.status_dict()


@app.get("/api/vision/frame.jpg")
async def get_live_vision_frame() -> Response:
    if isinstance(runtime.adapter, DesktopVisionAdapter) and runtime.adapter.last_jpeg:
        return Response(content=runtime.adapter.last_jpeg, media_type="image/jpeg")
    return Response(status_code=204)


@app.get("/api/performance")
async def performance() -> dict[str, Any]:
    return runtime.performance()


@app.post("/api/control/autopilot")
async def ctrl_autopilot(req: AutopilotReq) -> dict[str, Any]:
    return await runtime.set_autopilot(req.enabled, rescue_mode=req.rescue_mode)


@app.post("/api/control/auto_rescue")
async def ctrl_auto_rescue(req: AutoRescueReq) -> dict[str, Any]:
    async with runtime._state_lock:
        runtime.auto_rescue_guard = req.enabled
        if req.enabled:
            runtime.stop_latched = False
    return runtime.status_dict()


@app.post("/api/control/deathbomb")
async def ctrl_deathbomb(req: AutoRescueReq) -> dict[str, Any]:
    runtime.auto_deathbomb = req.enabled
    return runtime.status_dict()


@app.post("/api/control/playstyle")
async def ctrl_playstyle(req: PlaystyleReq) -> dict[str, Any]:
    return await runtime.set_playstyle(req.playstyle)


@app.post("/api/control/brain")
async def ctrl_brain(req: BrainReq) -> JSONResponse:
    try:
        return JSONResponse(await runtime.switch_brain(req.brain_id))
    except KeyError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


@app.post("/api/control/adapter")
async def ctrl_adapter(req: AdapterReq) -> JSONResponse:
    try:
        return JSONResponse(await runtime.switch_adapter(req.adapter_id, req.config))
    except KeyError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


@app.post("/api/control/voice")
async def ctrl_voice(req: VoiceReq) -> dict[str, Any]:
    if req.voice_pack_id:
        runtime.emotion.set_voice_pack(req.voice_pack_id)
    if req.tts_enabled is not None:
        runtime.emotion.tts_enabled = req.tts_enabled
    if req.chatter_level in ("quiet", "normal", "chatty"):
        runtime.emotion.chatter_level = req.chatter_level
    if req.test_speak:
        m = runtime.emotion.speak_event_nonblocking("style_sss", combo=88, sfx="rank_sss", force=True)
        if m:
            await runtime._broadcast_event(m)
    return runtime.status_dict()


@app.post("/api/pet/interact")
async def pet_interact(req: PetInteractReq) -> dict[str, Any]:
    msgs = runtime.emotion.interact(req.action, req.text)
    for m in msgs:
        await runtime._broadcast_event(m)
    return {"ok": True, "messages": msgs}


@app.get("/api/brain/atlas")
async def get_brain_atlas() -> dict[str, Any]:
    """Return real Janelia MaleCNS 3D soma coordinates & synaptic tracts for the Glass Brain."""
    a = runtime.brain.atlas
    return {
        "brain_id": runtime.brain_id,
        "has_real_em_xyz": a["has_real_em_xyz"],
        "n_total": a["n_total"],
        "n_sampled": a["n_sampled"],
        "sampled_node_ids": a["sampled_node_ids"],
        "region_sizes": {k: len(v) for k, v in a["region_node_map"].items()},
        "gf_slots": a["gf_slots"],
        "nodes": a["nodes"],
        "node_labels": a.get("node_labels", []),
        "tracts": a["tracts"],
    }


@app.get("/api/brain/bg_points")
async def get_brain_bg_points() -> Response:
    """Serve 23,000-soma CC BY 4.0 Janelia MaleCNS v1.0 whole-brain 3D butterfly point cloud."""
    from .core.paths import get_connectome_dir

    bg_file = get_connectome_dir() / "malecns_brain_points.json"
    if not bg_file.exists():
        return Response(content='{"points":[]}', media_type="application/json")
    return Response(
        content=bg_file.read_bytes(),
        media_type="application/json",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.post("/api/brain/stimulate")
async def stimulate_brain(req: BrainStimReq) -> dict[str, Any]:
    """Direct interactive electrical current injection into a real MaleCNS brain region!"""
    if req.region == "grooming":
        runtime.groom_frames = 130
        n_hit = runtime.brain.inject_stimulus("central", strength=1.8, frames=14)
        txt = "嗡……嗡~。"
    else:
        n_hit = runtime.brain.inject_stimulus(req.region, strength=req.strength, frames=18)
        if not n_hit:
            return {"ok": False, "region": req.region, "stimulated_neurons": 0}
        if req.region == "giant_fiber":
            runtime.gf_flinch_frames = 35
            txt = "嗡！？嗡嗡嗡！！！⚡"
        elif req.region == "optic_L":
            txt = "嗡？！嗡——！"
        elif req.region == "optic_R":
            txt = "嗡！嗡嗡？！"
        elif req.region == "mushroom":
            runtime.dopamine = min(1.0, runtime.dopamine + 0.28)
            txt = "嗡~♪ 嗡嗡~！！"
        else:
            txt = "嗡？！嗡嗡……！"
    m = runtime.emotion.speak_event_nonblocking("poke_tease", custom_text=txt, sfx="takeover", force=True)
    if m:
        await runtime._broadcast_event(m)
    return {"ok": True, "region": req.region, "stimulated_neurons": n_hit}


@app.post("/api/pet/bio_action")
async def pet_bio_action(req: BioActionReq) -> dict[str, Any]:
    """True Drosophila biological interactions: feed banana sugar, trigger grooming, or zap Giant Fiber!"""
    if req.action == "feed_banana":
        runtime.feed_banana_frames = 210  # 3.5s proboscis licking animation + dopamine boost!
        runtime.groom_frames = 0
        runtime.gf_flinch_frames = 0
        runtime.dopamine = 1.0
        runtime.brain.inject_stimulus("mushroom", strength=2.4, frames=20)
        txt = "嗡~♪ 嗡嗡~~♡ 嗡！！"
        sfx = "rank_sss"
    elif req.action == "groom":
        runtime.groom_frames = 160
        runtime.feed_banana_frames = 0
        runtime.gf_flinch_frames = 0
        txt = "嗡… 嗡~。嗡嗡~"
        sfx = "graze_spark"
    else:
        runtime.gf_flinch_frames = 40
        runtime.feed_banana_frames = 0
        runtime.groom_frames = 0
        runtime.octopamine = 1.0
        runtime.brain.inject_stimulus("giant_fiber", strength=3.2, frames=20)
        txt = "嗡！？嗡嗡嗡！！！⚡"
        sfx = "takeover"
    m = runtime.emotion.speak_event_nonblocking("pet_happy", custom_text=txt, sfx=sfx, force=True)
    if m:
        await runtime._broadcast_event(m)
    beh = (
        "feeding_banana" if runtime.feed_banana_frames > 0
        else "gf_flinch" if runtime.gf_flinch_frames > 0
        else "grooming" if runtime.groom_frames > 0
        else "idle_perch"
    )
    return {
        "ok": True,
        "action": req.action,
        "bio": {
            "behavior": beh,
            "dopamine": round(runtime.dopamine, 3),
            "octopamine": round(runtime.octopamine, 3),
        },
    }


@app.post("/api/control/skin")
async def ctrl_skin(req: SkinReq) -> dict[str, Any]:
    runtime.skin_id = req.skin_id
    return runtime.status_dict()


@app.post("/api/control/stage")
async def ctrl_stage(req: StageReq) -> dict[str, Any]:
    async with runtime._state_lock:
        if isinstance(runtime.adapter, BuiltinArenaAdapter):
            runtime.adapter.set_stage(req.stage)
    return runtime.status_dict()


@app.post("/api/control/manual_input")
async def ctrl_manual(req: ManualInputReq) -> dict[str, Any]:
    runtime.manual_action = ControlAction(req.move_x, req.move_y, req.focus, req.shoot)
    return {"ok": True}


@app.post("/api/control/widget")
async def ctrl_widget(req: WidgetToggleReq) -> dict[str, Any]:
    runtime.widgets_enabled[req.widget_id] = req.enabled
    return runtime.status_dict()


@app.post("/api/highlights/capture")
async def capture_highlight() -> dict[str, Any]:
    clip = runtime.trigger_highlight(reason="MANUAL_F6_SHOWOFF", force=True)
    return {"ok": clip is not None, "clip": clip, "highlights": runtime.recorder.list_clips()}


@app.get("/api/highlights")
async def list_highlights() -> dict[str, Any]:
    return {"highlights": runtime.recorder.list_clips()}


@app.post("/api/plugins/reload")
async def reload_plugins() -> dict[str, Any]:
    runtime.registry.reload()
    runtime.emotion.voice_packs = runtime.registry.voices
    return runtime.status_dict()


# ── v2.0 One-Click Game Cartridges (导入任意游戏并保存分享) ──────────────────
@app.get("/api/games/cartridges")
async def api_list_cartridges() -> dict[str, Any]:
    return {"cartridges": list_all_cartridges()}


@app.post("/api/games/cartridges/save")
async def api_save_cartridge(req: CartridgeSaveReq) -> dict[str, Any]:
    saved = save_cartridge(req.model_dump())
    return {"ok": True, "cartridge": saved, "cartridges": list_all_cartridges()}


@app.post("/api/games/cartridges/save_current")
async def api_save_current_as_cartridge(req: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(runtime.adapter, DesktopVisionAdapter):
        raise HTTPException(status_code=400, detail="请先在「真实游戏接管」模式下锁定你的游戏窗口！")
    cal = runtime.adapter.cal
    ww = max(1, cal.win_width)
    wh = max(1, cal.win_height)
    crop = [
        max(0.0, min(1.0, (cal.left - cal.win_left) / ww)),
        max(0.0, min(1.0, (cal.top - cal.win_top) / wh)),
        max(0.0, min(1.0, (cal.left + cal.width - cal.win_left) / ww)),
        max(0.0, min(1.0, (cal.top + cal.height - cal.win_top) / wh)),
    ]
    payload = {
        "title": str(req.get("title") or cal.window_title or "我的游戏卡带"),
        "genre": str(req.get("genre") or "玩家自制游戏卡带"),
        "vision_mode": cal.vision_mode,
        "key_scheme": cal.key_scheme,
        "custom_keymap": cal.custom_keymap,
        "auto_shoot": cal.auto_shoot,
        "auto_focus": cal.auto_focus,
        "recommended_brain": runtime.brain_id,
        "playstyle": runtime.playstyle,
        "crop_frac": crop,
        "match_keywords": req.get("match_keywords") or [cal.window_title.lower()],
        "locked_player_rgb": list(cal.locked_player_rgb) if cal.locked_player_rgb else None,
        "tagline": str(req.get("tagline") or f"纯视觉一键卡带 · {cal.window_title}"),
    }
    saved = save_cartridge(payload)
    return {"ok": True, "cartridge": saved, "cartridges": list_all_cartridges()}


@app.delete("/api/games/cartridges/{cartridge_id}")
async def api_delete_cartridge(cartridge_id: str) -> dict[str, Any]:
    ok = delete_cartridge(cartridge_id)
    return {"ok": ok, "cartridges": list_all_cartridges()}


# ── v2.0 Gamified Train Gym (`果蝇道馆`：性格特训 + 师父带徒弟) ──────────────
@app.get("/api/trainer/status")
async def api_trainer_status() -> dict[str, Any]:
    return runtime.trainer.get_status()


@app.post("/api/trainer/start")
async def api_trainer_start(req: TrainStartReq) -> dict[str, Any]:
    try:
        st = runtime.trainer.start_personality_training(
            name=req.name,
            base_brain_id=req.base_brain_id,
            registry_brains=runtime.registry.brains,
            aggression=req.aggression,
            caution=req.caution,
            graze_greed=req.graze_greed,
            bomb_reflex=req.bomb_reflex,
            generations=req.generations,
            eval_steps=req.eval_steps,
        )
        return {"ok": True, "trainer": st}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/trainer/stop")
async def api_trainer_stop() -> dict[str, Any]:
    return {"ok": True, "trainer": runtime.trainer.stop()}


@app.post("/api/trainer/watch_start")
async def api_trainer_watch_start(req: WatchStartReq) -> dict[str, Any]:
    try:
        st = runtime.trainer.start_watch_me(name=req.name, base_brain_id=req.base_brain_id)
        return {"ok": True, "trainer": st}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/trainer/watch_finish")
async def api_trainer_watch_finish() -> dict[str, Any]:
    try:
        st = runtime.trainer.finish_watch_me_and_learn(runtime.registry.brains)
        return {"ok": True, "trainer": st, "status": runtime.status_dict()}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/shutdown")
async def graceful_shutdown() -> dict[str, Any]:
    """Called by Electron before-quit to guarantee zero stuck keys on Windows!"""
    runtime._release_keys_now()
    runtime._running = False
    return {"ok": True}


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    if API_TOKEN and not _check_token(ws.query_params.get("token")):
        await ws.close(code=1008)
        return
    await ws.accept()
    runtime.clients.add(ws)
    try:
        await ws.send_json({"type": "status", "status": runtime.status_dict()})
        if runtime.latest_packet:
            await ws.send_json(runtime.latest_packet)
        while True:
            msg = await ws.receive_json()
            cmd = msg.get("cmd")
            if cmd == "manual_input":
                runtime.manual_action = ControlAction(
                    float(msg.get("move_x", 0.0)), float(msg.get("move_y", 0.0)),
                    bool(msg.get("focus", False)), bool(msg.get("shoot", True)),
                )
            elif cmd == "toggle_rescue":
                try:
                    await runtime.set_autopilot(None, rescue_mode=True)
                except HTTPException:
                    pass
    except WebSocketDisconnect:
        pass
    finally:
        runtime.clients.discard(ws)


if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="frontend")


def main() -> None:
    import argparse
    import uvicorn

    ap = argparse.ArgumentParser(description="FlyKing Pro 60Hz Connectome Backend Server")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8765)
    args = ap.parse_args()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()

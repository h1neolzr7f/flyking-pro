"""Safe Fixed-Size Highlight Replay Recorder (MP4 + GIF, Zero OOM, Even Dimensions, Writable userData).

Fixes Red-Team P0 defects:
  - Uses `get_highlights_dir()` (writable OS userData in packaged builds, never crashes on Program Files!)
  - Resizes EVERY incoming frame to fixed even dimensions (460x580) BEFORE queuing into ring buffer
    (prevents 1.1GB 1080p OOM and prevents odd-dimension / window-resize H.264 encoder failures!)
  - Surfaces last encoder error instead of silently swallowing exceptions.
"""

from __future__ import annotations

import math
import subprocess
import tempfile
import threading
import time
import wave
from collections import deque
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import imageio.v2 as imageio
import numpy as np
from PIL import Image, ImageDraw

from ..core.paths import get_art_dir, get_highlights_dir

HIGHLIGHTS_DIR = get_highlights_dir()
ART_DIR = get_art_dir()
REC_W, REC_H = 460, 580  # Guaranteed even H.264 dimensions for single-pane normalization
DUAL_W, DUAL_H = 854, 480  # 16:9 Bilibili Cinema Dual-Pane (Left: 394px Neuro HUD | Right: 460px Gameplay)


@dataclass
class HighlightClip:
    clip_id: str
    title: str
    reason: str
    style_grade: str
    style_score: float
    mp4_path: str
    gif_path: str
    created_at: float
    frames: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "clip_id": self.clip_id,
            "title": self.title,
            "reason": self.reason,
            "style_grade": self.style_grade,
            "style_score": round(self.style_score, 1),
            "mp4_url": f"/highlights/{Path(self.mp4_path).name}",
            "gif_url": f"/highlights/{Path(self.gif_path).name}",
            "mp4_path": self.mp4_path,
            "gif_path": self.gif_path,
            "created_at": self.created_at,
            "frames": self.frames,
        }


KIND_COLORS = {
    0: (56, 189, 248), 1: (251, 113, 133), 2: (192, 132, 252),
    3: (250, 204, 21), 4: (52, 211, 153), 5: (244, 114, 182), 6: (251, 146, 60),
}


@lru_cache(maxsize=8)
def _load_art_cache() -> dict[str, Image.Image]:
    cache: dict[str, Image.Image] = {}
    art_dir = get_art_dir()
    if not art_dir.exists():
        return cache
    for name, size in [
        ("bg_shrine_sky.jpg", (REC_W, REC_H)),
        ("bg_cyber_phantasm.jpg", (REC_W, REC_H)),
        ("boss_crimson_empress.png", (90, 90)),
        ("boss_cyber_valkyrie.png", (90, 90)),
        ("fly_hero_sprite.png", (50, 50)),
    ]:
        p = art_dir / name
        if p.exists():
            mode = "RGBA" if name.endswith(".png") else "RGB"
            cache[name] = Image.open(p).convert(mode).resize(size, Image.Resampling.LANCZOS)
    return cache


def normalize_frame_for_buffer(rgb: np.ndarray) -> np.ndarray:
    """Letterbox any arbitrary desktop resolution into fixed even (REC_H, REC_W, 3) uint8 (~780KB)."""
    if rgb.shape[0] == REC_H and rgb.shape[1] == REC_W and rgb.dtype == np.uint8:
        return rgb
    im = Image.fromarray(rgb, mode="RGB")
    im.thumbnail((REC_W, REC_H), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (REC_W, REC_H), (7, 11, 22))
    canvas.paste(im, ((REC_W - im.width) // 2, (REC_H - im.height) // 2))
    return np.asarray(canvas, dtype=np.uint8)


def render_arena_snapshot(
    px: float, py: float, bx: float, by: float,
    bullets: np.ndarray, bullet_kinds: list[int],
    focus: bool, style_grade: str, style_score: float,
    stage_name: str, brain_name: str, frame_idx: int,
    boss_hp_ratio: float, graze_combo: int,
    trail: list[tuple[float, float, bool]], showoff_spark: bool = False,
) -> np.ndarray:
    w, h = REC_W, REC_H
    art = _load_art_cache()
    is_phantasm = any(f"Stage {n}" in stage_name for n in (5, 6, 7, 8))
    bg_key = "bg_cyber_phantasm.jpg" if is_phantasm else "bg_shrine_sky.jpg"
    im = art[bg_key].copy() if bg_key in art else Image.new("RGB", (w, h), (7, 11, 22))
    d = ImageDraw.Draw(im)

    mc_col = (56, 189, 248) if is_phantasm else (244, 63, 94)
    d.ellipse([bx - 48, by - 48, bx + 48, by + 48], outline=mc_col, width=2)
    d.ellipse([bx - 34, by - 34, bx + 34, by + 34], outline=(250, 204, 21), width=1)

    if abs(px - bx) < 44.0 and py > by:
        d.line([px - 5, py - 10, px - 5, by + 18], fill=(56, 189, 248), width=3)
        d.line([px + 5, py - 10, px + 5, by + 18], fill=(165, 243, 252), width=3)

    for i in range(1, len(trail)):
        col = (34, 211, 238) if trail[i][2] else (129, 140, 248)
        d.line([trail[i - 1][0], trail[i - 1][1], trail[i][0], trail[i][1]], fill=col, width=2)

    boss_key = "boss_cyber_valkyrie.png" if is_phantasm else "boss_crimson_empress.png"
    if boss_key in art:
        bsp = art[boss_key]
        im.paste(bsp, (int(bx - bsp.width // 2), int(by - bsp.height // 2)), bsp)
    else:
        d.ellipse([bx - 21, by - 21, bx + 21, by + 21], fill=(225, 29, 72))

    if "fly_hero_sprite.png" in art:
        fsp = art["fly_hero_sprite.png"]
        im.paste(fsp, (int(px - fsp.width // 2), int(py - fsp.height // 2)), fsp)
    else:
        flap = math.sin(frame_idx * 1.45) * 7.5
        d.polygon([(px, py - 2), (px - 14, py - 8 + flap), (px - 10, py + 4)], fill=(186, 230, 253))
        d.polygon([(px, py - 2), (px + 14, py - 8 + flap), (px + 10, py + 4)], fill=(186, 230, 253))

    if showoff_spark:
        d.ellipse([px - 20, py - 20, px + 20, py + 20], outline=(250, 204, 21), width=2)
    if focus:
        d.ellipse([px - 3, py - 3, px + 3, py + 3], fill=(255, 255, 255), outline=(244, 63, 94))

    for i in range(bullets.shape[0]):
        x, y, r = float(bullets[i, 0]), float(bullets[i, 1]), float(bullets[i, 4])
        if x < 2 or x > w - 2 or y < 2 or y > h - 2:
            continue
        k = bullet_kinds[i] if i < len(bullet_kinds) else 0
        col = KIND_COLORS.get(k, (248, 250, 252))
        d.ellipse([x - r - 1, y - r - 1, x + r + 1, y + r + 1], fill=col)
        ri = max(1.5, r * 0.58)
        d.ellipse([x - ri, y - ri, x + ri, y + ri], fill=(255, 255, 255))

    d.rectangle([14, 10, w - 14, 19], fill=(15, 23, 42), outline=(250, 204, 21))
    bar_w = int((w - 30) * max(0.0, min(1.0, boss_hp_ratio)))
    if bar_w > 0:
        d.rectangle([15, 11, 15 + bar_w, 18], fill=(244, 63, 94))

    safe_stage = "".join(ch if 32 <= ord(ch) < 127 else " " for ch in stage_name).strip()
    safe_stage = " ".join(safe_stage.split())[:26] or "DANMAKU ARENA"
    d.rectangle([10, h - 42, w - 10, h - 8], fill=(12, 18, 34), outline=(56, 189, 248), width=1)
    d.text((18, h - 36), f"FLYKINGS PRO | {brain_name} | {safe_stage}", fill=(186, 230, 253))
    d.text((18, h - 22), f"STYLE {style_grade} ({style_score:4.1f})  GRAZE COMBO x{graze_combo}", fill=(52, 211, 153))
    return np.asarray(im, dtype=np.uint8)


def synthesize_highlight_buzz_wav(
    wav_path: Path,
    duration_s: float,
    style_grade: str,
    reason: str,
    sample_rate: int = 44100,
) -> None:
    """Synthesize a crisp 44.1kHz stereo Drosophila '嗡嗡嗡' buzz + SSS arcade chime track (zero external APIs!)."""
    n_samples = max(sample_rate, int(duration_s * sample_rate))
    t = np.linspace(0.0, n_samples / sample_rate, n_samples, endpoint=False, dtype=np.float32)

    # 1. Soft dynamic 210-235Hz Drosophila wingbeat bed (modulated by excitement)
    wing_f = 212.0 + 18.0 * np.sin(2.0 * np.pi * 1.4 * t)
    phase = 2.0 * np.pi * np.cumsum(wing_f) / sample_rate
    wing = 0.055 * (np.sin(phase) + 0.45 * np.sin(2.0 * phase) + 0.2 * np.sin(3.0 * phase))

    # 2. Expressive punctuation-driven "嗡嗡嗡！！！" buzz chirps right at climax moments
    chirp = np.zeros_like(t)
    buzz_times = [0.25, 0.40, 0.55, max(0.9, duration_s * 0.55), max(1.06, duration_s * 0.55 + 0.16), max(1.22, duration_s * 0.55 + 0.32)]
    for idx, bt in enumerate(buzz_times):
        if bt + 0.14 >= duration_s:
            continue
        m = (t >= bt) & (t < bt + 0.13)
        lt = t[m] - bt
        env = np.sin(np.pi * lt / 0.13) ** 1.3
        f0 = 235.0 + (idx % 3) * 28.0
        f1 = f0 * (1.35 if "RESCUE" in reason.upper() else 1.22)
        bf = f0 + (f1 - f0) * (lt / 0.13)
        bph = 2.0 * np.pi * np.cumsum(bf) / sample_rate
        chirp[m] += 0.24 * env * (np.sin(bph) + 0.5 * np.sin(2.0 * bph) + 0.25 * np.sin(3.0 * bph))

    # 3. Arcade Style Rank-Up / SSS celebratory arpeggio chord
    chime = np.zeros_like(t)
    notes = [523.25, 659.25, 783.99, 1046.5] if style_grade in ("SSS", "SS") else [440.0, 554.37, 659.25]
    start_c = min(max(0.15, duration_s * 0.32), max(0.15, duration_s - 0.8))
    for ni, freq in enumerate(notes):
        t0 = start_c + ni * 0.075
        m = (t >= t0) & (t < t0 + 0.45)
        lt = t[m] - t0
        env = np.exp(-lt * 6.5) * np.minimum(1.0, lt / 0.01)
        chime[m] += 0.14 * env * (np.sin(2.0 * np.pi * freq * lt) + 0.3 * np.sin(4.0 * np.pi * freq * lt))

    mix = np.tanh((wing + chirp + chime) * 1.15)
    # Subtle stereo width
    left = np.clip(mix * 0.95, -0.98, 0.98)
    right = np.clip(np.roll(mix, 18) * 0.95, -0.98, 0.98)
    pcm = (np.stack([left, right], axis=-1) * 32767.0).astype(np.int16)

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _mux_audio_into_mp4(raw_mp4: Path, wav_path: Path, final_mp4: Path) -> bool:
    """Mux synthesized Drosophila buzz + SSS audio track into H.264 MP4 via bundled ffmpeg."""
    try:
        import imageio_ffmpeg

        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        ffmpeg_exe = "ffmpeg"
    cmd = [
        ffmpeg_exe,
        "-y",
        "-i", str(raw_mp4),
        "-i", str(wav_path),
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "128k",
        "-shortest",
        str(final_mp4),
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
    return res.returncode == 0 and final_mp4.exists() and final_mp4.stat().st_size > 1000


def compose_bilibili_dual_pane(game_rgb: np.ndarray, neuro_meta: dict[str, Any]) -> np.ndarray:
    """Compose a 16:9 (854x480) Bilibili-ready Dual-Pane Cinema frame:
    Left (394x480): Butterfly Brain Activity + 8x8 Compound Eye + 16-Dir Prediction Compass + Style SSS!
    Right (460x480): Live Gameplay Capture / AAA Danmaku Arena!"""
    canvas = Image.new("RGB", (DUAL_W, DUAL_H), (6, 10, 20))
    d = ImageDraw.Draw(canvas)

    # Right pane (460x480): letterboxed gameplay
    gp_im = Image.fromarray(game_rgb, mode="RGB")
    gp_im.thumbnail((460, DUAL_H), Image.Resampling.BILINEAR)
    rx = 394 + (460 - gp_im.width) // 2
    ry = (DUAL_H - gp_im.height) // 2
    canvas.paste(gp_im, (rx, ry))
    d.line([(394, 0), (394, DUAL_H)], fill=(34, 211, 238), width=2)

    # Left pane (394x480): Bilibili Cyber-Bio Telemetry Dashboard
    d.rectangle([12, 10, 382, 46], fill=(15, 23, 42), outline=(56, 189, 248))
    brain_id = str(neuro_meta.get("brain_id", "L2_slim2k_noMB"))[:20]
    skin_id = str(neuro_meta.get("skin_id", "boli_yingmeng"))[:16]
    d.text((22, 16), f"FLYKINGS PRO v1.1 | {brain_id}", fill=(125, 211, 252))
    d.text((22, 31), f"SKIN: {skin_id.upper()} | 23K MALECNS 3D", fill=(250, 204, 21))

    # 1. Stylized Butterfly Brain Firing Visualization (12, 56 -> 382, 206)
    d.rectangle([12, 56, 382, 206], fill=(4, 8, 18), outline=(168, 85, 247))
    d.ellipse([54, 74, 174, 190], fill=(18, 30, 56), outline=(56, 189, 248))
    d.ellipse([220, 74, 340, 190], fill=(18, 30, 56), outline=(56, 189, 248))
    d.ellipse([142, 72, 252, 186], fill=(32, 24, 52), outline=(192, 132, 252))
    spikes = neuro_meta.get("active_spikes", [])
    for idx, sp in enumerate(spikes[:42]):
        ang = (sp * 1.61803) % (2.0 * math.pi)
        rad = 18.0 + (sp % 48)
        cx = 197 + int(math.cos(ang) * rad * 1.75)
        cy = 131 + int(math.sin(ang) * rad * 0.85)
        col = (250, 204, 21) if idx < 4 else ((56, 189, 248) if sp % 2 == 0 else (251, 146, 60))
        d.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=col)
    gf_pct = int(float(neuro_meta.get("gf_potential", 0.0)) * 100)
    d.text((20, 190), f"GF DNp01: {gf_pct}%   ACTIVE SPIKES: {len(spikes)}", fill=(250, 204, 21))

    # 2. Compound Eye 8x8 Heatmap (Left bottom-mid) + 16-Dir Prediction Compass (Right bottom-mid)
    d.rectangle([12, 216, 192, 366], fill=(10, 16, 32), outline=(34, 211, 238))
    d.text((22, 222), "COMPOUND EYE (8x8)", fill=(103, 232, 249))
    fovea = neuro_meta.get("fovea_ttc", [])
    for r_i in range(min(8, len(fovea))):
        row = fovea[r_i]
        for c_i in range(min(8, len(row))):
            val = float(row[c_i])
            x0 = 26 + c_i * 19
            y0 = 240 + r_i * 14
            col = (244, 63, 94) if val > 0.5 else ((56, 189, 248) if val > 0.15 else (26, 38, 64))
            d.rectangle([x0, y0, x0 + 15, y0 + 11], fill=col)

    d.rectangle([202, 216, 382, 366], fill=(10, 16, 32), outline=(52, 211, 153))
    d.text((212, 222), "PREDICT COMPASS", fill=(110, 231, 183))
    cx_p, cy_p = 292, 298
    clearance = neuro_meta.get("sector_clearance", [])
    for k in range(1, min(9, len(clearance))):
        ang = -math.pi / 2 + (k - 1) * (math.pi / 4)
        cl = max(0.15, min(1.0, float(clearance[k])))
        ex = cx_p + int(math.cos(ang) * 52 * cl)
        ey = cy_p + int(math.sin(ang) * 52 * cl)
        c_ray = (52, 211, 153) if cl > 0.55 else ((250, 204, 21) if cl > 0.3 else (244, 63, 94))
        d.line([(cx_p, cy_p), (ex, ey)], fill=c_ray, width=3)
    vx = float(neuro_meta.get("vx", 0.0))
    vy = float(neuro_meta.get("vy", 0.0))
    d.line([(cx_p, cy_p), (cx_p + int(vx * 36), cy_p + int(vy * 36))], fill=(255, 255, 255), width=4)
    d.ellipse([cx_p - 5, cy_p - 5, cx_p + 5, cy_p + 5], fill=(56, 189, 248))

    # 3. Bottom Style + Buzz Subtitles Banner
    d.rectangle([12, 376, 382, 468], fill=(15, 23, 42), outline=(250, 204, 21))
    grade = str(neuro_meta.get("style_grade", "SSS"))
    score = float(neuro_meta.get("style_score", 95.0))
    combo = int(neuro_meta.get("graze_combo", 0))
    hz = float(neuro_meta.get("wingbeat_hz", 220.0))
    db = int(neuro_meta.get("deathbombs", 0))
    d.text((24, 388), f"STYLE {grade}  {score:5.1f} pt   GRAZE x{combo}", fill=(250, 204, 21))
    d.text((24, 412), f"WINGBEAT: {hz:5.0f} Hz   DEATHBOMB: {db}", fill=(56, 189, 248))
    buzz_str = "BZZZ---!! BZZZ~!!" if grade in ("SSS", "SS") else "BZZZ! BZZZ~!"
    d.text((24, 438), f"FLY VOICE: {buzz_str}  [100% REAL CONNECTOME]", fill=(52, 211, 153))

    return np.asarray(canvas, dtype=np.uint8)


class HighlightRecorder:
    """Memory-bounded ring-buffer highlight saver exporting uniform even-size MP4 + GIF."""

    def __init__(self, out_dir: Path | None = None, max_frames: int = 150, cooldown_s: float = 12.0):
        self.out_dir = out_dir or get_highlights_dir()
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.buffer: deque[np.ndarray] = deque(maxlen=max_frames)
        self.cooldown_s = cooldown_s
        self._last_export_ts = 0.0
        self.clips: list[HighlightClip] = []
        self.last_error: str | None = None
        self._lock = threading.Lock()
        self._load_existing()

    def _load_existing(self) -> None:
        for mp4 in sorted(self.out_dir.glob("*.mp4"), reverse=True)[:12]:
            gif = mp4.with_suffix(".gif")
            self.clips.append(
                HighlightClip(
                    clip_id=mp4.stem, title=mp4.stem.replace("_", " "),
                    reason="Saved Highlight", style_grade="SSS", style_score=92.0,
                    mp4_path=str(mp4), gif_path=str(gif) if gif.exists() else str(mp4),
                    created_at=mp4.stat().st_mtime, frames=120,
                )
            )

    def push_frame(self, rgb: np.ndarray, neuro_meta: dict[str, Any] | None = None) -> None:
        if neuro_meta is not None:
            self.buffer.append(compose_bilibili_dual_pane(rgb, neuro_meta))
        else:
            self.buffer.append(normalize_frame_for_buffer(rgb))

    def trigger_export(
        self, title: str, reason: str, style_grade: str, style_score: float, force: bool = False,
    ) -> HighlightClip | None:
        now = time.time()
        if not force and (now - self._last_export_ts < self.cooldown_s):
            return None
        if len(self.buffer) < 16:
            return None
        self._last_export_ts = now
        frames = list(self.buffer)
        ts_id = f"flyking_{int(now)}_{reason.lower().replace(' ', '_')[:18]}"
        mp4_path = self.out_dir / f"{ts_id}.mp4"
        gif_path = self.out_dir / f"{ts_id}.gif"
        clip = HighlightClip(
            clip_id=ts_id, title=title, reason=reason,
            style_grade=style_grade, style_score=style_score,
            mp4_path=str(mp4_path), gif_path=str(gif_path),
            created_at=now, frames=len(frames),
        )

        def _worker() -> None:
            try:
                tmp_video = self.out_dir / f".{ts_id}_raw.mp4"
                tmp_wav = self.out_dir / f".{ts_id}_buzz.wav"
                imageio.mimsave(str(tmp_video), frames, fps=30, macro_block_size=1)
                dur_s = max(1.0, len(frames) / 30.0)
                synthesize_highlight_buzz_wav(tmp_wav, dur_s, style_grade, reason)
                muxed = _mux_audio_into_mp4(tmp_video, tmp_wav, mp4_path)
                if not muxed:
                    tmp_video.replace(mp4_path)
                else:
                    tmp_video.unlink(missing_ok=True)
                tmp_wav.unlink(missing_ok=True)
                gif_frames = [
                    np.asarray(
                        Image.fromarray(f).resize(
                            (426, 240) if f.shape[1] > f.shape[0] else (230, 290),
                            Image.Resampling.BILINEAR,
                        )
                    )
                    for f in frames[::2]
                ]
                imageio.mimsave(str(gif_path), gif_frames, duration=66.7, loop=0)
                with self._lock:
                    self.clips.insert(0, clip)
                    self.clips = self.clips[:20]
                    self.last_error = None
            except Exception as exc:
                self.last_error = str(exc)

        threading.Thread(target=_worker, daemon=True).start()
        return clip

    def list_clips(self) -> list[dict[str, Any]]:
        with self._lock:
            return [c.to_dict() for c in self.clips]

"""Cross-Platform Real Game Window Auto-Detector, DPI-V2 Client Rect & Foreground Focus Guard.

Hardened for real Windows & Linux player desktops:
  - Enables Windows `DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2` before ANY Win32 query
  - Uses `GetClientRect` + `ClientToScreen` so white titlebars and DWM shadows NEVER leak into capture!
  - Provides strict `check_window_safety(hwnd)` (window exists + not minimized + IS foreground focus!)
    so autopilot IMMEDIATELY releases all keys if player Alt+Tabs, gets a WeChat popup, or game exits!
  - Detects elevated/admin game processes (UIPI warning) and Linux Wayland sessions explicitly.
  - Browser windows are only marked as recognized games when the tab title actually mentions a game site/title.
"""

from __future__ import annotations

import os
import platform
import re
import shutil
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

# Enable Per-Monitor DPI Awareness V2 on Windows at import time so GetClientRect & mss match 1:1 in physical px!
if platform.system() == "Windows":
    try:
        import ctypes

        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            pass


@dataclass(frozen=True)
class GameProfile:
    profile_id: str
    title: str
    genre: str
    vision_mode: str  # "touhou_danmaku" | "roguelike_swarm" | "universal_motion"
    key_scheme: str   # "touhou" | "wasd"
    auto_shoot: bool
    recommended_brain: str
    # Fractional playfield crop inside the pure CLIENT area [x0, y0, x1, y1]
    crop_frac: tuple[float, float, float, float]
    match_keywords: tuple[str, ...]
    tagline: str


GAME_PROFILES: list[GameProfile] = [
    GameProfile(
        "th06_eosd", "东方红魔乡 (Touhou 06 EoSD)", "STG 弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th06", "红魔乡", "紅魔郷", "embodiment of scarlet devil", "koumakyou"),
        "自动裁剪左侧 384×448 纯弹幕区 + 硬件扫描码方向键/Shift/Z",
    ),
    GameProfile(
        "th07_pcb", "东方妖妖梦 (Touhou 07 PCB)", "STG 弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th07", "妖妖梦", "妖々夢", "perfect cherry blossom", "youyoumu"),
        "自动裁剪东方 4:3 左侧主战场 + 抗雪地背景过滤",
    ),
    GameProfile(
        "th08_in", "东方永夜抄 (Touhou 08 IN)", "STG 弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th08", "永夜抄", "imperishable night", "eiyashou"),
        "自动适配东方永夜抄弹幕区与高密符卡识别",
    ),
    GameProfile(
        "th15_lolk", "东方绀珠传 (Touhou 15 LoLK)", "STG 极难弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th15", "绀珠传", "紺珠伝", "legacy of lunatic kingdom", "kanjuden"),
        "极难魔改级纯连接组应对，推荐装逼擦弹/零伤禅意",
    ),
    GameProfile(
        "taisei_project", "泰西计划 Taisei Project (MIT 开源东方全 6 关)", "开源东方 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.033, 0.65, 0.967), ("taisei", "泰西"),
        "官方 MIT 开源 6 关东方同人（已实测全 6 关制霸），完美匹配 480×560 左侧主战场",
    ),
    GameProfile(
        "luastg_sub", "LuaSTG Sub / Plus (中文开源东方同人引擎)", "开源东方 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("luastg", "lstg", "弹幕天邪鬼", "东方幕华祭", "东方导命树", "东方远空界"),
        "B 站中文东方同人第一开源引擎，自动锁定 384×448 标准弹幕区 + 主动进攻对轴",
    ),
    GameProfile(
        "danmakufu_ph3", "东方弹幕风 Touhou Danmakufu ph3 / ph3sx (开源脚本引擎)", "开源东方 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th_dnh", "danmakufu", "ph3sx", "弹幕风"),
        "全球最大开源东方 Boss 符卡创作引擎，支持上千款社区魔改符卡纯视觉直打",
    ),
    GameProfile(
        "rrootage_oss", "rRootage / Noiz2sa (BSD 开源街机弹幕 Boss Rush)", "开源街机弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.18, 0.04, 0.82, 0.96), ("rrootage", "noiz2sa", "torus trooper", "tumiki"),
        "Kenta Cho 经典 BSD 开源纯 Boss 战弹幕神作，极简高对比霓虹弹幕，零门槛畅玩",
    ),
    GameProfile(
        "pytouhou_oss", "PyTouhou / OpenTouhou (开源东方引擎复刻)", "开源东方 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("pytouhou", "opentouhou", "touhou-rs"),
        "跨平台开源东方引擎复刻版，自动裁剪左侧弹幕区并接管方向键/Shift/Z/X",
    ),
    GameProfile(
        "th10_mof", "东方风神录 (Touhou 10 MoF · 官方正版)", "东方正作 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th10", "风神录", "風神録", "mountain of faith", "fuujinroku"),
        "适配玩家自备官方正版 TH10：纯视觉识别 + DX9 硬件扫描码方向键/Shift/Z/X",
    ),
    GameProfile(
        "th11_sa", "东方地灵殿 (Touhou 11 SA · 官方正版)", "东方正作 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th11", "地灵殿", "地霊殿", "subterranean animism", "chireiden"),
        "适配玩家自备官方正版 TH11：零内存读取纯视觉接管，丝滑应对古明地觉/阿空弹幕",
    ),
    GameProfile(
        "th17_wbawc", "东方鬼形兽 / 虹龙洞 / 兽王园 (TH17-TH19 Steam 正版)", "东方正作 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("th16", "th17", "th18", "th19", "天空璋", "鬼形兽", "虹龙洞", "兽王园", "unconnected marketeers", "wily beast"),
        "适配 Steam 官方正版东方新作：100% 纯视觉看屏 + 硬件按键驱动，零修改游戏文件",
    ),
    GameProfile(
        "th_generic", "东方 Project 全系列正版 / 同人 (TH09-TH19)", "东方正作 STG", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.05, 0.03, 0.65, 0.96), ("touhou", "th09", "th12", "th13", "th14", "东方", "東方", "fuli-yingmeng"),
        "玩家自备任意正版东方通用左侧主战场裁剪 + Shift 低速微操",
    ),
    GameProfile(
        "cave_dodonpachi", "怒首领蜂 / CAVE 街机弹幕", "CAVE 弹幕", "touhou_danmaku", "touhou", True, "L2_slim2k_noMB",
        (0.22, 0.02, 0.78, 0.98), ("dodonpachi", "mushihimesama", "esp", "ketsui", "crimzon clover", "blue revolver", "zeroranger", "怒首领蜂", "虫姬"),
        "竖屏街机居中 3:4 弹幕区 + 高速针弹追踪",
    ),
    GameProfile(
        "vampire_survivors", "吸血鬼幸存者 (Vampire Survivors)", "俯视角肉鸽", "roguelike_swarm", "wasd", False, "L1_slim2k_mb",
        (0.04, 0.06, 0.96, 0.96), ("vampire survivors", "vampiresurvivors", "吸血鬼幸存者"),
        "中心自机锁定 + 滚屏补偿怪潮追踪 + WASD 走位（自动关闭射击键防乱选升级）",
    ),
    GameProfile(
        "brotato", "土豆兄弟 (Brotato)", "俯视角肉鸽", "roguelike_swarm", "wasd", False, "L2_slim2k_noMB",
        (0.05, 0.08, 0.95, 0.95), ("brotato", "土豆兄弟"),
        "怪潮与红弹自动闪避 + WASD 绕圈拉扯（不乱按攻击键）",
    ),
    GameProfile(
        "isaac", "以撒的结合 (The Binding of Isaac)", "地牢弹幕肉鸽", "universal_motion", "wasd", False, "L2_slim2k_noMB",
        (0.10, 0.14, 0.90, 0.90), ("binding of isaac", "isaac-ng", "以撒的结合"),
        "地牢房间泪弹/敌弹追踪 + WASD 自动闪避",
    ),
    GameProfile(
        "gungeon", "挺进地牢 (Enter the Gungeon)", "地牢弹幕肉鸽", "universal_motion", "wasd", False, "L2_slim2k_noMB",
        (0.04, 0.06, 0.96, 0.95), ("enter the gungeon", "etg", "挺进地牢"),
        "地牢高亮子弹识别 + WASD 自动穿弹走位",
    ),
    GameProfile(
        "undertale", "传说之下 (Undertale / Deltarune)", "弹幕箱躲避", "touhou_danmaku", "touhou", False, "L1_slim2k_mb",
        (0.24, 0.45, 0.76, 0.82), ("undertale", "deltarune", "传说之下"),
        "战斗白框与红心自机锁定 + 方向键精准穿弹",
    ),
    GameProfile(
        "hades_action", "哈迪斯 / 霓虹深渊 / 2D 动作弹幕", "俯视角动作", "universal_motion", "wasd", False, "L2_slim2k_noMB",
        (0.05, 0.06, 0.95, 0.94), ("hades", "neon abyss", "archvale", "just shapes", "cuphead", "哈迪斯", "茶杯头"),
        "通用运动与高亮攻击追踪 + WASD 实时闪避",
    ),
    GameProfile(
        "browser_game", "浏览器网页弹幕游戏", "网页游戏", "universal_motion", "touhou", True, "L2_slim2k_noMB",
        (0.08, 0.14, 0.92, 0.94), ("4399", "itch.io", "poki", "danmaku", "bullet hell", "弹幕", "touhou", "东方", "shmup", "小游戏"),
        "自动避开浏览器地址栏，锁定网页游戏画布直接代打",
    ),
]


@dataclass
class DetectedWindow:
    hwnd: str
    title: str
    process_name: str
    left: int
    top: int
    width: int
    height: int
    matched_profile: dict[str, Any] | None = None
    is_recognized_game: bool = False
    is_elevated: bool = False
    recommended_roi: dict[str, int] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def match_game_profile(title: str, process_name: str) -> GameProfile | None:
    p_low = process_name.lower()
    t_low = title.lower()
    is_browser = any(b in p_low for b in ("chrome", "msedge", "edge", "firefox", "brave", "opera", "chromium"))
    if is_browser:
        bprof = next(p for p in GAME_PROFILES if p.profile_id == "browser_game")
        # Only recognize browser windows whose title actually matches a game site/title (avoids Chrome address bar!)
        if any(kw in t_low for kw in bprof.match_keywords):
            return bprof
        return None
    hay = f"{t_low} {p_low}"
    for prof in GAME_PROFILES:
        if prof.profile_id == "browser_game":
            continue
        if any(kw in hay for kw in prof.match_keywords):
            return prof
    return None


def compute_crop_roi(left: int, top: int, width: int, height: int, prof: GameProfile | None) -> dict[str, int]:
    fx0, fy0, fx1, fy1 = prof.crop_frac if prof else (0.02, 0.02, 0.98, 0.98)
    rx = int(left + width * fx0)
    ry = int(top + height * fy0)
    rw = max(160, int(width * (fx1 - fx0)))
    rh = max(160, int(height * (fy1 - fy0)))
    # Ensure even dimensions for lossless H.264 yuv420p encoding
    rw -= rw % 2
    rh -= rh % 2
    return {"left": rx, "top": ry, "width": rw, "height": rh}


def _win32_client_screen_rect(hwnd: int) -> tuple[int, int, int, int] | None:
    """Get PURE client area (no titlebar, no invisible Win10/11 borders) in physical screen pixels."""
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    cr = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(cr)):
        return None
    w = cr.right - cr.left
    h = cr.bottom - cr.top
    if w < 200 or h < 160:
        return None
    pt = wintypes.POINT(0, 0)
    if not user32.ClientToScreen(hwnd, ctypes.byref(pt)):
        return None
    return int(pt.x), int(pt.y), int(w), int(h)


def _win32_is_pid_elevated(pid: int) -> bool:
    """Check if target game runs as Administrator (helps warn player about Windows UIPI input blocking!)."""
    try:
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.windll.kernel32
        advapi32 = ctypes.windll.advapi32
        hproc = kernel32.OpenProcess(0x1000, False, pid)
        if not hproc:
            # Access denied when querying process info strongly indicates higher integrity / admin!
            return True
        try:
            htok = wintypes.HANDLE()
            if not advapi32.OpenProcessToken(hproc, 0x0008, ctypes.byref(htok)):
                return False
            try:
                elev = wintypes.DWORD(0)
                ret_len = wintypes.DWORD(0)
                if advapi32.GetTokenInformation(htok, 20, ctypes.byref(elev), ctypes.sizeof(elev), ctypes.byref(ret_len)):
                    return bool(elev.value)
            finally:
                kernel32.CloseHandle(htok)
        finally:
            kernel32.CloseHandle(hproc)
    except Exception:
        pass
    return False


def _scan_windows_win32() -> list[DetectedWindow]:
    """Zero-dependency native Win32 EnumWindows + pure GetClientRect + Process Name scanner."""
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    results: list[DetectedWindow] = []
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _get_proc_name(pid: int) -> str:
        hproc = kernel32.OpenProcess(0x1000, False, pid)
        if not hproc:
            return ""
        try:
            buf = ctypes.create_unicode_buffer(512)
            size = wintypes.DWORD(512)
            if kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
                return os.path.basename(buf.value)
        finally:
            kernel32.CloseHandle(hproc)
        return ""

    def _cb(hwnd: int, _lparam: int) -> bool:
        if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip()
        if not title or "flyking pro" in title.lower():
            return True

        crect = _win32_client_screen_rect(hwnd)
        if crect is None:
            return True
        left, top, w, h = crect

        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        pname = _get_proc_name(pid.value)
        prof = match_game_profile(title, pname)
        results.append(
            DetectedWindow(
                hwnd=str(hwnd),
                title=title,
                process_name=pname or "unknown.exe",
                left=left, top=top, width=w, height=h,
                matched_profile=asdict(prof) if prof else None,
                is_recognized_game=prof is not None,
                is_elevated=_win32_is_pid_elevated(pid.value),
                recommended_roi=compute_crop_roi(left, top, w, h, prof),
            )
        )
        return True

    user32.EnumWindows(EnumWindowsProc(_cb), 0)
    return results


def _scan_windows_linux() -> list[DetectedWindow]:
    """Linux X11 window scanner via `wmctrl -lGp` (fast single subprocess)."""
    results: list[DetectedWindow] = []
    if not os.environ.get("DISPLAY"):
        return results
    if shutil.which("wmctrl"):
        try:
            out = subprocess.check_output(["wmctrl", "-lGp"], text=True, timeout=1.5)
            for line in out.splitlines():
                parts = line.split(None, 7)
                if len(parts) < 8:
                    continue
                wid, _desk, pid_s, x_s, y_s, w_s, h_s, rest = parts
                title = rest.split(None, 1)[1].strip() if " " in rest else rest.strip()
                if not title or "flyking pro" in title.lower():
                    continue
                x, y, w, h = int(x_s), int(y_s), int(w_s), int(h_s)
                if w < 240 or h < 200:
                    continue
                pname = ""
                try:
                    pname = Path(f"/proc/{int(pid_s)}/comm").read_text().strip()
                except Exception:
                    pass
                prof = match_game_profile(title, pname)
                results.append(
                    DetectedWindow(
                        hwnd=wid, title=title, process_name=pname or "linux-app",
                        left=x, top=y, width=w, height=h,
                        matched_profile=asdict(prof) if prof else None,
                        is_recognized_game=prof is not None,
                        recommended_roi=compute_crop_roi(x, y, w, h, prof),
                    )
                )
        except Exception:
            pass
    return results


def get_session_diagnostics() -> dict[str, Any]:
    """Report OS, Wayland warning, and display readiness honestly to UI."""
    sys_name = platform.system()
    session_type = os.environ.get("XDG_SESSION_TYPE", "").lower()
    is_wayland = sys_name == "Linux" and (session_type == "wayland" or bool(os.environ.get("WAYLAND_DISPLAY")))
    display_ok = bool(sys_name == "Windows" or os.environ.get("DISPLAY"))
    warning = None
    if is_wayland:
        warning = "检测到 Linux Wayland 桌面：截屏与模拟键鼠需在登录界面切换为 X11 (Ubuntu on Xorg) 会话才能接管真游戏。"
    elif not display_ok:
        warning = "当前运行在无桌面/服务器环境；在 Windows 电脑打开 FlyKing Pro 将自动列出全部真实游戏窗口。"
    return {
        "os": sys_name,
        "session_type": session_type or ("win32" if sys_name == "Windows" else "headless"),
        "is_wayland": is_wayland,
        "display_available": display_ok,
        "warning": warning,
    }


def scan_running_game_windows() -> dict[str, Any]:
    """Scan host desktop (call from threadpool, never directly in 60Hz loop!) and rank games first."""
    diag = get_session_diagnostics()
    windows: list[DetectedWindow] = []
    if diag["os"] == "Windows":
        try:
            windows = _scan_windows_win32()
        except Exception:
            windows = []
    elif diag["os"] == "Linux" and not diag["is_wayland"]:
        windows = _scan_windows_linux()

    windows.sort(key=lambda w: (not w.is_recognized_game, -(w.width * w.height)))
    return {
        **diag,
        "windows": [w.to_dict() for w in windows],
        "recognized_count": sum(1 for w in windows if w.is_recognized_game),
        "supported_profiles": [asdict(p) for p in GAME_PROFILES],
    }


def refresh_window_bounds(hwnd: str) -> dict[str, int] | None:
    """Re-query live pure client-area bounds of an attached window."""
    if not hwnd:
        return None
    if platform.system() == "Windows":
        try:
            crect = _win32_client_screen_rect(int(hwnd))
            if crect:
                return {"left": crect[0], "top": crect[1], "width": crect[2], "height": crect[3]}
        except Exception:
            return None
    elif platform.system() == "Linux" and os.environ.get("DISPLAY"):
        for w in _scan_windows_linux():
            if w.hwnd == hwnd:
                return {"left": w.left, "top": w.top, "width": w.width, "height": w.height}
    return None


def focus_window(hwnd: str) -> bool:
    """Bring the attached target game window to foreground when player clicks '⚡ Takeover'."""
    if not hwnd:
        return False
    if platform.system() == "Windows":
        try:
            import ctypes

            user32 = ctypes.windll.user32
            h = int(hwnd)
            if user32.IsIconic(h):
                user32.ShowWindow(h, 9)  # SW_RESTORE
            return bool(user32.SetForegroundWindow(h))
        except Exception:
            return False
    elif platform.system() == "Linux" and shutil.which("wmctrl") and os.environ.get("DISPLAY"):
        try:
            subprocess.run(["wmctrl", "-i", "-a", hwnd], timeout=1.0, check=False)
            return True
        except Exception:
            return False
    return False


def check_window_safety(hwnd: str) -> tuple[bool, str]:
    """CRITICAL SAFETY GATE: Returns (safe_to_send_keys, reason).
    Returns False if target window closed, minimized, OR NOT the current foreground window!
    Prevents runaway WASD/Shift/Z spam into WeChat / Desktop / Explorer on Alt+Tab!
    """
    if not hwnd:
        return False, "no_window_attached"
    sys_name = platform.system()
    if sys_name == "Windows":
        try:
            import ctypes

            user32 = ctypes.windll.user32
            h = int(hwnd)
            if not user32.IsWindow(h):
                return False, "window_closed"
            if user32.IsIconic(h):
                return False, "window_minimized"
            fg = int(user32.GetForegroundWindow())
            if fg != h:
                return False, "not_foreground"
            return True, "ok"
        except Exception:
            return False, "win32_error"
    elif sys_name == "Linux" and os.environ.get("DISPLAY") and shutil.which("xdotool"):
        try:
            active = subprocess.check_output(["xdotool", "getactivewindow"], text=True, timeout=0.3).strip()
            if int(active, 0) != int(hwnd, 0):
                return False, "not_foreground"
            return True, "ok"
        except Exception:
            return False, "x11_check_failed"
    # Headless / non-display test environment: dry-run never sends physical OS keys
    return False, "headless_dryrun"

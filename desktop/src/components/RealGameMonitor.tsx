import React, { useCallback, useEffect, useRef, useState } from "react";
import { StatusPayload, TelemetryPacket } from "../types/flyking";
import {
  AlertTriangle,
  Crosshair,
  Gamepad2,
  Keyboard,
  MonitorCheck,
  Radar,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";

interface DetectedWindow {
  hwnd: string;
  title: string;
  process_name: string;
  left: number;
  top: number;
  width: number;
  height: number;
  is_recognized_game: boolean;
  is_elevated?: boolean;
  matched_profile?: {
    profile_id: string;
    title: string;
    genre: string;
    vision_mode: string;
    key_scheme: string;
    auto_shoot?: boolean;
    recommended_brain: string;
    tagline: string;
  } | null;
  recommended_roi?: { left: number; top: number; width: number; height: number } | null;
}

interface ScanResult {
  os: string;
  display_available: boolean;
  is_wayland?: boolean;
  warning?: string | null;
  windows: DetectedWindow[];
  recognized_count: number;
  supported_profiles: Array<{
    profile_id: string;
    title: string;
    genre: string;
    vision_mode: string;
    key_scheme: string;
    tagline: string;
  }>;
}

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  telemetry: TelemetryPacket | null;
  status: StatusPayload | null;
  onApi: (path: string, body?: Record<string, unknown>) => Promise<void>;
  onSwitchSandbox: () => void;
}

export const RealGameMonitor: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  telemetry,
  status,
  onApi,
  onSwitchSandbox,
}) => {
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [canvasTool, setCanvasTool] = useState<"lock_player" | "drag_roi">("lock_player");
  const [dragBox, setDragBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [showKeyEditor, setShowKeyEditor] = useState(false);
  const [showDebugBoxes, setShowDebugBoxes] = useState(false);
  const [flyEyePov, setFlyEyePov] = useState(false);
  const [predictHalo, setPredictHalo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const runScan = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch(`${backendBase}/api/games/scan`, { headers: apiHeaders() });
      if (res.ok) {
        const data: ScanResult = await res.json();
        setScan(data);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setScanning(false);
    }
  }, [backendBase, apiHeaders]);

  useEffect(() => {
    runScan();
    const timer = window.setInterval(runScan, 6000);
    return () => window.clearInterval(timer);
  }, [runScan]);

  // Backpressure-safe JPEG frame fetcher: schedules next frame ONLY AFTER previous finishes!
  useEffect(() => {
    if (!telemetry?.capture_live) return;
    let alive = true;
    let timer: number | null = null;
    const tok = window.flykingElectron?.apiToken ? `&token=${encodeURIComponent(window.flykingElectron.apiToken)}` : "";

    const pullNext = () => {
      if (!alive) return;
      const img = new Image();
      img.onload = () => {
        if (!alive) return;
        imgRef.current = img;
        timer = window.setTimeout(pullNext, 80);
      };
      img.onerror = () => {
        if (!alive) return;
        timer = window.setTimeout(pullNext, 250);
      };
      img.src = `${backendBase}/api/vision/frame.jpg?t=${Date.now()}${tok}`;
    };
    pullNext();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [backendBase, telemetry?.capture_live]);

  // Render live captured frame + AI hazard boxes + drag-ROI rectangle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#050914";
    ctx.fillRect(0, 0, w, h);

    if (imgRef.current && telemetry.capture_live) {
      ctx.drawImage(imgRef.current, 0, 0, w, h);
    }

    const sx = w / (telemetry.stage.arena_w || 460);
    const sy = h / (telemetry.stage.arena_h || 580);
    const px = telemetry.fly.px * sx;
    const py = telemetry.fly.py * sy;
    const bx = telemetry.fly.bx * sx;
    const by = telemetry.fly.by * sy;

    // Keep player's real game preview 100% pure & unedited unless debug boxes / halo are explicitly toggled on!
    if (showDebugBoxes) {
      for (const b of telemetry.bullets) {
        const x = b[0] * sx;
        const y = b[1] * sy;
        const r = Math.max(5, b[2] * sx + 3);
        ctx.strokeStyle = "rgba(34, 211, 238, 0.85)";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - r, y - r, r * 2, r * 2);
        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (telemetry.capture_live && (showDebugBoxes || predictHalo)) {
      if (showDebugBoxes) {
        ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
        ctx.lineWidth = 1.8;
        ctx.strokeRect(bx - 22, by - 22, 44, 44);
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 10px monospace";
        ctx.fillText("BOSS", bx - 14, by - 26);

        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.moveTo(px - 20, py);
        ctx.lineTo(px + 20, py);
        ctx.moveTo(px, py - 20);
        ctx.lineTo(px, py + 20);
        ctx.stroke();
        ctx.fillStyle = "#34d399";
        ctx.fillText("主角", px - 12, py + 26);
      }

      if (predictHalo && telemetry.neuro.sector_clearance?.length >= 9) {
        const sc = telemetry.neuro.sector_clearance;
        for (let k = 1; k <= 8; k++) {
          const ang = -Math.PI / 2 + (k - 1) * (Math.PI / 4);
          const cl = Math.max(0.12, Math.min(1.0, sc[k] ?? 0.5));
          const len = 18 + cl * 26;
          ctx.strokeStyle =
            cl > 0.62 ? "rgba(52, 211, 153, 0.7)" : cl > 0.32 ? "rgba(250, 204, 21, 0.65)" : "rgba(244, 63, 94, 0.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(ang) * 14, py + Math.sin(ang) * 14);
          ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
    }

    // Optional Hexagonal Ommatidia Compound-Eye POV overlay on player's REAL game!
    if (flyEyePov) {
      ctx.save();
      ctx.strokeStyle = "rgba(244, 63, 94, 0.28)";
      ctx.lineWidth = 0.85;
      const r = 13;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let col = 0; col * dx < w + r; col++) {
        for (let row = 0; row * dy < h + r; row++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 1 ? dy * 0.5 : 0);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI / 3) * k;
            const vx = cx + r * Math.cos(ang);
            const vy = cy + r * Math.sin(ang);
            if (k === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(190, 24, 93, 0.32)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // WeChat-style drag-box ROI selection overlay
    if (dragBox) {
      const rx = Math.min(dragBox.x0, dragBox.x1) * w;
      const ry = Math.min(dragBox.y0, dragBox.y1) * h;
      const rw = Math.abs(dragBox.x1 - dragBox.x0) * w;
      const rh = Math.abs(dragBox.y1 - dragBox.y0) * h;
      ctx.fillStyle = "rgba(34, 211, 238, 0.16)";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
    }
  }, [telemetry, dragBox, flyEyePov, predictHalo, showDebugBoxes]);

  const handleAttachWindow = async (win: DetectedWindow, startAuto: boolean) => {
    const prof = win.matched_profile;
    const roi = win.recommended_roi ?? { left: win.left, top: win.top, width: win.width, height: win.height };
    await onApi("/api/games/attach", {
      hwnd: win.hwnd,
      title: prof ? `${prof.title} (${win.title})` : win.title,
      profile_id: prof?.profile_id ?? "",
      left: roi.left, top: roi.top, width: roi.width, height: roi.height,
      win_left: win.left, win_top: win.top, win_width: win.width, win_height: win.height,
      vision_mode: prof?.vision_mode ?? "universal_motion",
      key_scheme: prof?.key_scheme ?? "touhou",
      auto_shoot: prof?.auto_shoot ?? true,
      is_elevated: Boolean(win.is_elevated),
      send_inputs: true,
      start_autopilot: startAuto,
    });
    if (window.flykingElectron) {
      await window.flykingElectron.snapOverlayToBounds({
        left: win.left, top: win.top, width: win.width, height: win.height,
      });
    }
  };

  const getNormPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onCanvasMouseDown = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!telemetry?.capture_live) return;
    const { nx, ny } = getNormPos(e);
    if (canvasTool === "drag_roi") {
      setDragBox({ x0: nx, y0: ny, x1: nx, y1: ny });
    } else {
      await onApi("/api/games/lock_player", { norm_x: nx, norm_y: ny });
      setNotice("已锁定你点击的主角颜色！如果点偏了可随时点「重置锁色」~");
      setTimeout(() => setNotice(null), 3500);
    }
  };

  const onCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragBox) return;
    const { nx, ny } = getNormPos(e);
    setDragBox({ ...dragBox, x1: nx, y1: ny });
  };

  const onCanvasMouseUp = async () => {
    if (!dragBox) return;
    const box = dragBox;
    setDragBox(null);
    if (Math.abs(box.x1 - box.x0) > 0.08 && Math.abs(box.y1 - box.y0) > 0.08) {
      await onApi("/api/games/drag_roi", { fx0: box.x0, fy0: box.y0, fx1: box.x1, fy1: box.y1 });
      setCanvasTool("lock_player");
      setNotice("✂️ 已按你鼠标拉的框精准裁剪游戏战区！");
      setTimeout(() => setNotice(null), 3500);
    }
  };

  const attached = status?.attached_game;
  const captureLive = Boolean(telemetry?.capture_live ?? attached?.capture_live);
  const keys = telemetry?.keys_held ?? {};
  const lockedRgb = attached?.locked_player_rgb;
  const km = attached?.custom_keymap ?? { up: "up", down: "down", left: "left", right: "right", focus: "shift", shoot: "z" };

  return (
    <div className="space-y-3">
      {/* 1. Auto-Detected Player Game Windows Panel */}
      <div className="glass-panel rounded-2xl p-3.5 border border-cyan-400/40 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-cyan-300 animate-spin" style={{ animationDuration: "4s" }} />
            <h2 className="text-sm font-black text-white">自动检测你电脑里的游戏</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/20 text-cyan-200 border border-cyan-400/35">
              {scan ? `${scan.windows.length} 个窗口 · ${scan.recognized_count} 款已识别` : "扫描中..."}
            </span>
          </div>
          <button
            onClick={runScan}
            disabled={scanning}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} /> 刷新扫描
          </button>
        </div>

        {/* Wayland / Admin UIPI / Fullscreen Helpful Alerts */}
        {scan?.is_wayland && (
          <div className="text-xs bg-amber-500/15 border border-amber-400/50 text-amber-200 rounded-xl px-3 py-2 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{scan.warning}</span>
          </div>
        )}
        {attached?.is_elevated && (
          <div className="text-xs bg-rose-500/15 border border-rose-400/50 text-rose-200 rounded-xl px-3 py-2 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>检测到该游戏以管理员权限运行！如果角色不动，请右键「以管理员身份运行」FlyKing Pro。</span>
          </div>
        )}

        {scan && scan.windows.length > 0 ? (
          <div className="space-y-2 max-h-44 overflow-y-auto cyber-scroll pr-1">
            {scan.windows.map((win) => (
              <div
                key={win.hwnd}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                  attached?.hwnd === win.hwnd
                    ? "bg-emerald-500/15 border-emerald-400"
                    : win.is_recognized_game
                    ? "bg-cyan-500/10 border-cyan-400/45"
                    : "bg-slate-950/75 border-slate-800"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-white truncate max-w-[230px]">
                      {win.matched_profile?.title ?? win.title}
                    </span>
                    {win.is_recognized_game && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                        已自动配好参数
                      </span>
                    )}
                    {win.is_elevated && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-400/20 text-amber-300">
                        需管理员运行
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    {win.process_name} · {win.width}×{win.height} ·{" "}
                    {win.matched_profile?.tagline ?? "支持鼠标拉框 + 点主角锁色"}
                  </div>
                </div>
                <button
                  onClick={() => handleAttachWindow(win, true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-black bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 hover:brightness-110 flex-shrink-0"
                >
                  ⚡ 接管代打
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2">
            <div className="flex items-start gap-2">
              <MonitorCheck className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-slate-200 leading-relaxed">
                <span className="font-bold text-cyan-300">
                  {scan?.display_available === false
                    ? "当前为无桌面演示环境（在 Windows 电脑打开将自动列出全部游戏窗口）："
                    : "还没检测到打开的游戏窗口！"}
                </span>{" "}
                请先打开你的游戏并在游戏设置里设为<span className="text-amber-300 font-bold">「窗口化 / 无边框窗口」</span>
                （独占全屏会挡住悬浮窗），这里会
                <span className="font-bold text-emerald-300">每 6 秒自动发现游戏并配好键位</span>！
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(scan?.supported_profiles ?? []).slice(0, 9).map((p) => (
                <span
                  key={p.profile_id}
                  className="px-2 py-0.5 rounded-md text-[10px] bg-slate-900 border border-slate-700/90 text-slate-300"
                >
                  🎮 {p.title.split(" (")[0]}
                </span>
              ))}
              <span className="px-2 py-0.5 rounded-md text-[10px] bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                + 任意其他 PC / 网页游戏
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Live Real-Game Vision Feed + WeChat Drag-Box ROI + Click-to-Lock Player */}
      <div className="relative rounded-2xl overflow-hidden border border-cyan-400/35 bg-slate-950 shadow-[0_0_40px_rgba(34,211,238,0.14)]">
        <canvas
          ref={canvasRef}
          width={460}
          height={400}
          onMouseDown={onCanvasMouseDown}
          onMouseMove={onCanvasMouseMove}
          onMouseUp={onCanvasMouseUp}
          onMouseLeave={onCanvasMouseUp}
          className={`block w-full h-auto ${captureLive ? "cursor-crosshair" : ""}`}
        />

        {!captureLive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-slate-950/78 backdrop-blur-[2px]">
            <img
              src="./art/mascot_flyking.jpg"
              alt="FlyKing Ready"
              className="w-20 h-20 rounded-2xl border-2 border-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.45)] mb-2.5"
            />
            <div className="text-sm font-black text-white">果蝇视觉引擎已待命 · 等待锁定你的游戏</div>
            <p className="mt-1 text-xs text-slate-300 max-w-sm leading-relaxed">
              打开《东方红魔乡》《吸血鬼幸存者》《以撒》《土豆兄弟》或网页游戏后点击上方「⚡ 接管代打」，这里将实时直播游戏画面并支持
              <span className="text-cyan-300 font-bold">鼠标拉框选区 + 点选主角锁色</span>！
            </p>
            <div className="mt-3.5 flex items-center gap-2.5 flex-wrap justify-center">
              <button
                onClick={runScan}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950"
              >
                <Target className="w-3.5 h-3.5" /> 扫描电脑上的游戏
              </button>
              <button
                onClick={onSwitchSandbox}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800/90 hover:bg-slate-700 text-pink-200 border border-pink-400/40"
              >
                <Gamepad2 className="w-3.5 h-3.5" /> 没开游戏？先去离线沙盒看演示
              </button>
            </div>
          </div>
        )}

        {/* Top Live Status + Foreground Safety Gate Pill */}
        <div className="absolute top-2 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-950/90 border border-cyan-400/40 text-cyan-200 truncate max-w-[260px]">
            {captureLive ? `📡 LIVE: ${attached?.window_title}` : "📡 真实游戏视觉监视器"}
          </span>
          <div className="flex items-center gap-1.5">
            {telemetry?.menu_paused && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/25 border border-amber-400/50 text-amber-200">
                ⏸️ 菜单静止已自动停火
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono border inline-flex items-center gap-1 ${
                telemetry?.focus_safe
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                  : "bg-slate-950/90 border-slate-700 text-slate-300"
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              {telemetry?.focus_safe ? "前台安全保护中" : "切出游戏自动停键"}
            </span>
          </div>
        </div>

        {/* Bottom Virtual Keys Telemetry */}
        {captureLive && (
          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
            <span className="px-2 py-0.5 rounded-md text-[10px] bg-slate-950/85 text-cyan-200 border border-slate-700">
              {canvasTool === "drag_roi" ? "✂️ 按住鼠标拖框选定弹幕区域" : "🖱️ 点一下你的角色即可锁定颜色"}
            </span>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {(["left", "up", "down", "right", "focus", "shoot"] as const).map((k) => (
                <span
                  key={k}
                  className={`px-1.5 py-0.5 rounded border ${
                    keys[k]
                      ? "bg-cyan-400 text-slate-950 border-cyan-300 font-black"
                      : "bg-slate-950/80 text-slate-500 border-slate-800"
                  }`}
                >
                  {k === "focus" ? "LOW" : k === "shoot" ? "ATK" : k[0].toUpperCase()}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tool Strip: Drag-ROI + Click-Lock + Color Preview + Custom Keymap */}
      <div className="glass-panel rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCanvasTool("drag_roi")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                canvasTool === "drag_roi"
                  ? "bg-cyan-400 text-slate-950 border-cyan-300"
                  : "bg-slate-900 border-slate-700 text-slate-200 hover:border-cyan-400/50"
              }`}
            >
              <Scissors className="w-3.5 h-3.5" /> 鼠标拉框选区
            </button>
            <button
              onClick={() => setCanvasTool("lock_player")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                canvasTool === "lock_player"
                  ? "bg-pink-500/30 text-pink-100 border-pink-400"
                  : "bg-slate-900 border-slate-700 text-slate-200"
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" /> 点选锁主角
            </button>
            {lockedRgb && (
              <button
                onClick={() => onApi("/api/games/clear_player_lock", {})}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              >
                <span
                  className="w-3 h-3 rounded-full border border-white/60"
                  style={{ backgroundColor: `rgb(${lockedRgb[0]},${lockedRgb[1]},${lockedRgb[2]})` }}
                />
                <RotateCcw className="w-3 h-3" /> 重置锁色
              </button>
            )}
            <button
              onClick={() => setShowDebugBoxes((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                showDebugBoxes
                  ? "bg-cyan-500/25 text-cyan-100 border-cyan-400"
                  : "bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/50"
              }`}
              title="默认关闭，仅在排查识别框时开启（绝不改动原游戏画面）"
            >
              🔍 识别调试框
            </button>
            <button
              onClick={() => setPredictHalo((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                predictHalo
                  ? "bg-emerald-500/25 text-emerald-100 border-emerald-400"
                  : "bg-slate-900 border-slate-700 text-slate-200 hover:border-emerald-400/50"
              }`}
              title="在主角周围叠加 8 方向安全通道与下一帧预测落点"
            >
              🧭 预测光环
            </button>
            <button
              onClick={() => setFlyEyePov((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                flyEyePov
                  ? "bg-rose-500/30 text-rose-100 border-rose-400"
                  : "bg-slate-900 border-slate-700 text-slate-200 hover:border-rose-400/50"
              }`}
              title="切换果蝇六边形复眼滤镜视角"
            >
              👁️ 复眼视角
            </button>
          </div>

          <button
            onClick={() => setShowKeyEditor(!showKeyEditor)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-amber-200 border border-amber-400/35"
          >
            <Keyboard className="w-3.5 h-3.5" /> 自定义键位 & 开关攻击
          </button>
        </div>

        {notice && (
          <div className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-400/40 rounded-lg px-2.5 py-1.5">
            {notice}
          </div>
        )}

        {/* Custom Keymap & Auto-Shoot Toggle Drawer */}
        {showKeyEditor && (
          <div className="p-2.5 rounded-xl bg-slate-950/85 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
                  <input
                    type="checkbox"
                    checked={attached?.auto_shoot ?? true}
                    onChange={(e) => onApi("/api/games/keymap", { auto_shoot: e.target.checked })}
                  />
                  自动按射击键（玩《吸血鬼幸存者》建议关闭防乱选升级）
                </label>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={attached?.auto_focus ?? true}
                  onChange={(e) => onApi("/api/games/keymap", { auto_focus: e.target.checked })}
                />
                启用低速微操键
              </label>
            </div>
            <div className="grid grid-cols-6 gap-1.5 text-[10px]">
              {(
                [
                  ["up", "上"], ["down", "下"], ["left", "左"], ["right", "右"], ["focus", "低速"], ["shoot", "射击"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex flex-col gap-0.5">
                  <span className="text-slate-400">{label}</span>
                  <input
                    type="text"
                    value={km[k] ?? ""}
                    onChange={(e) =>
                      onApi("/api/games/keymap", {
                        custom_keymap: { [k]: e.target.value.trim().toLowerCase() },
                      })
                    }
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs font-mono text-cyan-200"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Vision Mode Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ["touhou_danmaku", "touhou", true, "东方 / 弹幕射击", "高密弹幕+低速微操"],
              ["roguelike_swarm", "wasd", false, "幸存者 / 肉鸽怪潮", "滚屏补偿+关闭射击"],
              ["universal_motion", "wasd", false, "万能 2D / 网页游戏", "双通道+点主角锁色"],
            ] as const
          ).map(([vm, ks, shoot, title, sub]) => (
            <button
              key={vm}
              onClick={() => onApi("/api/games/vision_mode", { vision_mode: vm, key_scheme: ks, auto_shoot: shoot })}
              className={`p-2 rounded-xl text-left border transition ${
                (attached?.vision_mode ?? "touhou_danmaku") === vm
                  ? "bg-cyan-500/20 border-cyan-400 text-white"
                  : "bg-slate-900/75 border-slate-800 text-slate-400 hover:border-slate-600"
              }`}
            >
              <div className="text-[11px] font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-cyan-300" /> {title}
              </div>
              <div className="text-[10px] opacity-75">{sub}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from "react";
import { CommentaryMessage, PlayStyle, TelemetryPacket } from "../types/flyking";
import { LivingFlyArcadePet } from "../components/LivingFlyArcadePet";
import { GlassBrainWidget } from "../components/GlassBrainWidget";
import { FreeRoamDesktopFlyLayer } from "../components/FreeRoamDesktopFlyLayer";
import { StyleMeterWidget } from "../components/StyleMeterWidget";
import { SwarmChatWidget } from "../components/SwarmChatWidget";
import { Camera, Lock, Move, Power, RotateCcw, ShieldAlert, Sparkles, Unlock } from "lucide-react";

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  telemetry: TelemetryPacket | null;
  messages: CommentaryMessage[];
  onToggleRescue: () => void;
  onCyclePlaystyle: () => void;
  onCaptureHighlight: () => void;
  onEmergencyStop: () => void;
  onStimulate: (region: string) => void;
  previewBackdrop?: boolean;
}

type WidgetId = "fly_pet" | "style_meter" | "compound_radar" | "swarm_chat" | "tactical_pill";
interface Pos {
  x: number;
  y: number;
}
interface HudLayout {
  positions: Record<WidgetId, Pos>;
  scale: number;
  opacity: number;
}

const STORAGE_KEY = "flyking_hud_layout_v2";

function defaultLayout(): HudLayout {
  const w = typeof window !== "undefined" ? window.innerWidth : 1440;
  const h = typeof window !== "undefined" ? window.innerHeight : 900;
  return {
    positions: {
      fly_pet: { x: 20, y: 20 },
      style_meter: { x: Math.max(360, w - 350), y: 20 },
      compound_radar: { x: Math.max(360, w - 350), y: 210 },
      swarm_chat: { x: Math.max(360, w - 370), y: Math.max(460, h - 250) },
      tactical_pill: { x: 20, y: Math.max(460, h - 68) },
    },
    scale: 1.0,
    opacity: 0.94,
  };
}

const STYLE_LABELS: Record<PlayStyle, string> = {
  showoff: "👑 装逼擦弹",
  aggro_elbow: "💥 狂暴肘击",
  zen_lnn: "🧘 零伤禅意",
  clutch_rescue: "🔥 丝血救场",
};

export const OverlayHUD: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  telemetry,
  messages,
  onToggleRescue,
  onCyclePlaystyle,
  onCaptureHighlight,
  onEmergencyStop,
  onStimulate,
  previewBackdrop = false,
}) => {
  const [editMode, setEditMode] = useState(false);
  const [freeRoamFly, setFreeRoamFly] = useState(true);
  const [manualPowerSaver, setManualPowerSaver] = useState(false);
  const [layout, setLayout] = useState<HudLayout>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return defaultLayout();
  });
  const [dragging, setDragging] = useState<{ id: WidgetId; ox: number; oy: number } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {}
  }, [layout]);

  // Toggle Electron mouse pass-through automatically when entering/leaving layout edit mode!
  useEffect(() => {
    window.flykingElectron?.setOverlayIgnoreMouse(!editMode);
  }, [editMode]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      setLayout((prev) => ({
        ...prev,
        positions: {
          ...prev.positions,
          [dragging.id]: {
            x: Math.max(4, Math.min(window.innerWidth - 120, e.clientX - dragging.ox)),
            y: Math.max(4, Math.min(window.innerHeight - 60, e.clientY - dragging.oy)),
          },
        },
      }));
    };
    const onUp = () => setDragging(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging]);

  const w = telemetry?.widgets_enabled ?? {
    fly_pet: true, compound_radar: true, style_meter: true, swarm_chat: true, tactical_pill: true,
  };
  const lastSelf = [...messages].reverse().find((m) => m.is_self)?.text;
  const effectivePowerSaver = manualPowerSaver || Boolean(telemetry?.capture_live && telemetry?.autopilot);

  const setInteractive = (interactive: boolean) => {
    if (editMode) return;
    window.flykingElectron?.setOverlayIgnoreMouse(!interactive);
  };

  const startDrag = (id: WidgetId) => (e: React.MouseEvent) => {
    if (!editMode) return;
    e.preventDefault();
    const pos = layout.positions[id];
    setDragging({ id, ox: e.clientX - pos.x, oy: e.clientY - pos.y });
  };

  const boxStyle = (id: WidgetId, widthPx?: number): React.CSSProperties => ({
    position: "fixed",
    left: layout.positions[id].x,
    top: layout.positions[id].y,
    width: widthPx,
    opacity: layout.opacity,
    transform: `scale(${layout.scale})`,
    transformOrigin: "top left",
    pointerEvents: editMode ? "auto" : "none",
    cursor: editMode ? "grab" : "default",
    outline: editMode ? "1.5px dashed rgba(34,211,238,0.85)" : "none",
    borderRadius: 16,
  });

  return (
    <div
      className={`fixed inset-0 select-none ${editMode ? "pointer-events-auto bg-slate-950/35" : "pointer-events-none"} ${
        previewBackdrop ? "bg-slate-950/60" : ""
      }`}
    >
      {/* Real 1:1 DenisSergeevitch/desktop-fly 3D Free-Roaming Fly with Mouse Looming Escape & Ledge Walking! */}
      <FreeRoamDesktopFlyLayer
        telemetry={telemetry}
        enabled={freeRoamFly}
        skinId={telemetry?.skin_id}
        powerSaver={effectivePowerSaver}
        onLoomEscape={() => onStimulate("giant_fiber")}
      />

      {/* Floating Layout Edit Toolbar (when unlocked) */}
      {editMode && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 glass-panel rounded-full px-4 py-2 flex items-center gap-3 border border-cyan-400 pointer-events-auto">
          <span className="text-xs font-bold text-cyan-200 flex items-center gap-1">
            <Move className="w-3.5 h-3.5" /> 拖动任意小插件到不挡游戏的位置
          </span>
          <label className="text-[11px] text-slate-200 flex items-center gap-1.5">
            缩放
            <input
              type="range" min={0.75} max={1.2} step={0.05} value={layout.scale}
              onChange={(e) => setLayout({ ...layout, scale: Number(e.target.value) })}
              className="w-16"
            />
          </label>
          <label className="text-[11px] text-slate-200 flex items-center gap-1.5">
            透明度
            <input
              type="range" min={0.45} max={1.0} step={0.05} value={layout.opacity}
              onChange={(e) => setLayout({ ...layout, opacity: Number(e.target.value) })}
              className="w-16"
            />
          </label>
          <button
            onClick={() => setLayout(defaultLayout())}
            className="px-2 py-1 rounded-full text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" /> 重置
          </button>
          <button
            onClick={() => setEditMode(false)}
            className="px-3 py-1 rounded-full text-xs font-black bg-emerald-400 text-slate-950 inline-flex items-center gap-1"
          >
            <Lock className="w-3 h-3" /> 锁定穿透
          </button>
        </div>
      )}

      {w.fly_pet && (
        <div style={boxStyle("fly_pet", 374)} onMouseDown={startDrag("fly_pet")}>
          <LivingFlyArcadePet
            telemetry={telemetry}
            skinId={telemetry?.skin_id}
            latestSelfQuote={lastSelf}
            powerSaver={effectivePowerSaver}
            compact
          />
        </div>
      )}

      {w.style_meter && (
        <div style={boxStyle("style_meter", 340)} onMouseDown={startDrag("style_meter")}>
          <StyleMeterWidget telemetry={telemetry} />
        </div>
      )}

      {w.compound_radar && (
        <div style={boxStyle("compound_radar", 340)} onMouseDown={startDrag("compound_radar")}>
          <GlassBrainWidget
            backendBase={backendBase}
            apiHeaders={apiHeaders}
            brainId={telemetry?.brain_id ?? "L2_slim2k_noMB"}
            telemetry={telemetry}
            onStimulate={onStimulate}
            powerSaver={effectivePowerSaver}
            compact
          />
        </div>
      )}

      {w.swarm_chat && (
        <div style={boxStyle("swarm_chat", 346)} onMouseDown={startDrag("swarm_chat")}>
          <SwarmChatWidget messages={messages} maxItems={5} compact />
        </div>
      )}

      {w.tactical_pill && (
        <div
          style={{ ...boxStyle("tactical_pill"), pointerEvents: "auto" }}
          onMouseDown={startDrag("tactical_pill")}
          onMouseEnter={() => setInteractive(true)}
          onMouseLeave={() => setInteractive(false)}
          className="glass-panel rounded-full px-3 py-1.5 flex items-center gap-1.5 border border-cyan-400/45"
        >
          <button
            onClick={onToggleRescue}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition ${
              telemetry?.autopilot
                ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                : "bg-cyan-400 text-slate-950 hover:bg-cyan-300"
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {telemetry?.autopilot ? "F8 归还操控" : "F8 丝血救场"}
          </button>
          <button
            onClick={onCyclePlaystyle}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-slate-800/90 hover:bg-slate-700 text-cyan-200 border border-slate-600"
          >
            <Sparkles className="w-3 h-3" /> {STYLE_LABELS[telemetry?.playstyle ?? "showoff"]}
          </button>
          <button
            onClick={onCaptureHighlight}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-pink-500/20 hover:bg-pink-500/35 text-pink-200 border border-pink-400/40"
          >
            <Camera className="w-3 h-3" /> F6
          </button>
          <button
            onClick={() => setFreeRoamFly((v) => !v)}
            title="开关 3D 全桌面爬行果蝇"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold border ${
              freeRoamFly
                ? "bg-amber-400/25 text-amber-200 border-amber-400/50"
                : "bg-slate-800/90 text-slate-400 border-slate-600"
            }`}
          >
            🪰 桌面活蝇
          </button>
          <button
            onClick={() => setManualPowerSaver((v) => !v)}
            title="游戏省电模式：将悬浮窗 3D 渲染降至 30fps，节省轻薄本核显"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold border ${
              effectivePowerSaver
                ? "bg-emerald-500/25 text-emerald-200 border-emerald-400/50"
                : "bg-slate-800/90 text-slate-300 border-slate-600"
            }`}
          >
            ⚡ {effectivePowerSaver ? "省电中" : "省电"}
          </button>
          <button
            onClick={() => setEditMode(!editMode)}
            title="自由拖拽/缩放/调透明度"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold border ${
              editMode
                ? "bg-emerald-400 text-slate-950 border-emerald-300"
                : "bg-slate-800/90 text-slate-200 border-slate-600 hover:border-cyan-400"
            }`}
          >
            {editMode ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            {editMode ? "锁定" : "调布局"}
          </button>
          <button
            onClick={onEmergencyStop}
            title="F9 紧急停机释放全部按键"
            className="p-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 border border-rose-500/40"
          >
            <Power className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

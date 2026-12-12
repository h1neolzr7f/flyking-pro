import React, { useState } from "react";
import {
  ChatterLevel,
  CommentaryMessage,
  FLY_SKINS,
  HighlightClip,
  PlayStyle,
  StatusPayload,
  TelemetryPacket,
} from "../types/flyking";
import { ArenaCanvas } from "../components/ArenaCanvas";
import { RealGameMonitor } from "../components/RealGameMonitor";
import { LivingFlyArcadePet } from "../components/LivingFlyArcadePet";
import { GlassBrainWidget } from "../components/GlassBrainWidget";
import { CompoundRadarWidget } from "../components/CompoundRadarWidget";
import { StyleMeterWidget } from "../components/StyleMeterWidget";
import { SwarmChatWidget } from "../components/SwarmChatWidget";
import { TrainGymPanel } from "../components/TrainGymPanel";
import { GameCartridge, GameCartridgeBar } from "../components/GameCartridgeBar";
import { OverlayHUD } from "../overlay/OverlayHUD";
import {
  AlertTriangle,
  Brain,
  Camera,
  CheckCircle2,
  Download,
  Film,
  FlaskConical,
  Gamepad2,
  HelpCircle,
  Layers,
  Monitor,
  Palette,
  Power,
  Puzzle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  connected: boolean;
  telemetry: TelemetryPacket | null;
  status: StatusPayload | null;
  messages: CommentaryMessage[];
  highlights: HighlightClip[];
  hotkeyWarnings: string[];
  apiError: string | null;
  overlayOpen: boolean;
  setOverlayOpen: (v: boolean) => void;
  sfxOn: boolean;
  voiceOn: boolean;
  bioAudioOn: boolean;
  sfxVol: number;
  voiceVol: number;
  onToggleSfx: () => void;
  onToggleVoice: () => void;
  onToggleBioAudio: () => void;
  onChangeSfxVol: (v: number) => void;
  onChangeVoiceVol: (v: number) => void;
  onApi: (path: string, body?: Record<string, unknown>) => Promise<void>;
  onCaptureHighlight: () => Promise<void>;
}

type TabKey = "live" | "train_gym" | "brain_skin" | "plugins_game" | "highlights";

const NOVICE_BRAIN_INFO: Record<string, { name: string; tagline: string; badge: string }> = {
  L2_slim2k_noMB: {
    name: "全能王者脑 (推荐新手)",
    tagline: "轻量视觉回路，适合先测本机帧耗时。",
    badge: "新手首选",
  },
  L1_slim2k_mb: {
    name: "极速微操脑 (高精度)",
    tagline: "擅长极限擦弹与高速弹幕穿针，画面超丝滑！",
    badge: "擦弹专精",
  },
  L0_tierA_full: {
    name: "Tier-A 大型回路",
    tagline: "6,497 个节点，适合与轻量卡带对比。",
    badge: "大型",
  },
};

export const StudioApp: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  connected,
  telemetry,
  status,
  messages,
  highlights,
  hotkeyWarnings,
  apiError,
  overlayOpen,
  setOverlayOpen,
  sfxOn,
  voiceOn,
  bioAudioOn,
  sfxVol,
  voiceVol,
  onToggleSfx,
  onToggleVoice,
  onToggleBioAudio,
  onChangeSfxVol,
  onChangeVoiceVol,
  onApi,
  onCaptureHighlight,
}) => {
  const [tab, setTab] = useState<TabKey>("live");
  const [geekMode, setGeekMode] = useState(false);
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem("flyking_hide_guide_v2") !== "1";
    } catch {
      return false;
    }
  });
  const [clipNotice, setClipNotice] = useState<string | null>(null);

  const lastSelf = [...messages].reverse().find((m) => m.is_self)?.text;
  const autopilot = telemetry?.autopilot ?? status?.autopilot ?? false;
  const autoRescue = telemetry?.auto_rescue_guard ?? status?.auto_rescue_guard ?? false;
  const perf = telemetry?.performance;
  const guard = telemetry?.focus_guard_reason ?? "";
  const warning = ({
    capture_failed: "截图失败，请检查窗口或重新绑定",
    frame_expired: "画面超过 100 ms，请缩小采集区域",
    player_lost: "已丢失玩家，请重新点选角色",
    menu_paused: "检测到菜单或静止画面",
  } as Record<string, string>)[guard];
  const stopped = telemetry?.stop_latched ?? status?.stop_latched ?? false;
  const playstyle = telemetry?.playstyle ?? status?.playstyle ?? "showoff";
  const brainId = telemetry?.brain_id ?? status?.brain_id ?? "L2_slim2k_noMB";
  const skinId = telemetry?.skin_id ?? status?.skin_id ?? "boli_yingmeng";
  const adapterId = telemetry?.adapter_id ?? status?.adapter_id ?? "desktop_window";
  const isRealGameMode = adapterId !== "builtin_arena";
  const hasRealWindow = Boolean(status?.attached_game?.hwnd);
  const canStartAutopilot = !isRealGameMode || hasRealWindow;

  const handleToggleOverlay = async () => {
    const next = !overlayOpen;
    if (window.flykingElectron) {
      await window.flykingElectron.toggleOverlay(next);
    }
    setOverlayOpen(next);
  };

  const handleCyclePlaystyle = async () => {
    const order: PlayStyle[] = ["showoff", "zen_lnn", "clutch_rescue"];
    const next = order[(order.indexOf(playstyle) + 1) % order.length];
    await onApi("/api/control/playstyle", { playstyle: next });
  };

  const handleCapture = async () => {
    await onCaptureHighlight();
    setClipNotice("高光回放 MP4 + GIF 后台渲染中，马上出现在「高光回放」画廊！");
    setTimeout(() => setClipNotice(null), 3500);
  };

  const handleInteract = (action: "pet" | "poke" | "praise" | "chat", text = "") => {
    onApi("/api/pet/interact", { action, text });
  };

  const handleBioAction = (action: "feed_banana" | "groom" | "zap_gf") => {
    onApi("/api/pet/bio_action", { action });
  };

  const handleStimulate = (region: string) => {
    onApi("/api/brain/stimulate", { region });
  };

  const handleApplyCartridge = async (cart: GameCartridge) => {
    await onApi("/api/real_game/vision_mode", {
      vision_mode: cart.vision_mode,
      key_scheme: cart.key_scheme,
      auto_shoot: cart.auto_shoot,
    });
    if (cart.custom_keymap && Object.keys(cart.custom_keymap).length > 0) {
      await onApi("/api/real_game/keymap", {
        key_scheme: cart.key_scheme,
        custom_keymap: cart.custom_keymap,
        auto_shoot: cart.auto_shoot,
        auto_focus: cart.auto_focus ?? true,
      });
    }
    if (cart.crop_frac && cart.crop_frac.length === 4) {
      await onApi("/api/real_game/drag_roi", {
        fx0: cart.crop_frac[0],
        fy0: cart.crop_frac[1],
        fx1: cart.crop_frac[2],
        fy1: cart.crop_frac[3],
      });
    }
    if (cart.playstyle) {
      await onApi("/api/control/playstyle", { playstyle: cart.playstyle });
    }
    if (cart.recommended_brain) {
      await onApi("/api/control/brain", { brain_id: cart.recommended_brain });
    }
    setClipNotice(`已套用游戏卡带「${cart.title}」纯视觉配置！切回游戏按 F8 即可开打~`);
    setTimeout(() => setClipNotice(null), 4000);
  };

  const dismissGuide = (forever: boolean) => {
    setShowGuide(false);
    if (forever) {
      try {
        localStorage.setItem("flyking_hide_guide_v2", "1");
      } catch {}
    }
  };

  return (
    <div className="min-h-screen bg-[#060913] cyber-grid text-slate-100 flex flex-col">
      {/* Top Commercial Esports Header */}
      <header className="px-5 py-3 border-b border-cyan-500/20 bg-slate-950/85 backdrop-blur-md flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <img
            src="./art/mascot_flyking.jpg"
            alt="FlyKing Pro Logo"
            className="w-10 h-10 rounded-xl object-cover border-2 border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.5)]"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base md:text-lg font-black tracking-tight bg-gradient-to-r from-cyan-300 via-white to-pink-300 bg-clip-text text-transparent">
                FlyKing Pro · 超级果蝇电玩高手
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                {geekMode ? "PURE MaleCNS · Dale 0翻转" : "不改内存 · 绿色安全视觉代打"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              自动检测你的 PC 游戏 · 透明悬浮小插件 · 危急自动保命护航 · 实时嘴炮情绪语音
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono border flex items-center gap-1.5 ${
              connected
                ? "bg-emerald-500/10 border-emerald-400/35 text-emerald-300"
                : "bg-rose-500/15 border-rose-400/40 text-rose-300"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-400 animate-pulse" : "bg-rose-400"}`} />
            {connected ? `已就绪 · ${telemetry?.neuro.infer_ms?.toFixed(1) ?? "1.0"}ms` : "连接引擎中"}
          </span>

          <button
            onClick={() => setGeekMode(!geekMode)}
            title="切换普通玩家大白话视图 / 神经科学极客参数视图"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              geekMode
                ? "bg-purple-500/25 border-purple-400 text-purple-200"
                : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" /> {geekMode ? "极客视图" : "玩家视图"}
          </button>

          <button
            onClick={onToggleBioAudio}
            title="开启 200Hz 果蝇动态振翅嗡嗡声 + 电生理神经元脉冲咔哒声"
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              bioAudioOn
                ? "bg-amber-400/20 border-amber-400/60 text-amber-200"
                : "bg-slate-900 border-slate-700 text-slate-400 hover:border-amber-400/40"
            }`}
          >
            🪰 {bioAudioOn ? "生物声学开" : "振翅/脑电音"}
          </button>

          <button
            onClick={onToggleSfx}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              sfxOn ? "bg-slate-800/90 border-cyan-400/40 text-cyan-200" : "bg-slate-900 border-slate-700 text-slate-500"
            }`}
          >
            {sfxOn ? "⚡ 音效" : "音效关"}
          </button>

          <button
            onClick={onToggleVoice}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              voiceOn ? "bg-pink-500/15 border-pink-400/45 text-pink-200" : "bg-slate-900 border-slate-700 text-slate-500"
            }`}
          >
            {voiceOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            AI 语音
          </button>

          <button
            onClick={() => setShowGuide(true)}
            title="打开 3 步新手上手引导"
            className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            onClick={handleToggleOverlay}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              overlayOpen
                ? "bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.5)]"
                : "bg-cyan-500/15 text-cyan-200 border-cyan-400/45 hover:bg-cyan-500/25"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {overlayOpen ? "关闭悬浮窗 (F10)" : "启动悬浮窗 (F10)"}
          </button>
        </div>
      </header>

      {/* Global Warning Banner (Hotkey conflicts or API errors) */}
      {(hotkeyWarnings.length > 0 || apiError) && (
        <div className="px-5 pt-3 max-w-[1600px] w-full mx-auto space-y-1.5">
          {apiError && (
            <div className="text-xs bg-amber-500/15 border border-amber-400/50 text-amber-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{apiError}</span>
            </div>
          )}
          {hotkeyWarnings.length > 0 && (
            <div className="text-xs bg-rose-500/15 border border-rose-400/45 text-rose-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>热键冲突提醒：{hotkeyWarnings.join("；")}（可使用组合键 Ctrl+Shift+F8/F9 替代）</span>
            </div>
          )}
        </div>
      )}

      {/* Gamified 3-Step Arcade Quickstart Strip (Novice Zero-Code Flow!) */}
      <div className="px-5 pt-3 max-w-[1600px] w-full mx-auto">
        <div className="rounded-2xl border border-cyan-500/25 bg-gradient-to-r from-slate-950/90 via-indigo-950/40 to-slate-950/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-extrabold text-amber-300">🎮 小白 3 步开玩：</span>
            <button
              onClick={() => setTab("brain_skin")}
              className="px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-400/35 text-pink-200 font-bold transition"
            >
              ① 选果蝇皮肤 ({FLY_SKINS[skinId]?.name ?? "博丽蝇梦"})
            </button>
            <span className="text-slate-600">→</span>
            <button
              onClick={() => setTab("plugins_game")}
              className={`px-2.5 py-1 rounded-lg border font-bold transition ${
                hasRealWindow
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                  : "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200"
              }`}
            >
              ② {hasRealWindow ? `已锁定：${status?.attached_game?.window_title?.slice(0, 14) ?? "游戏"}` : "导入/锁定你的游戏卡带"}
            </button>
            <span className="text-slate-600">→</span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-200 font-bold">
              ③ 切回游戏按 F8 开打 · F9 急停
            </span>
          </div>
          <button
            onClick={() => setTab("train_gym")}
            className="px-3 py-1 rounded-xl bg-gradient-to-r from-rose-500/25 to-amber-500/25 hover:from-rose-500/40 hover:to-amber-500/40 border border-amber-400/50 text-amber-200 text-xs font-extrabold transition"
          >
            🏋️ 进入果蝇道馆 · 自己训练专属果蝇
          </button>
        </div>
      </div>

      {/* Main Split Deck */}
      <main className="flex-1 p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 max-w-[1600px] w-full mx-auto">
        {/* Left Column: Primary Real-Game Auto-Detect & Takeover */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          <div className="glass-panel rounded-xl p-1 grid grid-cols-2 gap-1">
            <button
              onClick={() => onApi("/api/control/adapter", { adapter_id: "desktop_window" })}
              className={`py-1.5 px-3 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition ${
                isRealGameMode
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" /> 接管我的真游戏 (主模式)
            </button>
            <button
              onClick={() => onApi("/api/control/adapter", { adapter_id: "builtin_arena" })}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                !isRealGameMode
                  ? "bg-gradient-to-r from-pink-500 to-purple-500 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" /> 离线试炼沙盒 (没开游戏体验)
            </button>
          </div>

          {isRealGameMode ? (
            <RealGameMonitor
              backendBase={backendBase}
              apiHeaders={apiHeaders}
              telemetry={telemetry}
              status={status}
              onApi={onApi}
              onSwitchSandbox={() => onApi("/api/control/adapter", { adapter_id: "builtin_arena" })}
            />
          ) : (
            <ArenaCanvas telemetry={telemetry} />
          )}

          {/* Hero Action Controls */}
          <div className="glass-panel rounded-2xl p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                disabled={!canStartAutopilot && !autopilot}
                onClick={() => onApi("/api/control/autopilot", { enabled: !autopilot, rescue_mode: !autopilot })}
                className={`py-2.5 px-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition shadow-lg ${
                  !canStartAutopilot && !autopilot
                    ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                    : autopilot
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110"
                    : "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 hover:brightness-110"
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                {!canStartAutopilot && !autopilot
                  ? "请先在上方锁定游戏窗口"
                  : autopilot
                  ? "F8 切回玩家手操"
                  : "F8 喊果蝇空降救场！"}
              </button>

              <button
                onClick={handleCapture}
                className="py-2.5 px-3 rounded-xl font-bold text-sm bg-gradient-to-r from-pink-500/80 to-purple-500/80 hover:brightness-110 text-white flex items-center justify-center gap-2 border border-pink-400/40"
              >
                <Camera className="w-4 h-4" /> F6 B站双屏高光 MP4
              </button>
            </div>

          {isRealGameMode && warning && <div role="status" className="text-xs text-amber-300">已暂停输入 · {warning}</div>}
          {!!perf?.frames && <div className="text-[11px] text-slate-400 tabular-nums">
            最近 {perf.frames} 帧 · 处理 P95 {perf.work_ms?.p95} ms · 周期 P95 {perf.period_ms?.p95} ms · 处理超时 {perf.over_budget} 帧
          </div>}
          {stopped && <div role="status" className="text-xs text-amber-300">已急停 · 按 F8 恢复接管，或手动开启自动护航</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <ShieldCheck className={`w-4 h-4 flex-shrink-0 ${autoRescue ? "text-emerald-400" : "text-slate-500"}`} />
                  <div className="truncate">
                    <div className="font-bold text-slate-100 text-[11px]">危急防暴毙护航</div>
                    <div className="text-[9px] text-slate-400">手操快撞自动救场</div>
                  </div>
                </div>
                <button
                  onClick={() => onApi("/api/control/auto_rescue", { enabled: !autoRescue })}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex-shrink-0 ${
                    autoRescue
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                      : "bg-slate-800 border-slate-700 text-slate-400"
                  }`}
                >
                  {autoRescue ? "开" : "关"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span className="text-sm flex-shrink-0">💣</span>
                  <div className="truncate">
                    <div className="font-bold text-slate-100 text-[11px]">1帧自动决死 Bomb</div>
                    <div className="text-[9px] text-slate-400">死局自动拍 X 键保命</div>
                  </div>
                </div>
                <button
                  onClick={() =>
                    onApi("/api/control/deathbomb", {
                      enabled: !(telemetry?.auto_deathbomb ?? status?.auto_deathbomb ?? true),
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex-shrink-0 ${
                    (telemetry?.auto_deathbomb ?? status?.auto_deathbomb ?? true)
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                      : "bg-slate-800 border-slate-700 text-slate-400"
                  }`}
                >
                  {(telemetry?.auto_deathbomb ?? status?.auto_deathbomb ?? true) ? "开" : "关"}
                </button>
              </div>
            </div>

            {clipNotice && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-400/35 rounded-xl px-3 py-1.5">
                {clipNotice}
              </div>
            )}

            {/* 4 Playstyle Switches (including Bilibili-inspired Aggro Elbow-Strike!) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  ["showoff", "👑 装逼擦弹", "贴脸刷 SSS"],
                  ["aggro_elbow", "💥 狂暴肘击", "前压贴脸输出"],
                  ["zen_lnn", "🧘 零伤禅意", "稳如老狗"],
                  ["clutch_rescue", "🔥 丝血救场", "极限保命"],
                ] as [PlayStyle, string, string][]
              ).map(([id, label, sub]) => (
                <button
                  key={id}
                  onClick={() => onApi("/api/control/playstyle", { playstyle: id })}
                  className={`rounded-xl px-2 py-2 text-left border transition ${
                    playstyle === id
                      ? "bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                      : "bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="text-[11px] font-bold whitespace-nowrap">{label}</div>
                  <div className="text-[9px] opacity-75 whitespace-nowrap">{sub}</div>
                </button>
              ))}
            </div>

            {!isRealGameMode && (
              <div className="pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                  <span>离线沙盒 8 关 Boss 直选（可切手操用 WASD/方向键亲自玩）</span>
                  <button
                    onClick={() => onApi("/api/control/autopilot", { enabled: false, rescue_mode: false })}
                    className="text-rose-300 hover:underline inline-flex items-center gap-1"
                  >
                    <Power className="w-3 h-3" /> F9 急停
                  </button>
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <button
                      key={n}
                      onClick={() => onApi("/api/control/stage", { stage: n })}
                      className={`py-1 rounded-lg text-xs font-mono font-bold border transition ${
                        telemetry?.stage.index === n
                          ? "bg-pink-500/30 border-pink-400 text-pink-100"
                          : "bg-slate-900/80 border-slate-800 text-slate-400 hover:border-cyan-400/50"
                      }`}
                    >
                      S{n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Commercial 5-Tab Control Deck */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          <div className="glass-panel rounded-2xl p-1.5 grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {(
              [
                ["live", "实战 & 直播间", Sparkles],
                ["train_gym", "果蝇道馆(训练)", FlaskConical],
                ["brain_skin", "大脑 · 皮肤", Brain],
                ["plugins_game", "游戏卡带库", Puzzle],
                ["highlights", `高光 (${highlights.length})`, Film],
              ] as [TabKey, string, React.ComponentType<{ className?: string }>][]
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  tab === key
                    ? "bg-gradient-to-r from-cyan-500/25 to-pink-500/25 text-white border border-cyan-400/50"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tab === "live" && (
            <div className="space-y-3.5">
              {/* Hero Living Articulated Arcade Fruit Fly Pet + Style Meter */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
                <div className="xl:col-span-7">
                  <LivingFlyArcadePet
                    telemetry={telemetry}
                    latestSelfQuote={lastSelf}
                    onBioAction={handleBioAction}
                  />
                </div>
                <div className="xl:col-span-5">
                  <StyleMeterWidget telemetry={telemetry} />
                </div>
              </div>

              {/* Real 3D Rotating MaleCNS Glass Fruit-Fly Brain + Hexagonal Ommatidia Eye */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
                <div className="xl:col-span-7">
                  <GlassBrainWidget
                    backendBase={backendBase}
                    apiHeaders={apiHeaders}
                    telemetry={telemetry}
                    onStimulate={handleStimulate}
                  />
                </div>
                <div className="xl:col-span-5">
                  <CompoundRadarWidget telemetry={telemetry} geekMode={geekMode} />
                </div>
              </div>

              <SwarmChatWidget messages={messages} maxItems={5} onInteract={handleInteract} />
            </div>
          )}

          {tab === "train_gym" && (
            <TrainGymPanel
              backendBase={backendBase}
              apiHeaders={apiHeaders}
              currentBrainId={brainId}
              availableBrains={(status?.catalog.brains ?? []).map((b) => ({
                id: b.id,
                name: b.name,
                badge: b.badge,
              }))}
              onEquipBrain={async (bid) => {
                await onApi("/api/control/brain", { brain_id: bid });
              }}
              onReloadPlugins={async () => {
                await onApi("/api/plugins/reload");
              }}
            />
          )}

          {tab === "brain_skin" && (
            <div className="space-y-4">
              {/* Brain Selector (Plain Novice Labels OR Geek Connectome Specs) */}
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-cyan-300 flex items-center gap-2">
                    <Brain className="w-4 h-4" /> 选择果蝇大脑性格卡带
                  </h2>
                  <span className="text-[11px] font-mono text-emerald-300">随时热切换</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(status?.catalog.brains ?? []).map((b) => {
                    const nv = NOVICE_BRAIN_INFO[b.id];
                    return (
                      <button
                        key={b.id}
                        onClick={() => onApi("/api/control/brain", { brain_id: b.id })}
                        className={`p-3 rounded-xl text-left border transition ${
                          brainId === b.id
                            ? "bg-cyan-500/15 border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.2)]"
                            : "bg-slate-950/70 border-slate-800 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-white">{geekMode ? b.name : nv?.name ?? b.name}</span>
                          {brainId === b.id && <CheckCircle2 className="w-4 h-4 text-cyan-300" />}
                        </div>
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-400/15 text-amber-300">
                          {geekMode ? b.badge : nv?.badge ?? b.badge}
                        </span>
                        <p className="mt-1.5 text-[11px] text-slate-300 leading-snug">
                          {geekMode ? b.tagline : nv?.tagline ?? b.tagline}
                        </p>
                        {geekMode && (
                          <div className="mt-2 text-[10px] font-mono text-slate-400">
                            {b.neurons}N · {b.synapses} 突触 · {b.dns} DN
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3D Showcase Fly Cosplay Skins (NEVER alters player's game visuals!) */}
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="text-sm font-bold text-pink-300 flex items-center gap-2">
                    <Palette className="w-4 h-4" /> 3D 果蝇展示皮肤工坊
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    仅装扮 3D 活蝇展示模型，绝不改动你玩的游戏画面与特效
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.values(FLY_SKINS).map((sk) => (
                    <button
                      key={sk.id}
                      onClick={() => onApi("/api/control/skin", { skin_id: sk.id })}
                      className={`p-3 rounded-xl text-left border transition ${
                        skinId === sk.id
                          ? "bg-slate-900 border-pink-400 shadow-[0_0_14px_rgba(244,114,182,0.25)]"
                          : "bg-slate-950/70 border-slate-800 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full border border-white/50" style={{ backgroundColor: sk.wingStroke }} />
                        <span className="text-xs font-bold text-white">{sk.name}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-slate-400">{sk.tagline}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice Packs + Volume Sliders + Chatter Frequency */}
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                    <Volume2 className="w-4 h-4" /> 真蝇「嗡嗡嗡」标点情绪语人设包（156 句纯嗡语）
                  </h2>
                  <button
                    onClick={() => onApi("/api/control/voice", { test_speak: true })}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-400/40"
                  >
                    🐝 试听一句嗡嗡语
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(status?.catalog.voices ?? []).map((v) => (
                    <button
                      key={v.id}
                      onClick={() => onApi("/api/control/voice", { voice_pack_id: v.id, test_speak: true })}
                      className={`p-3 rounded-xl text-left border transition ${
                        status?.voice_pack_id === v.id
                          ? "bg-amber-400/15 border-amber-400"
                          : "bg-slate-950/70 border-slate-800 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold" style={{ color: v.color }}>{v.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">{v.badge}</span>
                      </div>
                      {geekMode && <div className="mt-1.5 text-[10px] font-mono text-slate-400">{v.edge_voice}</div>}
                    </button>
                  ))}
                </div>

                {/* Volume & Chatter Frequency Controls */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                  <label className="flex items-center justify-between gap-2 bg-slate-950/70 rounded-xl px-3 py-2 border border-slate-800">
                    <span className="text-slate-300">语音音量</span>
                    <input
                      type="range" min={0} max={1} step={0.05} value={voiceVol}
                      onChange={(e) => onChangeVoiceVol(Number(e.target.value))}
                      className="w-24"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 bg-slate-950/70 rounded-xl px-3 py-2 border border-slate-800">
                    <span className="text-slate-300">音效音量</span>
                    <input
                      type="range" min={0} max={1} step={0.05} value={sfxVol}
                      onChange={(e) => onChangeSfxVol(Number(e.target.value))}
                      className="w-24"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-1 bg-slate-950/70 rounded-xl px-2.5 py-1.5 border border-slate-800">
                    <span className="text-slate-300 text-[11px]">话痨度</span>
                    <div className="flex gap-1">
                      {(
                        [
                          ["quiet", "高冷"],
                          ["normal", "正常"],
                          ["chatty", "话痨"],
                        ] as [ChatterLevel, string][]
                      ).map(([lvl, txt]) => (
                        <button
                          key={lvl}
                          onClick={() => onApi("/api/control/voice", { chatter_level: lvl })}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            (status?.chatter_level ?? "normal") === lvl
                              ? "bg-pink-500 text-white"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {txt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "plugins_game" && (
            <div className="space-y-4">
              <GameCartridgeBar
                backendBase={backendBase}
                apiHeaders={apiHeaders}
                hasAttachedWindow={hasRealWindow}
                attachedTitle={status?.attached_game?.window_title ?? ""}
                onApplyCartridge={handleApplyCartridge}
              />
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-pink-300 flex items-center gap-2">
                    <Puzzle className="w-4 h-4" /> 透明悬浮窗小插件开关（悬浮窗点「🔓 调布局」可自由拖拽缩放！）
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {(status?.catalog.widgets?.[0]?.widgets ?? []).map((w) => {
                    const isOn = telemetry?.widgets_enabled?.[w.id] ?? status?.widgets_enabled?.[w.id] ?? true;
                    return (
                      <div
                        key={w.id}
                        className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-100">{w.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{w.description}</div>
                        </div>
                        <button
                          onClick={() => onApi("/api/control/widget", { widget_id: w.id, enabled: !isOn })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex-shrink-0 border ${
                            isOn
                              ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                              : "bg-slate-800 border-slate-700 text-slate-500"
                          }`}
                        >
                          {isOn ? "已开启" : "已关闭"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-cyan-300 flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4" /> 开放插件 SDK（拖入 plugins/ 即热插拔新游戏与新语音）
                  </h2>
                  <button
                    onClick={() => onApi("/api/plugins/reload", {})}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-slate-700"
                  >
                    <RefreshCw className="w-3 h-3" /> 热重载 plugins/
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {(status?.adapters ?? []).map((ad) => (
                    <div
                      key={ad.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        adapterId === ad.id ? "bg-cyan-500/15 border-cyan-400" : "bg-slate-950/70 border-slate-800"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{ad.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                            {ad.builtin ? "官方核心" : "社区 SDK 卡带"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{ad.description}</p>
                      </div>
                      <button
                        onClick={() => onApi("/api/control/adapter", { adapter_id: ad.id })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex-shrink-0 ${
                          adapterId === ad.id ? "bg-cyan-400 text-slate-950" : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                        }`}
                      >
                        {adapterId === ad.id ? "使用中" : "切换"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "highlights" && (
            <div className="glass-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-pink-300 flex items-center gap-2">
                  <Film className="w-4 h-4" /> 自动高光集锦（极限擦弹 / STYLE SSS / F6 手动抓拍）
                </h2>
                <button
                  onClick={handleCapture}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-500/25 hover:bg-pink-500/40 text-pink-100 border border-pink-400/45"
                >
                  + 立即抓拍最近 5 秒
                </button>
              </div>
              {highlights.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  还没有高光录像~ 打出精彩操作或按 F6 即可自动生成炫酷 MP4 + GIF！
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[540px] overflow-y-auto cyber-scroll pr-1">
                  {highlights.map((c) => (
                    <div key={c.clip_id} className="rounded-xl bg-slate-950/85 border border-slate-800 overflow-hidden">
                      <video src={`${backendBase}${c.mp4_url}`} controls loop muted className="w-full h-56 object-contain bg-black" />
                      <div className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{c.title}</div>
                          <div className="text-[10px] font-mono text-amber-300">
                            {c.reason} · STYLE {c.style_grade} ({c.style_score})
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <a href={`${backendBase}${c.gif_url}`} download className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                            <Download className="w-3 h-3" /> GIF
                          </a>
                          <a href={`${backendBase}${c.mp4_url}`} download className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-pink-500/20 text-pink-200 border border-pink-400/40">
                            <Download className="w-3 h-3" /> MP4
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* First-Run 3-Step Novice Onboarding Modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-lg w-full p-6 border border-cyan-400/50 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="./art/mascot_flyking.jpg" alt="FlyKing" className="w-11 h-11 rounded-xl border border-cyan-400" />
                <div>
                  <h2 className="text-base font-black text-white">欢迎使用超级果蝇电玩高手！</h2>
                  <p className="text-xs text-cyan-300">3 步让果蝇替你打你电脑里的真游戏（零基础一看就会）</p>
                </div>
              </div>
              <button onClick={() => dismissGuide(false)} className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-200">
              <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="font-bold text-cyan-300">第 1 步：打开你自己的游戏（设为窗口化 / 无边框窗口）</div>
                <p className="text-slate-400 mt-0.5">支持《东方红魔乡/妖妖梦》《吸血鬼幸存者》《土豆兄弟》《以撒》《4399网页弹幕》等；切勿开独占全屏，否则悬浮窗会被盖住。</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="font-bold text-emerald-300">第 2 步：在左侧点「⚡ 接管代打」（不准就鼠标拉框选区）</div>
                <p className="text-slate-400 mt-0.5">软件会自动配好键位和裁剪区；若玩小众游戏，点「✂️ 鼠标拉框选区」和「🖱️ 点选锁主角」一秒搞定。切出游戏窗口会自动停按键盘，绝对安全！</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="font-bold text-amber-300">第 3 步：畅享自动护航、悬浮窗自由拖拽 & 语音嘴炮</div>
                <p className="text-slate-400 mt-0.5">平时自己玩时，开着「🛡️ 危急自动防暴毙护航」果蝇会帮你兜底+夸你操作；随时按 F8 手动喊它代打，F9 急停，悬浮窗点「🔓 调布局」可随便拖位置！</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => dismissGuide(true)}
                className="px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950"
              >
                明白了，开始爽玩！（不再弹出）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Browser-mode Overlay HUD Preview */}
      {overlayOpen && !window.flykingElectron && (
        <div className="fixed inset-0 z-50">
          <OverlayHUD
            backendBase={backendBase}
            apiHeaders={apiHeaders}
            telemetry={telemetry}
            messages={messages}
            onToggleRescue={() => onApi("/api/control/autopilot", { enabled: !autopilot, rescue_mode: !autopilot })}
            onCyclePlaystyle={handleCyclePlaystyle}
            onCaptureHighlight={handleCapture}
            onEmergencyStop={() => onApi("/api/control/autopilot", { enabled: false, rescue_mode: false })}
            onStimulate={handleStimulate}
            previewBackdrop
          />
          <button
            onClick={() => setOverlayOpen(false)}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-1.5 rounded-full bg-rose-500 text-white text-xs font-bold shadow-xl pointer-events-auto"
          >
            退出透明悬浮窗预览 (F10)
          </button>
        </div>
      )}
    </div>
  );
};

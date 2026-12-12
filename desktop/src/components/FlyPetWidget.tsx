import React, { useState } from "react";
import { FLY_SKINS, TelemetryPacket } from "../types/flyking";
import { Sparkles, ShieldAlert, Zap, Heart, Hand } from "lucide-react";

interface Props {
  telemetry: TelemetryPacket | null;
  latestSelfQuote?: string;
  compact?: boolean;
  geekMode?: boolean;
  onInteract?: (action: "pet" | "poke" | "praise") => void;
}

const SKIN_RING: Record<string, string> = {
  cyber_cyan: "border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.55)]",
  gold_emperor: "border-amber-400 shadow-[0_0_22px_rgba(250,204,21,0.65)]",
  scarlet_remilia: "border-rose-400 shadow-[0_0_22px_rgba(244,63,94,0.6)]",
  neon_mecha: "border-purple-400 shadow-[0_0_22px_rgba(168,85,247,0.6)]",
};

const SKIN_FILTER: Record<string, string> = {
  cyber_cyan: "none",
  gold_emperor: "sepia(0.35) saturate(1.55) hue-rotate(-15deg)",
  scarlet_remilia: "hue-rotate(155deg) saturate(1.35)",
  neon_mecha: "hue-rotate(65deg) saturate(1.3)",
};

export const FlyPetWidget: React.FC<Props> = ({
  telemetry,
  latestSelfQuote,
  compact = false,
  geekMode = false,
  onInteract,
}) => {
  const [reactAnim, setReactAnim] = useState<"none" | "happy" | "poke">("none");
  const skin = FLY_SKINS[telemetry?.skin_id ?? "boli_yingmeng"] ?? FLY_SKINS.boli_yingmeng;
  const wingPhase = telemetry?.fly.wing_phase ?? 0;
  const vx = telemetry?.fly.vx ?? 0;
  const tiltDeg = Math.max(-10, Math.min(10, vx * 11));
  const spark = telemetry?.fly.showoff_spark ?? false;
  const autopilot = telemetry?.autopilot ?? false;
  const rescue = telemetry?.rescue_active ?? false;
  const grade = telemetry?.style.grade ?? "--";
  const ringCls = SKIN_RING[telemetry?.skin_id ?? "cyber_cyan"] ?? SKIN_RING.cyber_cyan;

  const triggerReact = (act: "pet" | "poke") => {
    setReactAnim(act === "pet" ? "happy" : "poke");
    onInteract?.(act);
    setTimeout(() => setReactAnim("none"), 700);
  };

  return (
    <div
      className={`glass-panel rounded-2xl ${compact ? "p-3" : "p-4"} relative overflow-hidden transition-all`}
      style={{
        borderColor: rescue ? "rgba(250, 204, 21, 0.8)" : spark ? "rgba(244, 114, 182, 0.7)" : undefined,
      }}
    >
      <div
        className="pointer-events-none absolute -top-10 -left-10 w-40 h-40 rounded-full blur-2xl opacity-65"
        style={{ background: rescue ? "rgba(250,204,21,0.5)" : skin.aura }}
      />

      <div className="relative flex items-center gap-3.5">
        {/* Interactive Painted Esports Fruit-Fly King Mascot */}
        <button
          type="button"
          onClick={() => triggerReact("pet")}
          title="点击摸摸果蝇王脑袋触发互动语音！"
          className="relative flex-shrink-0 w-20 h-20 flex items-center justify-center cursor-pointer group"
          style={{
            transform:
              reactAnim === "happy"
                ? "scale(1.12) translateY(-5px)"
                : reactAnim === "poke"
                ? "rotate(-14deg) scale(0.92)"
                : `translateY(${wingPhase * 2.0}px) rotate(${tiltDeg}deg)`,
            transition: "transform 110ms ease-out",
          }}
        >
          {(spark || grade === "SSS" || reactAnim === "happy") && (
            <div
              className="absolute -inset-1 rounded-2xl border-2 animate-spark pointer-events-none"
              style={{ borderColor: grade === "SSS" ? "#facc15" : skin.wingStroke }}
            />
          )}
          <img
            src="./art/mascot_flyking.jpg"
            alt="FlyKing Mascot"
            className={`w-20 h-20 rounded-2xl object-cover border-2 ${ringCls} group-hover:brightness-110`}
            style={{ filter: SKIN_FILTER[telemetry?.skin_id ?? "cyber_cyan"] ?? "none" }}
          />
          {reactAnim === "happy" && (
            <span className="absolute -top-2 -right-2 text-sm animate-bounce">💖</span>
          )}
          {reactAnim === "poke" && (
            <span className="absolute -top-2 -right-2 text-sm animate-bounce">💢</span>
          )}
          {grade === "SSS" && reactAnim === "none" && (
            <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-black bg-gradient-to-r from-amber-300 to-pink-400 text-slate-950 shadow-lg">
              KING
            </span>
          )}
        </button>

        {/* Status + Live Speech Bubble + Quick Pet/Poke Buttons */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-extrabold tracking-wider text-cyan-300">{skin.name}</span>
              {rescue ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/45">
                  <ShieldAlert className="w-3 h-3" /> 紧急救场中
                </span>
              ) : autopilot ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/35">
                  <Zap className="w-3 h-3" /> {geekMode ? "纯连接组代打" : "果蝇代打中"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-700/70 text-slate-200 border border-slate-600">
                  玩家手操中
                </span>
              )}
              {grade === "SSS" && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-yellow-400/20 text-yellow-300 border border-yellow-400/45">
                  <Sparkles className="w-2.5 h-2.5" /> SSS
                </span>
              )}
            </div>

            {onInteract && !compact && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => triggerReact("pet")}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-pink-500/20 hover:bg-pink-500/35 text-pink-200 border border-pink-400/35"
                >
                  <Heart className="w-2.5 h-2.5" /> 摸头
                </button>
                <button
                  onClick={() => triggerReact("poke")}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/35"
                >
                  <Hand className="w-2.5 h-2.5" /> 戳它
                </button>
              </div>
            )}
          </div>

          <div className="mt-1.5 text-xs leading-snug text-slate-100 bg-slate-900/80 border border-cyan-500/30 rounded-xl px-2.5 py-1.5">
            {latestSelfQuote || "果蝇王就位啦！锁定你的游戏后按 F8 随时喊本王空降兜底喵~"}
          </div>
        </div>
      </div>
    </div>
  );
};

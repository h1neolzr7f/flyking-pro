import React from "react";
import { TelemetryPacket } from "../types/flyking";
import { Flame } from "lucide-react";

interface Props {
  telemetry: TelemetryPacket | null;
}

const GRADE_STYLE: Record<string, { label: string; gradient: string; ring: string }> = {
  "--": { label: "STANDBY · 等待接入游戏", gradient: "from-slate-400 to-slate-500", ring: "border-slate-700/70" },
  SSS: { label: "SMOKIN' SEXY FLY!", gradient: "from-yellow-300 via-pink-400 to-cyan-300", ring: "border-yellow-400/70" },
  SS: { label: "SUPREME FLY", gradient: "from-cyan-300 via-sky-400 to-indigo-400", ring: "border-cyan-400/60" },
  S: { label: "SAVAGE MICRO-DODGE", gradient: "from-emerald-300 to-cyan-400", ring: "border-emerald-400/50" },
  A: { label: "ACE DODGER", gradient: "from-sky-300 to-blue-400", ring: "border-sky-400/40" },
  B: { label: "BRISK FLIGHT", gradient: "from-indigo-300 to-purple-400", ring: "border-indigo-400/40" },
  C: { label: "WARMING UP", gradient: "from-slate-300 to-slate-400", ring: "border-slate-500/40" },
  D: { label: "DANGER!", gradient: "from-rose-400 to-orange-400", ring: "border-rose-500/50" },
};

export const StyleMeterWidget: React.FC<Props> = ({ telemetry }) => {
  const st = telemetry?.style;
  const active = Boolean(st?.active && st.grade !== "--");
  const grade = active ? (st?.grade ?? "--") : "--";
  const score = active ? (st?.score ?? 0) : 0;
  const theme = GRADE_STYLE[grade] ?? GRADE_STYLE["--"];

  return (
    <div className={`glass-panel rounded-2xl p-3.5 border ${theme.ring} relative overflow-hidden`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-400">
            <Flame className={`w-3.5 h-3.5 ${active ? "text-amber-400" : "text-slate-500"}`} />
            <span>{theme.label}</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-4xl font-black italic tracking-tight bg-gradient-to-r ${theme.gradient} bg-clip-text text-transparent ${
                grade === "SSS" ? "sss-glow" : ""
              }`}
            >
              {grade}
            </span>
            <span className="text-sm font-mono font-bold text-slate-300">
              {active ? `${score.toFixed(1)} pt` : "待命"}
            </span>
          </div>
        </div>

        <div className="text-right">
          <div className="text-[10px] font-mono text-slate-400 uppercase">极限擦弹连击</div>
          <div className="text-2xl font-black font-mono text-cyan-300">
            {active ? `x${st?.graze_combo ?? 0}` : "--"}
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            {active ? `总擦弹 ${st?.total_graze ?? 0} · 失误 ${st?.total_hits ?? 0}` : "锁定游戏后实时统计"}
          </div>
        </div>
      </div>

      <div className="mt-2.5 h-2 rounded-full bg-slate-900 overflow-hidden">
        <div
          className={`h-full bg-gradient-to-r ${theme.gradient} transition-all duration-150`}
          style={{ width: active ? `${Math.min(100, Math.max(4, score))}%` : "0%" }}
        />
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[10px] font-mono">
        <div className="bg-slate-950/70 rounded-lg py-1 px-1.5 border border-slate-800">
          <div className="text-slate-400">操作顺滑</div>
          <div className="text-emerald-300 font-bold">{active ? `${(st?.smoothness ?? 0).toFixed(0)}%` : "--"}</div>
        </div>
        <div className="bg-slate-950/70 rounded-lg py-1 px-1.5 border border-slate-800">
          <div className="text-slate-400">输出对准</div>
          <div className="text-cyan-300 font-bold">{active ? `${(st?.boss_align_pct ?? 0).toFixed(0)}%` : "--"}</div>
        </div>
        <div className="bg-slate-950/70 rounded-lg py-1 px-1.5 border border-slate-800">
          <div className="text-slate-400">贴墙躲避</div>
          <div className="text-amber-300 font-bold">{active ? `${(st?.edge_pct ?? 0).toFixed(1)}%` : "--"}</div>
        </div>
      </div>
    </div>
  );
};

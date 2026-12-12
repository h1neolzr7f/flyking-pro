/**
 * Authentic Drosophila Hexagonal Ommatidia Compound Eye + 8-Way Escape Star!
 * Replaces generic square grid with genuine biological hexagonal ommatidia honeycomb!
 */

import React from "react";
import { TelemetryPacket } from "../types/flyking";
import { Eye, Cpu } from "lucide-react";

interface Props {
  telemetry: TelemetryPacket | null;
  compact?: boolean;
  geekMode?: boolean;
}

function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export const CompoundRadarWidget: React.FC<Props> = ({ telemetry, compact = false, geekMode = false }) => {
  const fttc = telemetry?.neuro.fovea_ttc ?? Array.from({ length: 8 }, () => Array(8).fill(0));
  const fdens = telemetry?.neuro.fovea_dens ?? Array.from({ length: 8 }, () => Array(8).fill(0));
  const clr = telemetry?.neuro.sector_clearance ?? Array(17).fill(1);
  const dns = telemetry?.neuro.dn_top16 ?? Array(8).fill(0);

  const rayDirs = [
    [0, -1], [0.71, -0.71], [1, 0], [0.71, 0.71],
    [0, 1], [-0.71, 0.71], [-1, 0], [-0.71, -0.71],
  ];

  const minDist = telemetry?.neuro.min_dist;
  const distText = minDist !== undefined && minDist < 900 ? `${minDist.toFixed(1)}px` : "安全";

  const hexR = 6.2;
  const dx = hexR * Math.sqrt(3) * 1.04;
  const dy = hexR * 1.56;

  return (
    <div className={`glass-panel rounded-2xl ${compact ? "p-3" : "p-3.5"} space-y-2.5`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <Eye className="w-3.5 h-3.5" />
          <span>{geekMode ? "六角复眼小眼阵 (LPLC2 + LC10)" : "果蝇六角蜂窝复眼雷达"}</span>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
          {geekMode && <span className="text-emerald-400">Dale 0翻转</span>}
          <span>{telemetry?.neuro.infer_ms?.toFixed(1) ?? "1.0"}ms</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 items-center">
        {/* Authentic Hexagonal Ommatidia Honeycomb */}
        <div className="flex flex-col items-center">
          <svg
            viewBox="0 0 110 92"
            className="w-[126px] h-[102px] bg-slate-950/85 rounded-xl border border-rose-500/25 p-1"
          >
            {fttc.map((row, r) =>
              row.map((vt, c) => {
                const vd = fdens[r]?.[c] ?? 0;
                const cx = 11 + c * dx + (r % 2 === 1 ? dx * 0.5 : 0);
                const cy = 10 + r * dy;
                const red = Math.min(255, Math.round(vt * 265));
                const cyan = Math.min(230, Math.round(vd * 210));
                const fill =
                  red > 22 || cyan > 22
                    ? `rgb(${Math.max(24, red)}, ${Math.max(26, Math.round(cyan * 0.85))}, ${Math.max(46, cyan)})`
                    : "rgba(30, 41, 59, 0.58)";
                return (
                  <polygon
                    key={`${r}-${c}`}
                    points={hexPoints(cx, cy, hexR * 0.94)}
                    fill={fill}
                    stroke={red > 85 ? "#fb7185" : "rgba(71, 85, 105, 0.65)"}
                    strokeWidth={red > 85 ? "1.1" : "0.6"}
                  />
                );
              })
            )}
          </svg>
          <span className="mt-1 text-[10px] text-slate-400 font-mono">
            {geekMode ? "LPLC2 危距 / LC10 密度" : "六角小眼 · 红=致命 青=密集"}
          </span>
        </div>

        {/* 8-Way Escape Safety Star */}
        <div className="flex flex-col items-center">
          <svg viewBox="0 0 100 100" className="w-[102px] h-[102px] bg-slate-950/85 rounded-xl border border-slate-800 p-1">
            <circle cx="50" cy="50" r="38" fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx="50" cy="50" r="20" fill="none" stroke="#1e293b" strokeWidth="1" />
            {rayDirs.map(([rx, ry], i) => {
              const cVal = Math.max(0.08, Math.min(1, clr[i + 1] ?? 1));
              const len = 10 + cVal * 32;
              const color = cVal > 0.65 ? "#34d399" : cVal > 0.35 ? "#facc15" : "#f43f5e";
              return (
                <line
                  key={i}
                  x1="50" y1="50" x2={50 + rx * len} y2={50 + ry * len}
                  stroke={color} strokeWidth="3.2" strokeLinecap="round"
                />
              );
            })}
            <circle cx="50" cy="50" r="4.5" fill="#38bdf8" />
          </svg>
          <span className="mt-1 text-[10px] text-slate-400 font-mono">
            {geekMode ? `最近弹距: ${distText}` : `八方向逃生雷达 (${distText})`}
          </span>
        </div>
      </div>

      {!compact && (
        <div className="space-y-1 pt-1 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span className="flex items-center gap-1">
              <Cpu className="w-3 h-3 text-cyan-400" />
              {geekMode ? "降维运动神经元 (DN00–DN07)" : "果蝇大脑运动指令活跃度"}
            </span>
            <span>能量 {telemetry?.neuro.dn_energy.toFixed(1) ?? "0.0"}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {dns.slice(0, 8).map((val, idx) => {
              const pct = Math.min(100, Math.abs(val) * 34);
              const pos = val >= 0;
              return (
                <div key={idx} className="flex items-center gap-1.5 text-[10px] font-mono">
                  <span className="text-slate-500 w-7">{geekMode ? `DN${idx}` : `脑区${idx + 1}`}</span>
                  <div className="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden flex items-center">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${pos ? "bg-cyan-400" : "bg-pink-400"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

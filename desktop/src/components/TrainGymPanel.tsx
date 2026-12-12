import React, { useEffect, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Cloud,
  Eye,
  Flame,
  Play,
  Shield,
  Sparkles,
  Square,
  Zap,
} from "lucide-react";

interface TrainerStatus {
  state: "idle" | "running" | "watching" | "completed" | "stopped" | "error";
  mode: string;
  name: string;
  base_brain_id: string;
  generation: number;
  total_generations: number;
  best_fitness: number;
  baseline_fitness: number;
  survival_pct: number;
  avg_style: number;
  boss_align_pct: number;
  dale_violations: number;
  demo_frames: number;
  elapsed_s: number;
  output_brain_id: string;
  output_ckpt: string;
  message: string;
  history: Array<{ gen: number; fitness: number; surv: number }>;
}

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  currentBrainId: string;
  availableBrains: Array<{ id: string; name: string; badge?: string }>;
  onEquipBrain: (brainId: string) => Promise<void>;
  onReloadPlugins: () => Promise<void>;
}

export const TrainGymPanel: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  currentBrainId,
  availableBrains,
  onEquipBrain,
  onReloadPlugins,
}) => {
  const [flyName, setFlyName] = useState("猛攻博丽蝇");
  const [baseBrain, setBaseBrain] = useState(currentBrainId || "L2_slim2k_noMB");
  const [aggression, setAggression] = useState(82);
  const [caution, setCaution] = useState(74);
  const [grazeGreed, setGrazeGreed] = useState(68);
  const [bombReflex, setBombReflex] = useState(65);
  const [preset, setPreset] = useState<"quick" | "pro">("quick");
  const [status, setStatus] = useState<TrainerStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const fetchStatus = async () => {
    try {
      const r = await fetch(`${backendBase}/api/trainer/status`, { headers: apiHeaders() });
      if (r.ok) {
        const d = (await r.json()) as TrainerStatus;
        setStatus(d);
      }
    } catch {
      // ignore transient poll errors
    }
  };

  useEffect(() => {
    fetchStatus();
    const id = window.setInterval(fetchStatus, 1000);
    return () => window.clearInterval(id);
  }, [backendBase]);

  const startGym = async () => {
    setErr(null);
    try {
      const r = await fetch(`${backendBase}/api/trainer/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...apiHeaders() },
        body: JSON.stringify({
          name: flyName,
          base_brain_id: baseBrain,
          aggression: aggression / 100,
          caution: caution / 100,
          graze_greed: grazeGreed / 100,
          bomb_reflex: bombReflex / 100,
          generations: preset === "quick" ? 10 : 25,
          eval_steps: preset === "quick" ? 300 : 480,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.detail || "启动特训失败");
        return;
      }
      setStatus(d.trainer);
    } catch (e) {
      setErr(String(e));
    }
  };

  const stopGym = async () => {
    await fetch(`${backendBase}/api/trainer/stop`, { method: "POST", headers: apiHeaders() });
    fetchStatus();
  };

  const startWatch = async () => {
    setErr(null);
    try {
      const r = await fetch(`${backendBase}/api/trainer/watch_start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...apiHeaders() },
        body: JSON.stringify({ name: `${flyName}_亲传版`, base_brain_id: baseBrain }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.detail || "启动示范失败");
        return;
      }
      setStatus(d.trainer);
    } catch (e) {
      setErr(String(e));
    }
  };

  const finishWatch = async () => {
    setErr(null);
    try {
      const r = await fetch(`${backendBase}/api/trainer/watch_finish`, {
        method: "POST",
        headers: apiHeaders(),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.detail || "示范学习失败");
        return;
      }
      setStatus(d.trainer);
      await onReloadPlugins();
    } catch (e) {
      setErr(String(e));
    }
  };

  const isRunning = status?.state === "running";
  const isWatching = status?.state === "watching";
  const pct =
    status && status.total_generations > 0
      ? Math.min(100, Math.round((status.generation / status.total_generations) * 100))
      : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Gamified Personality Training Sliders */}
      <div className="lg:col-span-7 rounded-2xl border border-rose-500/30 bg-slate-950/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-amber-300 flex items-center gap-2">
              <Flame className="w-5 h-5 text-rose-400" />
              果蝇道馆 · 零代码培育你的专属果蝇
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              在预训练好的真果蝇连接组基础上继续微调，全程锁死 Dale 定律（0 符号翻转），训完自动保存为可分享 `.npz` 脑卡带！
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Dale 符号锁 ✓
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-slate-300 font-semibold block mb-1">给新果蝇起个帅名</label>
            <input
              value={flyName}
              onChange={(e) => setFlyName(e.target.value)}
              disabled={isRunning || isWatching}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white focus:border-cyan-400 outline-none"
              placeholder="例如：猛攻博丽蝇 / 极速穿针蝇"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300 font-semibold block mb-1">继承哪套果蝇大脑底模</label>
            <select
              value={baseBrain}
              onChange={(e) => setBaseBrain(e.target.value)}
              disabled={isRunning || isWatching}
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white focus:border-cyan-400 outline-none"
            >
              {availableBrains.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4 Beginner Personality Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {[
            { label: "🔥 进攻欲望（贴脸对轴打 Boss）", val: aggression, set: setAggression, col: "accent-rose-500" },
            { label: "🛡️ 保命谨慎（弹幕安全距离）", val: caution, set: setCaution, col: "accent-emerald-400" },
            { label: "✨ 擦弹贪分（贴弹微操刷分）", val: grazeGreed, set: setGrazeGreed, col: "accent-amber-400" },
            { label: "💥 决死炸弹（危急瞬间放雷）", val: bombReflex, set: setBombReflex, col: "accent-cyan-400" },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-200 font-semibold">{s.label}</span>
                <span className="font-mono font-bold text-cyan-300">{s.val}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={s.val}
                disabled={isRunning || isWatching}
                onChange={(e) => s.set(Number(e.target.value))}
                className={`w-full cursor-pointer ${s.col}`}
              />
            </div>
          ))}
        </div>

        {/* Duration Preset & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            onClick={() => setPreset("quick")}
            disabled={isRunning || isWatching}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
              preset === "quick"
                ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            ⚡ 快速特训 (10 代 · 约 30 秒)
          </button>
          <button
            onClick={() => setPreset("pro")}
            disabled={isRunning || isWatching}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
              preset === "pro"
                ? "bg-amber-500/20 border-amber-400 text-amber-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            🏆 深度演化 (25 代 · 约 2 分钟)
          </button>

          {!isRunning ? (
            <button
              onClick={startGym}
              disabled={isWatching}
              className="ml-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-slate-950 font-extrabold text-sm flex items-center gap-2 shadow-lg shadow-rose-500/25 disabled:opacity-40"
            >
              <Play className="w-4 h-4 fill-current" />
              开始培育专属果蝇
            </button>
          ) : (
            <button
              onClick={stopGym}
              className="ml-auto px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center gap-2"
            >
              <Square className="w-4 h-4 fill-current" />
              提前收尾并保存
            </button>
          )}
        </div>

        {/* Live Training Progress */}
        {status && (
          <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                <Brain className="w-4 h-4" />
                {status.message}
              </span>
              <span className="font-mono text-slate-400">{status.elapsed_s.toFixed(1)}s</span>
            </div>

            {status.mode === "personality_es" && status.total_generations > 0 && (
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-rose-400 to-amber-400 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">演化代数</div>
                <div className="text-sm font-mono font-bold text-white">
                  {status.generation}/{status.total_generations || "-"}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">综合战力</div>
                <div className="text-sm font-mono font-bold text-amber-300">{status.best_fitness.toFixed(1)}</div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">生存率 / 对轴</div>
                <div className="text-sm font-mono font-bold text-emerald-300">
                  {status.survival_pct.toFixed(0)}% / {status.boss_align_pct.toFixed(0)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2">
                <div className="text-[10px] text-slate-400">Dale 翻转</div>
                <div className="text-sm font-mono font-bold text-cyan-300">{status.dale_violations} 次</div>
              </div>
            </div>

            {status.output_brain_id && (status.state === "completed" || status.state === "stopped") && (
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2">
                <span className="text-xs text-emerald-200 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  新果蝇脑卡带已保存：`{status.output_brain_id}.npz`
                </span>
                <button
                  onClick={async () => {
                    await onReloadPlugins();
                    await onEquipBrain(status.output_brain_id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs flex items-center gap-1"
                >
                  <Zap className="w-3.5 h-3.5" />
                  立刻装备出战！
                </button>
              </div>
            )}
          </div>
        )}

        {err && <div className="text-xs text-rose-400 font-semibold">⚠ {err}</div>}
      </div>

      {/* Right: Watch-Me-Play Pure-Vision Imitation + Open in Colab */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl border border-cyan-500/30 bg-slate-950/80 p-5 space-y-3">
          <h3 className="text-base font-extrabold text-cyan-300 flex items-center gap-2">
            <Eye className="w-5 h-5" />
            师父带徒弟 · 纯视觉看你手打偷师
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            导入了一款新游戏想让果蝇秒懂它的弹速和走位？点下面按钮后，切回你的游戏自己手打 <b className="text-amber-300">15~30 秒</b>，果蝇用纯视觉复眼盯着你学习走位习惯，一键生成专属适配大脑！
          </p>

          {!isWatching ? (
            <button
              onClick={startWatch}
              disabled={isRunning}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Eye className="w-4 h-4" />
              开始观摩：让果蝇看我打一局！
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-cyan-500/15 border border-cyan-400/40 p-3 flex items-center justify-between">
                <span className="text-xs text-cyan-200 font-bold animate-pulse">
                  👁️ 果蝇正在盯屏幕偷师中...
                </span>
                <span className="font-mono text-sm font-extrabold text-amber-300">
                  已收录 {status?.demo_frames ?? 0} 帧
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={finishWatch}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  结束示范并微调果蝇！
                </button>
                <button
                  onClick={stopGym}
                  className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-slate-950/80 p-5 space-y-3">
          <h3 className="text-base font-extrabold text-amber-300 flex items-center gap-2">
            <Cloud className="w-5 h-5" />
            零显卡？一键云端 Colab GPU 超进化
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            想用 GPU 跑几百代深度演化或用自己录的新游戏素材微调 <b className="text-cyan-300">复眼 ONNX 视觉模型</b>？点击直接打开官方零配置 Colab 笔记本，训完把 `.npz` / `.onnx` 拖进 `plugins/` 目录立刻生效！
          </p>
          <a
            href="https://colab.research.google.com/github/h1neolzr7f/flyking-pro/blob/main/notebooks/train_flyking_colab.ipynb"
            target="_blank"
            rel="noreferrer"
            className="w-full py-2.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 font-extrabold text-sm flex items-center justify-center gap-2 transition"
          >
            <Shield className="w-4 h-4" />
            打开官方 Colab 免费/Pro 一键训练本 →
          </a>
        </div>
      </div>
    </div>
  );
};

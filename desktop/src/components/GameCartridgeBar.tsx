import React, { useEffect, useState } from "react";
import { Download, Gamepad2, Plus, Trash2, Upload } from "lucide-react";

export interface GameCartridge {
  id: string;
  profile_id: string;
  title: string;
  genre: string;
  vision_mode: string;
  key_scheme: string;
  custom_keymap?: Record<string, string>;
  auto_shoot: boolean;
  auto_focus?: boolean;
  recommended_brain: string;
  playstyle?: string;
  crop_frac: [number, number, number, number];
  match_keywords: string[];
  locked_player_rgb?: [number, number, number] | null;
  tagline: string;
  builtin?: boolean;
}

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  hasAttachedWindow: boolean;
  attachedTitle: string;
  onApplyCartridge: (cart: GameCartridge) => Promise<void>;
}

export const GameCartridgeBar: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  hasAttachedWindow,
  attachedTitle,
  onApplyCartridge,
}) => {
  const [carts, setCarts] = useState<GameCartridge[]>([]);
  const [customTitle, setCustomTitle] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const loadCarts = async () => {
    try {
      const r = await fetch(`${backendBase}/api/games/cartridges`, { headers: apiHeaders() });
      if (r.ok) {
        const d = await r.json();
        setCarts(d.cartridges || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadCarts();
  }, [backendBase]);

  const handleSaveCurrent = async () => {
    const title = customTitle.trim() || attachedTitle || "我的弹幕游戏卡带";
    const r = await fetch(`${backendBase}/api/games/cartridges/save_current`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...apiHeaders() },
      body: JSON.stringify({ title }),
    });
    const d = await r.json();
    if (r.ok) {
      setCarts(d.cartridges || []);
      setCustomTitle("");
      setNotice(`已保存「${title}」为可分享游戏卡带！下次打开一键套用~`);
    } else {
      setNotice(`保存失败：${d.detail || "请先锁定一个真实游戏窗口"}`);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const r = await fetch(`${backendBase}/api/games/cartridges/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...apiHeaders() },
        body: JSON.stringify(parsed),
      });
      const d = await r.json();
      if (r.ok) {
        setCarts(d.cartridges || []);
        setNotice(`已成功导入社区游戏卡带「${d.cartridge.title}」！`);
      }
    } catch {
      setNotice("JSON 卡带格式有误，请确认是 FlyKing Pro 导出的游戏卡带文件。");
    } finally {
      e.target.value = "";
    }
  };

  const handleExport = (cart: GameCartridge) => {
    const blob = new Blob([JSON.stringify(cart, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cart.id}_flyking_cartridge.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    const r = await fetch(`${backendBase}/api/games/cartridges/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: apiHeaders(),
    });
    if (r.ok) {
      const d = await r.json();
      setCarts(d.cartridges || []);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-slate-950/80 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-indigo-300 flex items-center gap-2">
            <Gamepad2 className="w-4 h-4" />
            游戏卡带库 · 支持玩家自备官方正版（TH06–TH19 / Steam）+ 开源东方（共 21 款内置）
          </h3>
          <p className="text-[11px] text-slate-400">
            打开你本地下载的官方正版东方或任意单机游戏，点击上方「扫描窗口」即自动匹配卡带，100% 纯视觉看屏、绝不改动原版游戏文件；冷门游戏框选一次即可存卡带分享！
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" />
            导入卡带 (.json)
            <input type="file" accept=".json" className="hidden" onChange={handleImportJson} />
          </label>
        </div>
      </div>

      {/* Free Legal Open-Source Touhou / Danmaku Download Hub for Beginners */}
      <div className="rounded-xl bg-indigo-950/35 border border-indigo-500/30 p-2.5 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-extrabold text-amber-300 shrink-0">🆓 还没装游戏？免费开源东方推荐：</span>
        {[
          { name: "泰西 Taisei v1.4.6 (MIT 全6关)", url: "https://github.com/taisei-project/taisei/releases" },
          { name: "LuaSTG Sub (中文同人引擎)", url: "https://github.com/Legacy-LuaSTG-Engine/LuaSTG-Sub/releases" },
          { name: "东方弹幕风 ph3sx", url: "https://github.com/Natashi/Touhou-Danmakufu-ph3sx/releases" },
          { name: "rRootage (BSD 弹幕 Boss Rush)", url: "https://github.com/pelya/rrootage" },
        ].map((g) => (
          <a
            key={g.name}
            href={g.url}
            target="_blank"
            rel="noreferrer"
            className="px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400/50 text-cyan-200 font-semibold transition"
          >
            {g.name} ↗
          </a>
        ))}
      </div>

      {/* Save currently calibrated window as a new cartridge */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
        <input
          value={customTitle}
          onChange={(e) => setCustomTitle(e.target.value)}
          placeholder={hasAttachedWindow ? `给当前游戏起卡带名（默认：${attachedTitle}）` : "先在上方扫描锁定一个游戏窗口，就能一键存卡带~"}
          className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-400"
        />
        <button
          onClick={handleSaveCurrent}
          disabled={!hasAttachedWindow}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 font-extrabold text-xs flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          把当前游戏存成卡带
        </button>
      </div>

      {notice && <div className="text-xs text-amber-300 font-semibold">{notice}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
        {carts.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-slate-800 hover:border-cyan-400/50 bg-slate-900/80 p-3 flex flex-col justify-between gap-2 transition"
          >
            <div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-extrabold text-white truncate">{c.title}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                    c.builtin ? "bg-slate-800 text-slate-300" : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                  }`}
                >
                  {c.builtin ? c.genre : "玩家自制"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{c.tagline}</p>
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              <button
                onClick={() => onApplyCartridge(c)}
                className="flex-1 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold"
              >
                套用这套视觉配置
              </button>
              <button
                onClick={() => handleExport(c)}
                title="导出分享 JSON"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              {!c.builtin && (
                <button
                  onClick={() => handleDelete(c.id)}
                  title="删除自制卡带"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

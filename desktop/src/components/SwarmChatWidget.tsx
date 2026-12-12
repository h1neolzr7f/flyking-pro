import React, { useState } from "react";
import { CommentaryMessage } from "../types/flyking";
import { MessageSquareHeart, Send, Volume2 } from "lucide-react";

interface Props {
  messages: CommentaryMessage[];
  maxItems?: number;
  compact?: boolean;
  onInteract?: (action: "pet" | "poke" | "praise" | "chat", text?: string) => void;
}

export const SwarmChatWidget: React.FC<Props> = ({ messages, maxItems = 6, compact = false, onInteract }) => {
  const [draft, setDraft] = useState("");
  const list = messages.slice(-maxItems);

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t || !onInteract) return;
    onInteract("chat", t);
    setDraft("");
  };

  return (
    <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-pink-300">
          <MessageSquareHeart className="w-3.5 h-3.5" />
          <span>蝇友电玩直播间</span>
        </div>
        <span className="text-[10px] font-mono text-slate-400">8 位观众实时围观</span>
      </div>

      <div className="space-y-1.5 max-h-48 overflow-y-auto cyber-scroll pr-1">
        {list.length === 0 ? (
          <div className="text-xs text-slate-400 py-3 text-center">
            观众席已就位！你手操秀操作或按 F8 喊救场，果蝇都会实时夸你起哄~
          </div>
        ) : (
          list.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-2.5 py-1.5 text-xs border transition-all ${
                m.is_self
                  ? "bg-gradient-to-r from-cyan-950/80 to-pink-950/50 border-cyan-400/40"
                  : "bg-slate-950/65 border-slate-800/90"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold truncate" style={{ color: m.color }}>
                    {m.speaker}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800/90 text-slate-300 font-mono">
                    {m.tag}
                  </span>
                </div>
                {m.is_self && <Volume2 className="w-3 h-3 text-cyan-300 flex-shrink-0" />}
              </div>
              <div className="mt-0.5 text-slate-100 leading-snug">{m.text}</div>
            </div>
          ))
        )}
      </div>

      {/* Quick interaction bar & chat input (non-compact mode) */}
      {onInteract && !compact && (
        <form onSubmit={sendChat} className="pt-1.5 border-t border-slate-800/80 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onInteract("praise", "干得漂亮果蝇王！")}
            className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/35 flex-shrink-0"
          >
            👍 夸它
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="发条弹幕和果蝇聊天..."
            className="flex-1 min-w-0 bg-slate-950/90 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            className="p-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
};

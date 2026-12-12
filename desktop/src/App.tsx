import React, { useCallback, useEffect, useRef, useState } from "react";
import { CommentaryMessage, HighlightClip, PlayStyle, StatusPayload, TelemetryPacket } from "./types/flyking";
import { soundEngine } from "./audio/sfxEngine";
import { StudioApp } from "./studio/StudioApp";
import { OverlayHUD } from "./overlay/OverlayHUD";

const params = new URLSearchParams(window.location.search);
const IS_OVERLAY_MODE = params.get("mode") === "overlay";
const BACKEND_BASE = window.flykingElectron?.backendUrl ?? (window.location.protocol === "file:" ? "http://127.0.0.1:8765" : "");
const WS_URL =
  window.flykingElectron?.wsUrl ??
  (window.location.protocol === "file:"
    ? "ws://127.0.0.1:8765/ws"
    : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws`);
const API_TOKEN = window.flykingElectron?.apiToken ?? "";

export const App: React.FC = () => {
  const [connected, setConnected] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryPacket | null>(null);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [messages, setMessages] = useState<CommentaryMessage[]>([]);
  const [highlights, setHighlights] = useState<HighlightClip[]>([]);
  const [hotkeyWarnings, setHotkeyWarnings] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [bioAudioOn, setBioAudioOn] = useState(false);
  const [sfxVol, setSfxVol] = useState(0.7);
  const [voiceVol, setVoiceVol] = useState(0.85);

  const wsRef = useRef<WebSocket | null>(null);
  const seenMsgIds = useRef<Set<number>>(new Set());
  const keysHeld = useRef<Set<string>>(new Set());

  const apiHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (API_TOKEN) h["X-FlyKing-Token"] = API_TOKEN;
    return h;
  }, []);

  // Load hotkey conflict warnings & sync F10 overlay visibility from Electron main process
  useEffect(() => {
    window.flykingElectron?.getHotkeyWarnings?.().then((w) => setHotkeyWarnings(w || [])).catch(() => {});
    const off = window.flykingElectron?.onOverlayVisibility?.((vis) => setOverlayOpen(vis));
    return () => {
      off?.();
    };
  }, []);

  const callApi = useCallback(
    async (path: string, body?: Record<string, unknown>) => {
      try {
        const res = await fetch(`${BACKEND_BASE}${path}`, {
          method: "POST",
          headers: apiHeaders(),
          body: JSON.stringify(body ?? {}),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = data?.detail || data?.error || `操作失败 (${res.status})`;
          setApiError(msg);
          setTimeout(() => setApiError(null), 4500);
          return;
        }
        setApiError(null);
        if (data && data.catalog) {
          setStatus(data);
          if (data.highlights) setHighlights(data.highlights);
        }
      } catch {
        // Transient startup error
      }
    },
    [apiHeaders]
  );

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_BASE}/api/status`, { headers: apiHeaders() });
      if (res.ok) {
        const data: StatusPayload = await res.json();
        setStatus(data);
        setHighlights(data.highlights ?? []);
      }
    } catch {}
  }, [apiHeaders]);

  const handleCaptureHighlight = useCallback(async () => {
    await callApi("/api/highlights/capture", {});
    setTimeout(refreshStatus, 1800);
  }, [callApi, refreshStatus]);

  // Single-channel SFX & voice player (fixes double SFX playback & supports async tts_ready!)
  const processNewMessage = useCallback((m: CommentaryMessage) => {
    if (seenMsgIds.current.has(m.id)) return;
    seenMsgIds.current.add(m.id);
    setMessages((prev) => [...prev.slice(-28), m]);

    // Play audio in Studio (or in Overlay if Studio is hidden/minimized)
    const shouldPlayAudio = !IS_OVERLAY_MODE;
    if (shouldPlayAudio) {
      if (m.sfx === "rank_sss") soundEngine.playRankUp("SSS");
      else if (m.sfx === "boss_kill") soundEngine.playBossKill();
      else if (m.sfx === "takeover") soundEngine.playTakeover();
      else if (m.sfx === "graze_spark") soundEngine.playGrazeSpark();
      if (m.is_self) {
        // Authentic fruit-fly punctuation-driven buzz prosody (嗡嗡嗡！！！ / 嗡？！ / 嗡~♡)
        soundEngine.playFlyBuzzUtterance(m.text, m.id);
      }
    }
  }, []);

  useEffect(() => {
    let closed = false;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;
      ws.onopen = () => {
        setConnected(true);
        refreshStatus();
      };
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retryTimer = window.setTimeout(connect, 1200);
      };
      ws.onerror = () => ws.close();
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === "status") {
            setStatus(data.status);
            setHighlights(data.status.highlights ?? []);
          } else if (data.type === "commentary" && data.message) {
            processNewMessage(data.message);
          } else if (data.type === "tts_ready" && data.audio_url) {
            // Buzz-prosody already played instantaneously for fruit-fly self speech!
          } else if (data.type === "telemetry") {
            const pkt = data as TelemetryPacket;
            setTelemetry(pkt);
            if (!IS_OVERLAY_MODE) {
              soundEngine.updateBioTelemetry(
                pkt.bio?.wingbeat_hz ?? 0,
                pkt.neuro.active_spikes?.length ?? 0,
                pkt.neuro.gf_potential ?? 0
              );
              if (pkt.graze_delta > 0 && (!pkt.new_messages || pkt.new_messages.length === 0)) {
                soundEngine.playGrazeSpark();
              }
              if (pkt.style.rank_up_event && pkt.style.rank_up_event !== "SSS") {
                soundEngine.playRankUp(pkt.style.rank_up_event);
              }
            }
            if (pkt.new_messages?.length) {
              pkt.new_messages.forEach(processNewMessage);
            } else if (pkt.recent_messages?.length && seenMsgIds.current.size === 0) {
              pkt.recent_messages.forEach((m) => seenMsgIds.current.add(m.id));
              setMessages(pkt.recent_messages);
            }
            if (pkt.new_clip) setTimeout(refreshStatus, 1800);
          }
        } catch {}
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [processNewMessage, refreshStatus]);

  // Renderer keyboard listener (ignores INPUT/TEXTAREA/SELECT; skips F6-F9 duplicates inside Electron!)
  useEffect(() => {
    if (IS_OVERLAY_MODE) return;
    const inElectron = Boolean(window.flykingElectron?.isElectron);

    const isFormElem = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };

    const pushManual = () => {
      const k = keysHeld.current;
      const mx = (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0) - (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0);
      const my = (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0) - (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0);
      const focus = k.has("ShiftLeft") || k.has("ShiftRight");
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ cmd: "manual_input", move_x: mx, move_y: my, focus, shoot: true }));
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isFormElem(e.target)) return;
      if (!inElectron) {
        if (e.code === "F8") {
          e.preventDefault();
          callApi("/api/control/autopilot", { enabled: null, rescue_mode: true });
          return;
        }
        if (e.code === "F7") {
          e.preventDefault();
          const order: PlayStyle[] = ["showoff", "zen_lnn", "clutch_rescue"];
          const cur = telemetry?.playstyle ?? "showoff";
          callApi("/api/control/playstyle", { playstyle: order[(order.indexOf(cur) + 1) % order.length] });
          return;
        }
        if (e.code === "F6") {
          e.preventDefault();
          handleCaptureHighlight();
          return;
        }
        if (e.code === "F9") {
          e.preventDefault();
          callApi("/api/control/autopilot", { enabled: false, rescue_mode: false });
          return;
        }
      }
      keysHeld.current.add(e.code);
      pushManual();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isFormElem(e.target)) return;
      keysHeld.current.delete(e.code);
      pushManual();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [callApi, handleCaptureHighlight, telemetry?.playstyle]);

  if (IS_OVERLAY_MODE) {
    return (
      <OverlayHUD
        backendBase={BACKEND_BASE}
        apiHeaders={apiHeaders}
        telemetry={telemetry}
        messages={messages}
        onToggleRescue={() => callApi("/api/control/autopilot", { enabled: null, rescue_mode: true })}
        onCyclePlaystyle={() => {
          const order: PlayStyle[] = ["showoff", "zen_lnn", "clutch_rescue"];
          const cur = telemetry?.playstyle ?? "showoff";
          callApi("/api/control/playstyle", { playstyle: order[(order.indexOf(cur) + 1) % order.length] });
        }}
        onCaptureHighlight={handleCaptureHighlight}
        onEmergencyStop={() => callApi("/api/control/autopilot", { enabled: false, rescue_mode: false })}
        onStimulate={(region) => callApi("/api/brain/stimulate", { region })}
      />
    );
  }

  return (
    <StudioApp
      backendBase={BACKEND_BASE}
      apiHeaders={apiHeaders}
      connected={connected}
      telemetry={telemetry}
      status={status}
      messages={messages}
      highlights={highlights}
      hotkeyWarnings={hotkeyWarnings}
      apiError={apiError}
      overlayOpen={overlayOpen}
      setOverlayOpen={setOverlayOpen}
      sfxOn={sfxOn}
      voiceOn={voiceOn}
      bioAudioOn={bioAudioOn}
      sfxVol={sfxVol}
      voiceVol={voiceVol}
      onToggleSfx={() => {
        soundEngine.sfxEnabled = !sfxOn;
        setSfxOn(!sfxOn);
      }}
      onToggleVoice={() => {
        soundEngine.voiceEnabled = !voiceOn;
        setVoiceOn(!voiceOn);
        callApi("/api/control/voice", { tts_enabled: !voiceOn });
      }}
      onToggleBioAudio={() => {
        const next = !bioAudioOn;
        soundEngine.setBioAudio(next);
        setBioAudioOn(next);
      }}
      onChangeSfxVol={(v) => {
        soundEngine.sfxVolume = v;
        setSfxVol(v);
      }}
      onChangeVoiceVol={(v) => {
        soundEngine.voiceVolume = v;
        setVoiceVol(v);
      }}
      onApi={callApi}
      onCaptureHighlight={handleCaptureHighlight}
    />
  );
};

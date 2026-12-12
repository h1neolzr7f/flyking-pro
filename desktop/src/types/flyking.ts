export type PlayStyle = "showoff" | "zen_lnn" | "clutch_rescue";
export type ChatterLevel = "quiet" | "normal" | "chatty";

export interface CommentaryMessage {
  id: number;
  ts: number;
  speaker: string;
  tag: string;
  text: string;
  color: string;
  is_self: boolean;
  sfx?: string | null;
  audio_url?: string | null;
}

export interface StyleMetrics {
  score: number;
  grade: "--" | "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";
  graze_combo: number;
  total_graze: number;
  total_hits: number;
  smoothness: number;
  boss_align_pct: number;
  edge_pct: number;
  active?: boolean;
  rank_up_event?: string | null;
}

export interface HighlightClip {
  clip_id: string;
  title: string;
  reason: string;
  style_grade: string;
  style_score: number;
  mp4_url: string;
  gif_url: string;
  created_at: number;
  frames: number;
}

export interface TelemetryPacket {
  type: "telemetry";
  frame: number;
  autopilot: boolean;
  auto_rescue_guard?: boolean;
  rescue_active: boolean;
  playstyle: PlayStyle;
  brain_id: string;
  skin_id: string;
  adapter_id: string;
  dales_ok: boolean;
  widgets_enabled: Record<string, boolean>;
  stage: {
    name: string;
    index: number;
    total: number;
    boss_hp: number;
    lives: number;
    arena_w: number;
    arena_h: number;
  };
  fly: {
    px: number;
    py: number;
    bx: number;
    by: number;
    vx: number;
    vy: number;
    focus: boolean;
    wing_phase: number;
    sunglasses: boolean;
    panicked: boolean;
    showoff_spark: boolean;
    trail: [number, number, boolean][];
  };
  neuro: {
    infer_ms: number;
    lplc2_peak: number;
    dn_energy: number;
    min_dist: number;
    danger: number;
    fovea_ttc: number[][];
    fovea_dens: number[][];
    global_ttc: number[][];
    sector_clearance: number[];
    dn_top16: number[];
    active_spikes?: number[];
    left_drive?: number;
    right_drive?: number;
    gf_potential?: number;
  };
  bio?: {
    behavior: "feeding_banana" | "gf_flinch" | "grooming" | "idle_perch" | "focus_hover" | "flight_dodge";
    dopamine: number;
    octopamine: number;
    wingbeat_hz: number;
    banana_active: boolean;
    grooming: boolean;
    flinching: boolean;
  };
  style: StyleMetrics;
  bullets: [number, number, number, number, number?][];
  keys_held?: Record<string, boolean>;
  capture_live?: boolean;
  focus_safe?: boolean;
  focus_guard_reason?: string;
  menu_paused?: boolean;
  new_messages: CommentaryMessage[];
  recent_messages: CommentaryMessage[];
  new_clip?: HighlightClip | null;
  graze_delta: number;
  hits_delta: number;
  boss_defeated: boolean;
}

export interface StatusPayload {
  autopilot: boolean;
  auto_rescue_guard: boolean;
  rescue_active: boolean;
  playstyle: PlayStyle;
  brain_id: string;
  dales_ok: boolean;
  dales_sign_flips: number;
  adapter_id: string;
  attached_game?: {
    hwnd: string;
    window_title: string;
    profile_id: string;
    vision_mode: string;
    key_scheme: string;
    custom_keymap?: Record<string, string>;
    auto_shoot?: boolean;
    auto_focus?: boolean;
    is_elevated?: boolean;
    roi: { left: number; top: number; width: number; height: number };
    window_bounds: { left: number; top: number; width: number; height: number };
    capture_live: boolean;
    focus_guard_reason?: string;
    menu_paused?: boolean;
    locked_player_rgb: [number, number, number] | null;
  } | null;
  diagnostics?: {
    os: string;
    session_type: string;
    is_wayland: boolean;
    display_available: boolean;
    warning?: string | null;
  };
  skin_id: string;
  voice_pack_id: string;
  tts_enabled: boolean;
  chatter_level?: ChatterLevel;
  widgets_enabled: Record<string, boolean>;
  adapters: Array<{
    id: string;
    name: string;
    genre: string;
    description: string;
    supports_real_window: boolean;
    builtin: boolean;
  }>;
  catalog: {
    brains: Array<{
      id: string;
      name: string;
      tagline: string;
      neurons: number;
      synapses: number;
      dns: number;
      badge: string;
    }>;
    voices: Array<{
      id: string;
      name: string;
      badge: string;
      color: string;
      edge_voice: string;
    }>;
    widgets: Array<{
      id: string;
      name: string;
      widgets: Array<{
        id: string;
        name: string;
        description: string;
        enabled: boolean;
        anchor: string;
      }>;
    }>;
  };
  highlights: HighlightClip[];
}

export interface FlySkinTheme {
  id: string;
  name: string;
  tagline: string;
  body: string;
  wing: string;
  wingStroke: string;
  eye: string;
  trail: string;
  aura: string;
}

export const FLY_SKINS: Record<string, FlySkinTheme> = {
  cyber_cyan: {
    id: "cyber_cyan",
    name: "赛博电光蝇",
    tagline: "极光青翼 · 经典弹幕王涂装",
    body: "#facc15",
    wing: "rgba(186, 230, 253, 0.82)",
    wingStroke: "#22d3ee",
    eye: "#ef4444",
    trail: "#22d3ee",
    aura: "rgba(34, 211, 238, 0.35)",
  },
  gold_emperor: {
    id: "gold_emperor",
    name: "黄金弹幕皇",
    tagline: "至尊流金 · SSS 专属王者光环",
    body: "#fef08a",
    wing: "rgba(254, 240, 138, 0.78)",
    wingStroke: "#f59e0b",
    eye: "#f97316",
    trail: "#facc15",
    aura: "rgba(250, 204, 21, 0.4)",
  },
  scarlet_remilia: {
    id: "scarlet_remilia",
    name: "红魔猩红蝇",
    tagline: "绯红恶魔翼 · 致敬东方红魔乡",
    body: "#fda4af",
    wing: "rgba(251, 113, 133, 0.72)",
    wingStroke: "#e11d48",
    eye: "#fff1f2",
    trail: "#fb7185",
    aura: "rgba(244, 63, 94, 0.38)",
  },
  neon_mecha: {
    id: "neon_mecha",
    name: "机甲霓虹蝇",
    tagline: "紫罗兰光子翼 · 零伤外骨骼",
    body: "#e9d5ff",
    wing: "rgba(192, 132, 252, 0.76)",
    wingStroke: "#a855f7",
    eye: "#34d399",
    trail: "#c084fc",
    aura: "rgba(168, 85, 247, 0.38)",
  },
};

declare global {
  interface Window {
    flykingElectron?: {
      isElectron: boolean;
      backendUrl: string;
      wsUrl: string;
      apiToken?: string;
      toggleOverlay: (show: boolean) => Promise<boolean>;
      snapOverlayToBounds: (bounds: { left: number; top: number; width: number; height: number }) => Promise<boolean>;
      setOverlayIgnoreMouse: (ignore: boolean) => void;
      getHotkeyWarnings?: () => Promise<string[]>;
      onOverlayVisibility?: (cb: (visible: boolean) => void) => () => void;
      onOverlayCursor?: (cb: (pt: { x: number; y: number }) => void) => () => void;
    };
  }
}

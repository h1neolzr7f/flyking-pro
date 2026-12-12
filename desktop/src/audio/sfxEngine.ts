/**
 * Zero-dependency Web Audio Arcade SFX + Authentic Drosophila Bio-Acoustics Engine!
 * - Arcade SFX: graze sparks, DMC Style rank-up chords, clutch rescue drops, Boss KOs
 * - Bio-Acoustics (toggleable!):
 *     1. Soft continuous 195-248Hz Drosophila wingbeat hum (pitch tracks live `wingbeat_hz`, silent when perched/grooming!)
 *     2. Subtle electrophysiology patch-clamp "tick/pop" action-potential spike clicks!
 */

class ArcadeSoundEngine {
  private ctx: AudioContext | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private wingOsc: OscillatorNode | null = null;
  private wingGain: GainNode | null = null;

  public sfxEnabled = true;
  public voiceEnabled = true;
  public bioAudioEnabled = false; // Opt-in toggle in header so players can turn on authentic fly hum + spike clicks!
  public sfxVolume = 0.7;
  public voiceVolume = 0.85;
  private lastGrazeMs = 0;
  private lastSpikeMs = 0;
  private lastSpokenMsgId = -1;

  private ensureCtx(): AudioContext | null {
    if (!this.ctx && typeof window !== "undefined") {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setBioAudio(enabled: boolean) {
    this.bioAudioEnabled = enabled;
    if (!enabled && this.wingGain && this.ctx) {
      this.wingGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    }
  }

  /** Update continuous soft 200Hz Drosophila wingbeat hum + electrophysiology spike clicks */
  public updateBioTelemetry(wingbeatHz: number, spikeCount: number, gfPotential: number) {
    if (!this.bioAudioEnabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Soft bandpass-like wingbeat hum (~195-245Hz)
    if (!this.wingOsc || !this.wingGain) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(210, now);
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(220, now);
      filter.Q.setValueAtTime(4.5, now);
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      this.wingOsc = osc;
      this.wingGain = gain;
    }

    if (wingbeatHz > 50) {
      this.wingOsc.frequency.setTargetAtTime(wingbeatHz, now, 0.04);
      this.wingGain.gain.setTargetAtTime(0.022 * this.sfxVolume, now, 0.06);
    } else {
      this.wingGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }

    // 2. Patch-clamp electrophysiology neuron spike clicks
    const perfNow = performance.now();
    const minInterval = gfPotential > 0.65 ? 45 : 95;
    if (spikeCount > 12 && perfNow - this.lastSpikeMs > minInterval) {
      this.lastSpikeMs = perfNow;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(gfPotential > 0.65 ? 2400 : 1100 + Math.random() * 800, now);
      g.gain.setValueAtTime((gfPotential > 0.65 ? 0.035 : 0.014) * this.sfxVolume, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.012);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.015);
    }
  }

  public playGrazeSpark() {
    if (!this.sfxEnabled || this.sfxVolume <= 0.01) return;
    const now = performance.now();
    if (now - this.lastGrazeMs < 80) return;
    this.lastGrazeMs = now;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1400 + Math.random() * 500, t);
    osc.frequency.exponentialRampToValueAtTime(3200, t + 0.045);
    gain.gain.setValueAtTime(0.06 * this.sfxVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public playRankUp(grade: string) {
    if (!this.sfxEnabled || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = grade === "SSS" ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = grade === "SSS" ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(freq, t + i * 0.055);
      gain.gain.setValueAtTime(0.08 * this.sfxVolume, t + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.3);
    });
  }

  public playTakeover() {
    if (!this.sfxEnabled || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.18);
    gain.gain.setValueAtTime(0.09 * this.sfxVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playBossKill() {
    if (!this.sfxEnabled || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, t + idx * 0.06);
      gain.gain.setValueAtTime(0.06 * this.sfxVolume, t + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.35);
    });
  }

  /**
   * Expressive Punctuation-Driven Drosophila Buzz-Prosody Synthesizer!
   * Converts authentic fruit-fly "嗡嗡嗡" + emotional punctuation into musical, pitch-gliding
   * insect buzz-phrases (！=excited chirp, ？=rising question, ！？=startled 280Hz trill,
   * ~ / ♪ / ♡ = happy melodic hum, … / 。 = gentle soft purr).
   */
  public playFlyBuzzUtterance(text: string, msgId?: number) {
    if (!this.voiceEnabled || this.voiceVolume <= 0.01 || !text) return;
    if (msgId !== undefined && msgId === this.lastSpokenMsgId) return;
    if (msgId !== undefined) this.lastSpokenMsgId = msgId;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const chars = Array.from(text);
    const hasExclaim = text.includes("！") || text.includes("!");
    const hasQuest = text.includes("？") || text.includes("?");
    const hasHappy = text.includes("~") || text.includes("♪") || text.includes("♡");
    const hasSleepy = text.includes("…") || text.includes("。");
    const startled = text.includes("！？") || text.includes("？！");

    let cursor = ctx.currentTime + 0.01;
    let syllableIdx = 0;

    for (let i = 0; i < chars.length && syllableIdx < 7; i++) {
      const ch = chars[i];
      if (ch === "…" || ch === "。" || ch === "，") {
        cursor += 0.09;
        continue;
      }
      if (ch !== "嗡" && ch !== "哼") continue;

      const next = chars[i + 1] ?? "";
      const isLong = next === "—" || next === "~";
      const dur = isLong ? 0.17 : startled ? 0.075 : hasSleepy ? 0.13 : 0.095;

      const baseFreq = startled
        ? 265 + syllableIdx * 18
        : hasHappy
        ? 225 + (syllableIdx % 3) * 24
        : hasExclaim
        ? 235 + syllableIdx * 14
        : hasSleepy
        ? 185 - syllableIdx * 5
        : 210 + syllableIdx * 8;

      const endFreq = hasQuest
        ? baseFreq * 1.42
        : startled
        ? baseFreq * 1.25
        : hasHappy
        ? baseFreq * 1.15
        : hasExclaim
        ? baseFreq * 1.18
        : baseFreq * 0.92;

      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      harmonic.type = "triangle";
      osc.frequency.setValueAtTime(baseFreq, cursor);
      osc.frequency.exponentialRampToValueAtTime(Math.max(120, endFreq), cursor + dur);
      harmonic.frequency.setValueAtTime(baseFreq * 2.02, cursor);
      harmonic.frequency.exponentialRampToValueAtTime(Math.max(240, endFreq * 2.02), cursor + dur);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(baseFreq * 2.4, cursor);
      filter.Q.setValueAtTime(3.2, cursor);

      const amp = (startled || hasExclaim ? 0.11 : hasSleepy ? 0.055 : 0.085) * this.voiceVolume;
      gain.gain.setValueAtTime(0.0005, cursor);
      gain.gain.linearRampToValueAtTime(amp, cursor + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, cursor + dur);

      osc.connect(filter);
      harmonic.connect(filter);
      filter.connect(gain).connect(ctx.destination);

      osc.start(cursor);
      harmonic.start(cursor);
      osc.stop(cursor + dur + 0.015);
      harmonic.stop(cursor + dur + 0.015);

      cursor += dur + (startled ? 0.025 : 0.045);
      syllableIdx++;
    }
  }

  public playNeuralAudio(audioUrl: string, backendBase = "", msgId?: number) {
    if (!this.voiceEnabled || this.voiceVolume <= 0.01) return;
    if (msgId !== undefined && msgId === this.lastSpokenMsgId) return;
    if (msgId !== undefined) this.lastSpokenMsgId = msgId;
    try {
      if (this.audioEl) this.audioEl.pause();
      const fullUrl = audioUrl.startsWith("http") ? audioUrl : `${backendBase}${audioUrl}`;
      this.audioEl = new Audio(fullUrl);
      this.audioEl.volume = Math.max(0, Math.min(1, this.voiceVolume));
      this.audioEl.play().catch(() => {});
    } catch {}
  }

  public speak(text: string, audioUrl?: string | null, backendBase = "", msgId?: number) {
    if (!this.voiceEnabled || this.voiceVolume <= 0.01 || !text) return;
    if (audioUrl) {
      this.playNeuralAudio(audioUrl, backendBase, msgId);
      return;
    }
    this.fallbackSpeech(text);
  }

  private fallbackSpeech(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "zh-CN";
      u.rate = 1.15;
      u.pitch = 1.12;
      u.volume = Math.max(0, Math.min(1, this.voiceVolume));
      window.speechSynthesis.speak(u);
    } catch {}
  }
}

export const soundEngine = new ArcadeSoundEngine();

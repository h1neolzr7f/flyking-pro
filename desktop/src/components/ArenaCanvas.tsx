import React, { useEffect, useRef, useState } from "react";
import { FLY_SKINS, TelemetryPacket } from "../types/flyking";
import { Eye } from "lucide-react";

interface Props {
  telemetry: TelemetryPacket | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface StarDust {
  x: number;
  y: number;
  vy: number;
  r: number;
  a: number;
}

const BULLET_PALETTE = [
  { glow: "rgba(56,189,248,0.55)", rim: "#38bdf8", core: "#f0f9ff" },   // 0: Touhou cyan rice/orb
  { glow: "rgba(251,113,133,0.62)", rim: "#fb7185", core: "#fff1f2" },  // 1: Aimed crimson diamond crystal
  { glow: "rgba(192,132,252,0.58)", rim: "#c084fc", core: "#faf5ff" },  // 2: Ultra violet star ring
  { glow: "rgba(250,204,21,0.68)", rim: "#facc15", core: "#fefce8" },   // 3: Q.E.D. golden throwing knife
  { glow: "rgba(52,211,153,0.65)", rim: "#34d399", core: "#ecfdf5" },   // 4: CAVE accelerating laser needle
  { glow: "rgba(244,114,182,0.62)", rim: "#f472b6", core: "#fdf2f8" },  // 5: Curving magenta star
  { glow: "rgba(251,146,60,0.65)", rim: "#fb923c", core: "#fff7ed" },   // 6: Giant solar orb
];

const SKIN_FILTER: Record<string, string> = {
  boli_yingmeng: "hue-rotate(155deg) saturate(1.55) brightness(1.06)",
  thunder_fly: "saturate(1.35) brightness(1.08)",
  super_fly: "hue-rotate(195deg) saturate(1.5) brightness(1.08)",
  gold_emperor: "hue-rotate(-135deg) saturate(1.45) brightness(1.12)",
  cyber_esports: "hue-rotate(85deg) saturate(1.4) brightness(1.08)",
  wild_drosophila: "none",
};

function drawMagicCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rot: number,
  color: string,
  alpha = 0.55
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;

  // Outer double rune ring
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  // Hexagram (6-point Touhou spell sigil)
  for (let offset of [0, Math.PI / 3]) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = offset + (i * Math.PI * 2) / 3;
      const px = Math.cos(a) * radius * 0.86;
      const py = Math.sin(a) * radius * 0.86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Orbiting rune ticks
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.87, Math.sin(a) * radius * 0.87);
    ctx.lineTo(Math.cos(a) * radius * 0.99, Math.sin(a) * radius * 0.99);
    ctx.stroke();
  }
  ctx.restore();
}

export const ArenaCanvas: React.FC<Props> = ({ telemetry }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hexPov, setHexPov] = useState(false);
  const [predictHalo, setPredictHalo] = useState(true);
  const assetsRef = useRef<{
    bgShrine: HTMLImageElement;
    bgPhantasm: HTMLImageElement;
    bossCrimson: HTMLImageElement;
    bossValkyrie: HTMLImageElement;
    flyHero: HTMLImageElement;
  } | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const dustRef = useRef<StarDust[]>(
    Array.from({ length: 34 }, () => ({
      x: Math.random() * 460,
      y: Math.random() * 580,
      vy: 0.6 + Math.random() * 1.9,
      r: 0.7 + Math.random() * 1.6,
      a: 0.2 + Math.random() * 0.55,
    }))
  );
  const shakeRef = useRef(0);
  const scrollYRef = useRef(0);

  // Preload bespoke generated AAA art sprites once
  useEffect(() => {
    const loadImg = (src: string) => {
      const img = new Image();
      img.src = src;
      return img;
    };
    assetsRef.current = {
      bgShrine: loadImg("./art/bg_shrine_sky.jpg"),
      bgPhantasm: loadImg("./art/bg_cyber_phantasm.jpg"),
      bossCrimson: loadImg("./art/boss_crimson_empress.png"),
      bossValkyrie: loadImg("./art/boss_cyber_valkyrie.png"),
      flyHero: loadImg("./art/fly_hero_sprite.png"),
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !telemetry) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / (telemetry.stage.arena_w || 460);
    const sy = h / (telemetry.stage.arena_h || 580);
    const skin = FLY_SKINS[telemetry.skin_id] ?? FLY_SKINS.boli_yingmeng;
    const isPhantasm = (telemetry.stage.index ?? 1) >= 5;
    const assets = assetsRef.current;

    const px = telemetry.fly.px * sx;
    const py = telemetry.fly.py * sy;
    const bx = telemetry.fly.bx * sx;
    const by = telemetry.fly.by * sy;

    // Trigger screen shake & juicy particle bursts on gameplay events
    if (telemetry.boss_defeated) {
      shakeRef.current = 12;
      for (let i = 0; i < 42; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.5 + Math.random() * 6.5;
        particlesRef.current.push({
          x: bx, y: by, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          life: 28 + Math.random() * 18, maxLife: 46,
          size: 2.5 + Math.random() * 4.5,
          color: i % 2 === 0 ? "#facc15" : "#fb7185",
        });
      }
    }
    if (telemetry.hits_delta > 0) {
      shakeRef.current = 9;
    }
    if (telemetry.graze_delta > 0 || telemetry.fly.showoff_spark) {
      const count = Math.min(10, 3 + telemetry.graze_delta * 2);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.8;
        particlesRef.current.push({
          x: px, y: py, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          life: 14 + Math.random() * 10, maxLife: 24,
          size: 1.8 + Math.random() * 2.5,
          color: i % 2 === 0 ? "#facc15" : skin.trail,
        });
      }
    }

    // Apply micro screen shake
    ctx.save();
    if (shakeRef.current > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeRef.current, (Math.random() - 0.5) * shakeRef.current);
      shakeRef.current *= 0.82;
    }

    // 1. Parallax Scrolling Painted Stage Sky Backdrop
    scrollYRef.current = (scrollYRef.current + (isPhantasm ? 1.4 : 0.95)) % h;
    const bgImg = isPhantasm ? assets?.bgPhantasm : assets?.bgShrine;
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const bgH = (w / bgImg.naturalWidth) * bgImg.naturalHeight;
      const off = scrollYRef.current % bgH;
      ctx.drawImage(bgImg, 0, off - bgH, w, bgH);
      ctx.drawImage(bgImg, 0, off, w, bgH);
      // Slight dark gameplay vignette so bullets stay 100% razor-readable
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, h * 0.68);
      vig.addColorStop(0, "rgba(4, 7, 18, 0.22)");
      vig.addColorStop(1, "rgba(3, 5, 14, 0.62)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "#060b17";
      ctx.fillRect(0, 0, w, h);
    }

    // Floating ambient embers / astral stardust
    for (const st of dustRef.current) {
      st.y += st.vy;
      if (st.y > h) {
        st.y = -4;
        st.x = Math.random() * w;
      }
      ctx.fillStyle = isPhantasm ? `rgba(125,211,252,${st.a})` : `rgba(253,186,116,${st.a})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Boss Counter-Rotating Touhou Magic Circle + Real Anime Boss Sprite
    const t = telemetry.frame * 0.025;
    const bossColor = isPhantasm ? "#38bdf8" : "#f43f5e";
    drawMagicCircle(ctx, bx, by, 58, t, bossColor, 0.52);
    drawMagicCircle(ctx, bx, by, 40, -t * 1.6, isPhantasm ? "#c084fc" : "#facc15", 0.45);

    const bossImg = isPhantasm ? assets?.bossValkyrie : assets?.bossCrimson;
    const bobY = Math.sin(telemetry.frame * 0.08) * 4.5;
    if (bossImg && bossImg.complete && bossImg.naturalWidth > 0) {
      const bSize = 96;
      ctx.save();
      ctx.shadowColor = bossColor;
      ctx.shadowBlur = 18;
      ctx.drawImage(bossImg, bx - bSize / 2, by - bSize / 2 + bobY, bSize, bSize);
      ctx.restore();
    } else {
      ctx.fillStyle = bossColor;
      ctx.beginPath();
      ctx.arc(bx, by, 24, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Twin Plasma Laser Lock-on + Boss Hit Sparks
    const aligned = Math.abs(telemetry.fly.px - telemetry.fly.bx) < 46 && telemetry.fly.py > telemetry.fly.by;
    if (aligned) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = skin.trail;
      ctx.lineWidth = telemetry.fly.focus ? 4.2 : 2.6;
      ctx.shadowColor = skin.trail;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(px - 7, py - 14);
      ctx.lineTo(px - 7, by + 16);
      ctx.moveTo(px + 7, py - 14);
      ctx.lineTo(px + 7, by + 16);
      ctx.stroke();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px - 7, py - 14);
      ctx.lineTo(px - 7, by + 16);
      ctx.moveTo(px + 7, py - 14);
      ctx.lineTo(px + 7, by + 16);
      ctx.stroke();
      ctx.restore();

      // Impact sparks on Boss
      if (telemetry.frame % 2 === 0) {
        particlesRef.current.push({
          x: bx + (Math.random() - 0.5) * 26,
          y: by + 14 + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 4,
          vy: 1.5 + Math.random() * 3,
          life: 10, maxLife: 10,
          size: 2.2,
          color: "#ffffff",
        });
      }
    }

    // 4. Silky Neon Motion Ribbon Trail
    const trail = telemetry.fly.trail;
    if (trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 1; i < trail.length; i++) {
        const a = (i / trail.length) * 0.72;
        ctx.strokeStyle = trail[i][2] ? skin.trail : "#818cf8";
        ctx.globalAlpha = a;
        ctx.lineWidth = 1.5 + (i / trail.length) * 2.5;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1][0] * sx, trail[i - 1][1] * sy);
        ctx.lineTo(trail[i][0] * sx, trail[i][1] * sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Hero Cyber-Drosophila Ace Craft + Dynamic Buzzing Wings + Focus Magic Ring
    if (telemetry.fly.focus) {
      drawMagicCircle(ctx, px, py, 26, t * 2.1, skin.trail, 0.5);
    }

    const flyImg = assets?.flyHero;
    ctx.save();
    ctx.translate(px, py);
    const bankAngle = Math.max(-0.24, Math.min(0.24, telemetry.fly.vx * 0.25));
    ctx.rotate(bankAngle);

    // High-frequency buzzing energy wing ghosting behind the mecha craft
    const flapScale = 0.84 + Math.abs(telemetry.fly.wing_phase) * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = skin.wing;
    ctx.beginPath();
    ctx.ellipse(-18 * flapScale, 2, 16 * flapScale, 6, -0.35, 0, Math.PI * 2);
    ctx.ellipse(18 * flapScale, 2, 16 * flapScale, 6, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (flyImg && flyImg.complete && flyImg.naturalWidth > 0) {
      const fSize = 54;
      ctx.filter = SKIN_FILTER[telemetry.skin_id] ?? "none";
      ctx.drawImage(flyImg, -fSize / 2, -fSize / 2, fSize, fSize);
      ctx.filter = "none";
    } else {
      ctx.fillStyle = skin.body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp Touhou hitbox jewel when in Focus mode
    if (telemetry.fly.focus) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 2.2;
      ctx.shadowColor = "#f43f5e";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Showoff graze spark shockwave ring
    if (telemetry.fly.showoff_spark || telemetry.graze_delta > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.2;
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(px, py, 22 + Math.abs(telemetry.fly.wing_phase) * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Multi-Shape Stylized Touhou & CAVE Arcade Bullets!
    for (const b of telemetry.bullets) {
      const x = b[0] * sx;
      const y = b[1] * sy;
      const r = Math.max(3.0, b[2] * sx);
      const kind = b[3] % BULLET_PALETTE.length;
      const ang = b[4] ?? Math.PI * 0.5;
      const pal = BULLET_PALETTE[kind];

      ctx.save();
      ctx.translate(x, y);

      // Soft neon outer aura
      ctx.fillStyle = pal.glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      if (kind === 1) {
        // Aimed diamond crystal
        ctx.rotate(ang);
        ctx.fillStyle = pal.rim;
        ctx.beginPath();
        ctx.moveTo(r * 1.75, 0);
        ctx.lineTo(0, r * 0.95);
        ctx.lineTo(-r * 1.35, 0);
        ctx.lineTo(0, -r * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = pal.core;
        ctx.beginPath();
        ctx.moveTo(r * 1.15, 0);
        ctx.lineTo(0, r * 0.45);
        ctx.lineTo(-r * 0.8, 0);
        ctx.lineTo(0, -r * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 3) {
        // Q.E.D. golden throwing knife!
        ctx.rotate(ang);
        ctx.fillStyle = pal.rim;
        ctx.beginPath();
        ctx.moveTo(r * 2.2, 0);
        ctx.lineTo(-r * 0.8, r * 0.85);
        ctx.lineTo(-r * 1.5, 0);
        ctx.lineTo(-r * 0.8, -r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = pal.core;
        ctx.fillRect(-r * 0.6, -r * 0.25, r * 2.1, r * 0.5);
      } else if (kind === 4) {
        // CAVE DoDonPachi accelerating laser needle!
        ctx.rotate(ang);
        ctx.fillStyle = pal.rim;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 2.3, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.core;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.6, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 6) {
        // Giant glowing energy orb with inner star ring
        ctx.fillStyle = pal.rim;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.core;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Luminous jewel / star orb
        ctx.fillStyle = pal.rim;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.core;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7. Update & Render Sparks / Explosion Particles
    const alive: Particle[] = [];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const pt of particlesRef.current) {
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= 1;
      if (pt.life > 0) {
        alive.push(pt);
        ctx.globalAlpha = pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    particlesRef.current = alive.slice(-140);
    ctx.restore();

    // Optional 16-Direction Connectome Safety Sector & Next-Frame Predicted Trajectory Halo!
    if (predictHalo && telemetry.neuro.sector_clearance?.length >= 9) {
      ctx.save();
      const sc = telemetry.neuro.sector_clearance;
      for (let k = 1; k <= 8; k++) {
        const ang = -Math.PI / 2 + (k - 1) * (Math.PI / 4);
        const cl = Math.max(0.12, Math.min(1.0, sc[k] ?? 0.5));
        const len = 18 + cl * 26;
        ctx.strokeStyle =
          cl > 0.62 ? "rgba(52, 211, 153, 0.55)" : cl > 0.32 ? "rgba(250, 204, 21, 0.52)" : "rgba(244, 63, 94, 0.65)";
        ctx.lineWidth = cl > 0.62 ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(ang) * 12, py + Math.sin(ang) * 12);
        ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        ctx.stroke();
      }
      // Next-frame predicted move vector arrow!
      const pvx = telemetry.fly.vx ?? 0;
      const pvy = telemetry.fly.vy ?? 0;
      if (Math.hypot(pvx, pvy) > 0.15) {
        const tx = px + pvx * 28;
        const ty = py + pvy * 28;
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Clutch Rescue Overdrive Border Glow
    if (telemetry.rescue_active) {
      ctx.save();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
      ctx.lineWidth = 5;
      ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
      ctx.restore();
    }

    // 9. Arcade Boss HP Bar (ornate crimson-gold bar)
    ctx.fillStyle = "rgba(7, 11, 22, 0.85)";
    ctx.fillRect(14, 10, w - 28, 10);
    ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 10, w - 28, 10);
    const hpGrad = ctx.createLinearGradient(14, 0, w - 14, 0);
    hpGrad.addColorStop(0, isPhantasm ? "#06b6d4" : "#e11d48");
    hpGrad.addColorStop(0.6, isPhantasm ? "#a855f7" : "#fb7185");
    hpGrad.addColorStop(1, "#facc15");
    ctx.fillStyle = hpGrad;
    ctx.fillRect(15, 11, (w - 30) * Math.max(0, Math.min(1, telemetry.stage.boss_hp)), 8);

    // Optional Hexagonal Drosophila Ommatidia POV Filter!
    if (hexPov) {
      const hexR = 11;
      const stepX = hexR * Math.sqrt(3);
      const stepY = hexR * 1.5;
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
      ctx.lineWidth = 2.0;
      for (let row = 0; row * stepY < h + hexR; row++) {
        for (let col = 0; col * stepX < w + hexR; col++) {
          const cx = col * stepX + (row % 2 === 1 ? stepX * 0.5 : 0);
          const cy = row * stepY;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i - Math.PI / 6;
            const hx = cx + hexR * Math.cos(a);
            const hy = cy + hexR * Math.sin(a);
            if (i === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      // Subtle compound-eye crimson-cyan rim tint
      const eyeVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.3, w * 0.5, h * 0.5, h * 0.65);
      eyeVig.addColorStop(0, "rgba(0,0,0,0)");
      eyeVig.addColorStop(1, "rgba(225,29,72,0.28)");
      ctx.fillStyle = eyeVig;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();
  }, [telemetry, hexPov, predictHalo]);

  const isPhantasm = (telemetry?.stage.index ?? 1) >= 5;

  return (
    <div className="relative rounded-2xl overflow-hidden border border-cyan-400/35 shadow-[0_0_48px_rgba(34,211,238,0.18)] bg-slate-950">
      <canvas ref={canvasRef} width={460} height={580} className="block w-full h-auto max-h-[680px] object-contain" />
      {telemetry && (
        <div className="absolute top-6 left-3 right-3 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-950/85 border border-cyan-400/35 backdrop-blur-sm">
            <img
              src={isPhantasm ? "./art/boss_cyber_valkyrie.png" : "./art/boss_crimson_empress.png"}
              alt="Boss"
              className="w-5 h-5 rounded-full object-cover bg-slate-900 border border-pink-400/60"
            />
            <span className="text-[11px] font-bold text-cyan-100">{telemetry.stage.name}</span>
          </div>
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              onClick={() => setPredictHalo(!predictHalo)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border backdrop-blur-sm transition ${
                predictHalo
                  ? "bg-emerald-500/75 border-emerald-300 text-slate-950"
                  : "bg-slate-950/85 border-slate-700 text-slate-300 hover:border-emerald-400"
              }`}
            >
              🧭 预测光环
            </button>
            <button
              onClick={() => setHexPov(!hexPov)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border backdrop-blur-sm transition ${
                hexPov
                  ? "bg-rose-500/80 border-rose-300 text-white"
                  : "bg-slate-950/85 border-slate-700 text-slate-300 hover:border-cyan-400"
              }`}
            >
              <Eye className="w-3 h-3" /> {hexPov ? "退出复眼视角" : "复眼视角"}
            </button>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-950/85 border border-pink-400/40 text-pink-300 backdrop-blur-sm">
              {"♥".repeat(Math.max(1, telemetry.stage.lives))} {telemetry.stage.lives}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

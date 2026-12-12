/**
 * Photorealistic 3D WebGL Living Fruit-Fly Pet Stage
 * Powered directly by DenisSergeevitch/desktop-fly's MIT-licensed Three.js 3D Drosophila
 * body model, abdominal banding texture, 6-leg tripod gait / face-grooming kinematics,
 * and PCFSoftShadowMap studio lighting — wired to FlyKing Pro's 60Hz Danmaku King autopilot!
 */

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { ShieldAlert, Sparkles, Zap } from "lucide-react";
import { TelemetryPacket } from "../types/flyking";
import {
  applyFlySkin,
  buildDesktopFlyModel,
  DesktopFlyAnimator,
  DesktopFlyRig,
  FlyVisualMode,
  lag,
} from "../vendor/desktopFly/desktopFlyModel";

interface Props {
  telemetry: TelemetryPacket | null;
  skinId?: string;
  latestSelfQuote?: string;
  onBioAction?: (action: "feed_banana" | "groom" | "zap_gf") => void;
  compact?: boolean;
  powerSaver?: boolean;
}

const BEHAVIOR_LABELS: Record<string, { label: string; cls: string }> = {
  feeding_banana: { label: "🍌 伸口器舔香蕉糖水中", cls: "bg-amber-400/25 text-amber-200 border-amber-400/60" },
  gf_flinch: { label: "⚡ 巨纤维 DNp01 逃逸爆翅！", cls: "bg-rose-500/25 text-rose-200 border-rose-400/60" },
  grooming: { label: "🧼 前足搓脸擦复眼中", cls: "bg-emerald-500/20 text-emerald-200 border-emerald-400/50" },
  focus_hover: { label: "🎯 198Hz 低速精密悬停", cls: "bg-cyan-500/20 text-cyan-200 border-cyan-400/50" },
  flight_dodge: { label: "💨 220Hz 高速拍翅穿弹", cls: "bg-sky-500/20 text-sky-200 border-sky-400/50" },
  idle_perch: { label: "🪰 合翅停歇 · 待命", cls: "bg-slate-800/90 text-slate-300 border-slate-700" },
};

export const LivingFlyArcadePet: React.FC<Props> = ({
  telemetry,
  skinId,
  latestSelfQuote,
  onBioAction,
  compact = false,
  powerSaver = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<DesktopFlyRig | null>(null);
  const telemRef = useRef<TelemetryPacket | null>(telemetry);
  const powerRef = useRef<boolean>(powerSaver);
  telemRef.current = telemetry;
  powerRef.current = powerSaver;

  // Live 0.05ms PBR skin swap when player switches skins!
  useEffect(() => {
    if (rigRef.current) {
      applyFlySkin(rigRef.current, skinId ?? telemetry?.skin_id);
    }
  }, [skinId, telemetry?.skin_id]);

  // Real Three.js WebGL 3D Photorealistic desktop-fly Stage (exact MIT lighting & shadows!)
  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    const w = compact ? 136 : 168;
    const h = compact ? 124 : 148;

    const scene = new THREE.Scene();

    // Slightly angled overhead macro camera showing full 3D depth, striped abdomen, ruby eyes, ALL 6 legs & 3D banana!
    const camera = new THREE.PerspectiveCamera(34, w / h, 1, 400);
    camera.position.set(0, -36, 74);
    camera.lookAt(0, 2.0, 4.0);

    // Exact desktop-fly/windows/renderer/overlay.js directional key + ambient + PCFSoftShadowMap!
    const key = new THREE.DirectionalLight(0xffffff, 1.65);
    key.position.set(0.32 * 90, 0.35 * 90, 0.9 * 90);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 3;
    key.shadow.bias = -0.001;
    key.shadow.camera.left = -36;
    key.shadow.camera.right = 36;
    key.shadow.camera.top = 36;
    key.shadow.camera.bottom = -36;
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 200;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-45, 25, 35);
    scene.add(rim);

    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambient);

    // Subtle frosted lab stage disc receiving soft 3D shadow from the fruit fly's 6 legs & wings!
    const stageMat = new THREE.MeshPhongMaterial({
      color: 0x162238,
      specular: 0x334155,
      shininess: 30,
      transparent: true,
      opacity: 0.72,
    });
    const stageDisc = new THREE.Mesh(new THREE.CylinderGeometry(24, 25, 1.2, 48), stageMat);
    stageDisc.rotation.x = Math.PI / 2;
    stageDisc.position.set(0, 1, -1.0);
    stageDisc.receiveShadow = true;
    scene.add(stageDisc);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.ShadowMaterial({ opacity: 0.38 }),
    );
    shadowPlane.position.z = -0.35;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const rig = buildDesktopFlyModel(true);
    rig.root.scale.set(1.38, 1.38, 1.38);
    applyFlySkin(rig, skinId ?? telemRef.current?.skin_id);
    rigRef.current = rig;
    scene.add(rig.root);
    const animator = new DesktopFlyAnimator(rig);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    renderer.domElement.style.display = "block";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    let rafId = 0;
    let lastT = performance.now() / 1000;
    let lastRenderT = 0;
    let heading = Math.PI / 2;
    const camPos = new THREE.Vector3(0, -36, 74);
    const camLook = new THREE.Vector3(0, 2.0, 4.0);

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const t = nowMs / 1000;
      if (powerRef.current && t - lastRenderT < 1 / 30) return;
      lastRenderT = t;
      const dt = Math.min(0.05, Math.max(0.001, t - lastT));
      lastT = t;

      const pkt = telemRef.current;
      const beh = pkt?.bio?.behavior ?? "idle_perch";
      const mx = pkt?.fly.vx ?? 0;
      const my = pkt?.fly.vy ?? 0;
      const moveMag = Math.hypot(mx, my);
      const grade = pkt?.style.grade ?? "--";
      const sunglassesOn = grade === "SS" || grade === "SSS";

      let mode: FlyVisualMode = "idle";
      if (beh === "feeding_banana") {
        mode = "feeding";
        heading = Math.PI / 2;
      } else if (beh === "gf_flinch") {
        mode = "flinch";
        heading = Math.PI / 2 + Math.sin(t * 28) * 0.35;
      } else if (beh === "grooming") {
        mode = "grooming";
        heading = Math.PI / 2 - 0.18;
      } else if (beh === "flight_dodge" || beh === "focus_hover") {
        mode = moveMag > 0.2 ? "flying" : "walking";
        if (moveMag > 0.15) {
          heading = Math.atan2(-my, mx);
        } else {
          heading = Math.PI / 2 + Math.sin(t * 1.6) * 0.25;
        }
      } else {
        mode = "walking";
        heading = Math.PI / 2 + Math.sin(t * 0.7) * 0.35;
      }

      // Smooth macro close-up zoom when licking the 3D banana slice!
      const targetCam = mode === "feeding" ? new THREE.Vector3(6, -24, 52) : new THREE.Vector3(0, -36, 74);
      const targetLook = mode === "feeding" ? new THREE.Vector3(0, 8.5, 4.2) : new THREE.Vector3(0, 2.0, 4.0);
      camPos.lerp(targetCam, lag(6, dt));
      camLook.lerp(targetLook, lag(6, dt));
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      animator.step(dt, mode, Math.max(0.25, moveMag), heading, sunglassesOn);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      rigRef.current = null;
      renderer.dispose();
    };
  }, [compact]);

  const beh = telemetry?.bio?.behavior ?? "idle_perch";
  const behMeta = BEHAVIOR_LABELS[beh] ?? BEHAVIOR_LABELS.idle_perch;
  const da = Math.min(1, Math.max(0, telemetry?.bio?.dopamine ?? 0.45));
  const oct = Math.min(1, Math.max(0, telemetry?.bio?.octopamine ?? 0.1));
  const hz = telemetry?.bio?.wingbeat_hz ?? 0;
  const mx = telemetry?.fly.vx ?? 0;
  const my = telemetry?.fly.vy ?? 0;
  const focus = telemetry?.fly.focus ?? false;
  const autopilot = telemetry?.autopilot ?? false;
  const rescue = telemetry?.rescue_active ?? false;
  const grade = telemetry?.style.grade ?? "--";
  const keys = telemetry?.keys_held ?? {};

  const pressL = Boolean(keys.left) || mx < -0.25;
  const pressR = Boolean(keys.right) || mx > 0.25;
  const pressU = Boolean(keys.up) || my < -0.25;
  const pressD = Boolean(keys.down) || my > 0.25;
  const pressShift = Boolean(keys.focus) || focus;
  const pressAtk = Boolean(keys.shoot) || (autopilot && beh !== "idle_perch");

  return (
    <div
      className={`glass-panel rounded-2xl p-3 border transition-all ${
        beh === "feeding_banana"
          ? "border-amber-400/80 shadow-[0_0_24px_rgba(250,204,21,0.3)]"
          : beh === "gf_flinch"
          ? "border-rose-400/80 shadow-[0_0_24px_rgba(244,63,94,0.35)]"
          : "border-cyan-400/40"
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Left: Real Three.js WebGL 3D Photorealistic desktop-fly Stage + Live Keycaps */}
        <div className="flex flex-col items-center flex-shrink-0">
          <div
            ref={mountRef}
            className="rounded-xl overflow-hidden bg-gradient-to-b from-slate-900/90 to-slate-950/95 border border-slate-700/70 shadow-inner"
            style={{ width: compact ? 136 : 168, height: compact ? 124 : 148 }}
          />
          {/* Live Physical Arcade Keycap Telemetry */}
          <div className="mt-1.5 flex items-center gap-1 font-mono text-[9px]">
            {(
              [
                ["◀", pressL],
                ["▲", pressU],
                ["▼", pressD],
                ["▶", pressR],
                ["SHF", pressShift],
                ["ATK", pressAtk],
              ] as const
            ).map(([lbl, on]) => (
              <span
                key={lbl}
                className={`px-1.5 py-0.5 rounded border transition ${
                  on
                    ? lbl === "ATK"
                      ? "bg-amber-400 text-slate-950 border-amber-300 font-black"
                      : lbl === "SHF"
                      ? "bg-pink-400 text-slate-950 border-pink-300 font-black"
                      : "bg-cyan-400 text-slate-950 border-cyan-300 font-black"
                    : "bg-slate-950/85 text-slate-500 border-slate-800"
                }`}
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>

        {/* Right: Living Fly State, Speech Bubble, Bio Meters & Biological Interactions */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${behMeta.cls}`}>
              {behMeta.label}
            </span>
            {rescue ? (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/45">
                <ShieldAlert className="w-3 h-3" /> 救场中
              </span>
            ) : autopilot ? (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/35">
                <Zap className="w-3 h-3" /> 3D 活蝇代打
              </span>
            ) : null}
            {grade === "SSS" && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-yellow-400/20 text-yellow-300 border border-yellow-400/45">
                <Sparkles className="w-2.5 h-2.5" /> SSS
              </span>
            )}
          </div>

          <div className="text-xs leading-snug text-slate-100 bg-slate-900/80 border border-cyan-500/30 rounded-xl px-2.5 py-1.5 font-medium tracking-wide">
            {latestSelfQuote || "嗡~♪ 嗡嗡……"}
          </div>

          {/* Live Biological Telemetry Strip */}
          <div className="grid grid-cols-3 gap-1 text-[9px] font-mono">
            <div className="bg-slate-950/75 rounded-lg px-1.5 py-1 border border-slate-800">
              <div className="text-slate-400 flex items-center justify-between gap-0.5 whitespace-nowrap">
                <span>多巴胺</span>
                <span className="text-amber-300 font-bold">{Math.min(100, Math.round(da * 100))}%</span>
              </div>
              <div className="h-1 bg-slate-800 rounded-full mt-1 overflow-hidden">
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.min(100, da * 100)}%` }} />
              </div>
            </div>
            <div className="bg-slate-950/75 rounded-lg px-1.5 py-1 border border-slate-800">
              <div className="text-slate-400 flex items-center justify-between gap-0.5 whitespace-nowrap">
                <span>惊吓度</span>
                <span className="text-rose-300 font-bold">{Math.min(100, Math.round(oct * 100))}%</span>
              </div>
              <div className="h-1 bg-slate-800 rounded-full mt-1 overflow-hidden">
                <div className="h-full bg-rose-400 transition-all" style={{ width: `${Math.min(100, oct * 100)}%` }} />
              </div>
            </div>
            <div className="bg-slate-950/75 rounded-lg px-1.5 py-1 border border-slate-800 flex flex-col justify-center whitespace-nowrap">
              <div className="text-slate-400 leading-tight">振翅频</div>
              <div className="text-cyan-300 font-bold leading-tight">{hz > 1 ? `${hz.toFixed(0)}Hz` : "合翅歇"}</div>
            </div>
          </div>

          {/* Authentic Drosophila Bio-Interaction Buttons */}
          {onBioAction && !compact && (
            <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
              <button
                onClick={() => onBioAction("feed_banana")}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-400/45 transition"
              >
                🍌 喂香蕉糖水
              </button>
              <button
                onClick={() => onBioAction("groom")}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/40 transition"
              >
                🧼 搓脸理毛
              </button>
              <button
                onClick={() => onBioAction("zap_gf")}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/45 transition"
              >
                ⚡ 吓它一下
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

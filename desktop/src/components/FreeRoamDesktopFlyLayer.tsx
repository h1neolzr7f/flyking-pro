/**
 * Full-Screen Transparent 3D Free-Roaming Desktop Fruit Fly Layer
 * Directly ported from DenisSergeevitch/desktop-fly/windows/renderer/overlay.js (MIT License)
 * Copyright (c) 2026 Denis Shiryaev — https://github.com/DenisSergeevitch/desktop-fly
 *
 * Features:
 *  - Authentic 6-leg tripod gait, Geurten et al. (2014) body saccades, face grooming, and soft PCF shadows
 *  - Mouse Looming Escape (LC4/LPLC2 -> Giant Fiber DNp01): approaching cursor startles fly into takeoff!
 *  - Window/Widget Ledge Walking: fly lands on and patrols top edges of desktop windows & HUD panels!
 *  - Live 4-skin PBR material sync + 30fps Game Power-Saver throttling!
 */

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { TelemetryPacket } from "../types/flyking";
import {
  applyFlySkin,
  buildDesktopFlyModel,
  clampf,
  DesktopFlyAnimator,
  DesktopFlyRig,
  FlyVisualMode,
  FLY_SCALE,
  lag,
  smoothstep,
} from "../vendor/desktopFly/desktopFlyModel";

interface Ledge {
  id: string;
  x0: number;
  x1: number;
  y: number;
}

interface Props {
  telemetry: TelemetryPacket | null;
  enabled: boolean;
  skinId?: string;
  powerSaver?: boolean;
  onLoomEscape?: () => void;
}

export const FreeRoamDesktopFlyLayer: React.FC<Props> = ({
  telemetry,
  enabled,
  skinId,
  powerSaver = false,
  onLoomEscape,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<DesktopFlyRig | null>(null);
  const telemRef = useRef<TelemetryPacket | null>(telemetry);
  const powerRef = useRef<boolean>(powerSaver);
  const onLoomRef = useRef(onLoomEscape);
  telemRef.current = telemetry;
  powerRef.current = powerSaver;
  onLoomRef.current = onLoomEscape;

  useEffect(() => {
    if (rigRef.current) {
      applyFlySkin(rigRef.current, skinId ?? telemetry?.skin_id);
    }
  }, [skinId, telemetry?.skin_id]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host || !enabled) return;

    let width = window.innerWidth || 1440;
    let height = window.innerHeight || 900;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(
      -width / 2,
      width / 2,
      height / 2,
      -height / 2,
      1,
      600,
    );
    camera.position.set(0, 0, 300);

    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(0.2955 * 900, 0.3276 * 900, 0.8974 * 900);
    key.target.position.set(0, 0, 0);
    scene.add(key.target);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3;
    key.shadow.bias = -0.0008;
    const fitShadow = () => {
      const c = key.shadow.camera;
      const m = 240;
      c.left = -width / 2 - m;
      c.right = width / 2 + m;
      c.top = height / 2 + m;
      c.bottom = -height / 2 - m;
      c.near = 1;
      c.far = 2200;
      c.updateProjectionMatrix();
    };
    fitShadow();
    scene.add(key);

    const ambient = new THREE.AmbientLight(0xffffff, 0.82);
    scene.add(ambient);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000),
      new THREE.ShadowMaterial({ opacity: 0.32 }),
    );
    shadowPlane.position.z = -0.6;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const rig = buildDesktopFlyModel(true);
    rig.root.scale.set(FLY_SCALE * 1.45, FLY_SCALE * 1.45, FLY_SCALE * 1.45);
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
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    // Track real OS cursor (even during click-through via Electron IPC + browser mousemove fallback!)
    let mouseScene: { x: number; y: number } | null = null;
    let lastLoomTriggerMs = 0;

    const onBrowserMouse = (ev: MouseEvent) => {
      mouseScene = { x: ev.clientX - width / 2, y: height / 2 - ev.clientY };
    };
    window.addEventListener("mousemove", onBrowserMouse);
    const unsubCursor = window.flykingElectron?.onOverlayCursor?.((pt) => {
      mouseScene = { x: pt.x - width / 2, y: height / 2 - pt.y };
    });

    // Virtual desktop ledges (top of HUD cards + center virtual game bezel)
    const getLedges = (): Ledge[] => [
      { id: "top_edge", x0: -width * 0.25, x1: width * 0.25, y: height * 0.36 },
      { id: "mid_window", x0: -width * 0.18, x1: width * 0.18, y: height * 0.12 },
      { id: "bottom_bar", x0: -width * 0.38, x1: -width * 0.08, y: -height * 0.38 },
    ];

    let x = -width * 0.06;
    let y = height * 0.03;
    let heading = 0.65;
    let state: "walking" | "grooming" | "flying" = "walking";
    let activeLedge: Ledge | null = null;
    let stateTimer = 3.2;
    let flightT = 0;
    let flightDur = 1.05;
    let flightFrom = { x, y };
    let flightTo = { x: 0, y: 0 };
    let alt = 0;

    const startFlight = (awayFrom?: { x: number; y: number }) => {
      state = "flying";
      activeLedge = null;
      flightT = 0;
      flightDur = awayFrom ? 0.72 : 0.95 + Math.random() * 0.65;
      flightFrom = { x, y };
      const hw = width * 0.34;
      const hh = height * 0.34;
      if (awayFrom) {
        const ang = Math.atan2(y - awayFrom.y, x - awayFrom.x) + (Math.random() - 0.5) * 0.8;
        const dist = 210 + Math.random() * 140;
        flightTo = {
          x: clampf(x + Math.cos(ang) * dist, -hw, hw),
          y: clampf(y + Math.sin(ang) * dist, -hh, hh),
        };
      } else if (Math.random() < 0.45) {
        // Land right onto a desktop window ledge (exact desktop-fly ledge landing!)
        const ledges = getLedges();
        const L = ledges[Math.floor(Math.random() * ledges.length)];
        flightTo = { x: L.x0 + Math.random() * (L.x1 - L.x0), y: L.y };
        activeLedge = L;
      } else {
        flightTo = {
          x: (Math.random() * 2 - 1) * hw,
          y: (Math.random() * 2 - 1) * hh,
        };
      }
    };

    const onResize = () => {
      width = window.innerWidth || 1440;
      height = window.innerHeight || 900;
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.updateProjectionMatrix();
      fitShadow();
      renderer.setSize(width, height);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let lastT = performance.now() / 1000;
    let lastRenderT = 0;

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const t = nowMs / 1000;
      if (powerRef.current && t - lastRenderT < 1 / 30) return;
      lastRenderT = t;
      const dt = Math.min(0.05, Math.max(0.001, t - lastT));
      lastT = t;

      const pkt = telemRef.current;
      const beh = pkt?.bio?.behavior ?? "idle_perch";
      const grade = pkt?.style.grade ?? "--";
      const sunglassesOn = grade === "SS" || grade === "SSS";

      // 1. Original desktop-fly Mouse Looming Escape (LC4/LPLC2 -> Giant Fiber DNp01)!
      if (mouseScene && state !== "flying") {
        const dCursor = Math.hypot(x - mouseScene.x, y - mouseScene.y);
        if (dCursor < 115) {
          startFlight(mouseScene);
          if (nowMs - lastLoomTriggerMs > 2400) {
            lastLoomTriggerMs = nowMs;
            onLoomRef.current?.();
          }
        }
      }

      if (beh === "gf_flinch" && state !== "flying") {
        startFlight();
      }

      let visualMode: FlyVisualMode = state;
      if (beh === "feeding_banana") {
        visualMode = "feeding";
        alt += (0 - alt) * lag(10, dt);
      } else if (state === "flying") {
        flightT = Math.min(1, flightT + dt / flightDur);
        const e = smoothstep(flightT);
        const dx = flightTo.x - flightFrom.x;
        const dy = flightTo.y - flightFrom.y;
        x = flightFrom.x + dx * e + Math.sin(t * 28) * 3 * Math.sin(flightT * Math.PI);
        y = flightFrom.y + dy * e + Math.cos(t * 24) * 3 * Math.sin(flightT * Math.PI);
        heading = Math.atan2(dy, dx);
        alt = Math.sin(flightT * Math.PI) * 0.85;
        if (flightT >= 1) {
          state = "walking";
          stateTimer = 2.6 + Math.random() * 3.0;
          alt = 0;
        }
      } else {
        alt += (0 - alt) * lag(10, dt);
        stateTimer -= dt;
        if (state === "walking") {
          if (activeLedge) {
            // Walk cleanly along the window ledge edge!
            const dir = Math.cos(heading) >= 0 ? 0 : Math.PI;
            heading = dir;
            x += Math.cos(heading) * 44 * dt;
            y += (activeLedge.y - y) * lag(10, dt);
            if (x <= activeLedge.x0) heading = 0;
            if (x >= activeLedge.x1) heading = Math.PI;
            x = clampf(x, activeLedge.x0, activeLedge.x1);
          } else {
            if (Math.random() < dt * 0.85) {
              heading += (Math.random() > 0.5 ? 1 : -1) * (0.12 + Math.random() * 0.3);
            }
            const spd = 48;
            x += Math.cos(heading) * spd * dt;
            y += Math.sin(heading) * spd * dt;
            const hw = width * 0.44;
            const hh = height * 0.42;
            // During active gameplay, politely keep the roaming 3D fly along screen margins so it never blocks the game center!
            if (pkt?.autopilot && Math.abs(x) < width * 0.24 && Math.abs(y) < height * 0.24) {
              heading = Math.atan2(y || 1, x || 1);
            }
            if (Math.abs(x) > hw || Math.abs(y) > hh) {
              heading = Math.atan2(-y, -x);
              x = clampf(x, -hw, hw);
              y = clampf(y, -hh, hh);
            }
          }
          if (stateTimer <= 0) {
            const r = Math.random();
            if (r < 0.38) {
              state = "grooming";
              stateTimer = 2.0 + Math.random() * 2.0;
            } else if (r < 0.72) {
              startFlight();
            } else {
              activeLedge = null;
              stateTimer = 2.5 + Math.random() * 2.5;
            }
          }
        } else if (state === "grooming") {
          if (stateTimer <= 0) {
            state = "walking";
            stateTimer = 3.0 + Math.random() * 3.0;
          }
        }
        if (beh === "grooming") visualMode = "grooming";
      }

      const s = FLY_SCALE * 1.45 * (1 + 0.65 * alt);
      rig.root.scale.set(s, s, s);
      rig.root.position.set(x, y, 80 * alt);
      animator.step(dt, visualMode, state === "walking" ? 0.75 : 0.9, heading, sunglassesOn);

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      rigRef.current = null;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onBrowserMouse);
      unsubCursor?.();
      renderer.dispose();
    };
  }, [enabled]);

  if (!enabled) return null;
  return <div ref={mountRef} className="fixed inset-0 pointer-events-none z-10" />;
};

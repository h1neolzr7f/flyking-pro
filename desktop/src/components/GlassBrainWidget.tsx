/**
 * 3D WebGL 23,000-Soma Whole-Brain Fruit-Fly Glass Brain Widget
 * Directly ported from DenisSergeevitch/desktop-fly/windows/renderer/brain.js (MIT License)
 * Copyright (c) 2026 Denis Shiryaev — https://github.com/DenisSergeevitch/desktop-fly
 *
 * Uses 100% CC BY 4.0 Janelia/Google MaleCNS v1.0 23,000 real 3D EM soma positions,
 * co-registered with our live 60Hz Danmaku King pure-connectome firing cascade,
 * 48-slot additive-blending incandescent 3D spike flash pool, golden Giant Fiber (DNp01)
 * spheres, 3D THREE.Raycaster click-to-stimulate with expanding stimRing, and live Spike Raster!
 */

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Brain, Zap } from "lucide-react";
import { TelemetryPacket } from "../types/flyking";

interface BrainAtlas {
  brain_id: string;
  has_real_em_xyz: boolean;
  n_total: number;
  n_sampled: number;
  sampled_node_ids: number[];
  region_sizes: Record<string, number>;
  gf_slots: number[];
  nodes: Array<[number, number, number, number]>;
  node_labels?: string[];
  tracts: Array<[number, number, number]>;
}

interface BgPointsPayload {
  total_brain_neurons?: number;
  points: Array<[number, number, number, number]>;
}

interface Props {
  backendBase: string;
  apiHeaders: () => Record<string, string>;
  brainId?: string;
  telemetry: TelemetryPacket | null;
  onStimulate: (region: string) => void;
  compact?: boolean;
  powerSaver?: boolean;
}

// Exact DenisSergeevitch/desktop-fly super_class palette (vivid additive butterfly galaxy!)
const CLASS_COLORS: Array<[number, number, number]> = [
  [0.19, 0.27, 0.42], // 0: optic — luminous cool blue
  [0.52, 0.38, 0.17], // 1: central — golden amber
  [0.15, 0.42, 0.38], // 2: sensory — teal
  [0.14, 0.56, 0.72], // 3: visual_projection — bright cyan
  [0.44, 0.25, 0.64], // 4: visual_centrifugal — violet
  [0.72, 0.32, 0.12], // 5: descending — orange
  [0.24, 0.52, 0.22], // 6: ascending — green
  [0.62, 0.16, 0.16], // 7: motor — red
  [0.58, 0.28, 0.48], // 8: endocrine — pink
];

// Active simulated circuit overlay palette
const REGION_COLORS: Array<[number, number, number]> = [
  [0.15, 0.85, 1.0], // 0: optic_L (LC4/LPLC2)
  [0.22, 0.75, 1.0], // 1: optic_R
  [0.78, 0.55, 1.0], // 2: central
  [1.0, 0.26, 0.75], // 3: mushroom body
  [1.0, 0.55, 0.12], // 4: descending (DNa01/02)
  [1.0, 0.95, 0.4],  // 5: Giant Fiber (DNp01)
];

function makePointCloud(positions: Float32Array, colors: Float32Array, size: number): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const m = new THREE.PointsMaterial({
    size,
    sizeAttenuation: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    transparent: true,
  });
  return new THREE.Points(g, m);
}

function makeFlashMaterial(rgb: [number, number, number]): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

export const GlassBrainWidget: React.FC<Props> = ({
  backendBase,
  apiHeaders,
  brainId,
  telemetry,
  onStimulate,
  compact = false,
  powerSaver = false,
}) => {
  const [atlas, setAtlas] = useState<BrainAtlas | null>(null);
  const [bgPoints, setBgPoints] = useState<BgPointsPayload | null>(null);
  const [clickLabel, setClickLabel] = useState<string>("");

  const mountRef = useRef<HTMLDivElement | null>(null);
  const rasterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rasterHistRef = useRef<Array<{ spikes: number[]; lr: number; gf: number }>>([]);
  const telemRef = useRef<TelemetryPacket | null>(telemetry);
  const onStimRef = useRef(onStimulate);
  const powerRef = useRef(powerSaver);
  telemRef.current = telemetry;
  onStimRef.current = onStimulate;
  powerRef.current = powerSaver;

  // Fetch 23,000-soma CC BY 4.0 MaleCNS whole-brain butterfly background cloud once
  useEffect(() => {
    let alive = true;
    fetch(`${backendBase}/api/brain/bg_points`, { headers: apiHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: BgPointsPayload | null) => {
        if (alive && d && Array.isArray(d.points)) setBgPoints(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [backendBase, apiHeaders]);

  // Fetch active Danmaku King circuit atlas whenever brain cartridge switches
  useEffect(() => {
    let alive = true;
    fetch(`${backendBase}/api/brain/atlas`, { headers: apiHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: BrainAtlas | null) => {
        if (alive && d) setAtlas(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [backendBase, apiHeaders, brainId]);

  // Wait for BOTH atlas and bgPoints before creating the WebGL context (avoids double WebGL context churn!)
  useEffect(() => {
    const host = mountRef.current;
    if (!host || !atlas || !bgPoints) return;

    const width = Math.max(260, host.clientWidth || 380);
    const height = compact ? 156 : 210;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color().setRGB(0.025, 0.032, 0.062, THREE.SRGBColorSpace);

    const group = new THREE.Group();
    group.rotation.x = -0.15;
    scene.add(group);

    const camera = new THREE.PerspectiveCamera(44, width / height, 1, 120);
    camera.position.set(0, 0.4, 24.5);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = `${height}px`;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.cursor = "grab";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    // 1. 23,000-soma CC BY 4.0 Janelia MaleCNS whole-brain butterfly galaxy!
    if (bgPoints && bgPoints.points.length > 0) {
      const pts = bgPoints.points;
      const pos = new Float32Array(pts.length * 3);
      const col = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        pos[3 * i] = p[0];
        pos[3 * i + 1] = p[1];
        pos[3 * i + 2] = p[2];
        const c = CLASS_COLORS[p[3] | 0] ?? [0.3, 0.3, 0.35];
        col[3 * i] = c[0];
        col[3 * i + 1] = c[1];
        col[3 * i + 2] = c[2];
      }
      group.add(makePointCloud(pos, col, 0.16));
    }

    // 2. Co-registered active Danmaku King circuit overlay (brighter somas)
    const n = atlas.nodes.length;
    const cpos = new Float32Array(n * 3);
    const ccol = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const nd = atlas.nodes[i];
      cpos[3 * i] = nd[0];
      cpos[3 * i + 1] = nd[1];
      cpos[3 * i + 2] = nd[2];
      const c = REGION_COLORS[nd[3] | 0] ?? [0.5, 0.6, 0.8];
      ccol[3 * i] = c[0];
      ccol[3 * i + 1] = c[1];
      ccol[3 * i + 2] = c[2];
    }
    group.add(makePointCloud(cpos, ccol, 0.36));

    // 3. Glowing golden Giant Fiber (DNp01) escape command spheres!
    const gfGeo = new THREE.SphereGeometry(0.32, 14, 10);
    const gfMeshes: THREE.Mesh[] = [];
    for (const slot of atlas.gf_slots) {
      if (slot < 0 || slot >= n) continue;
      const m = makeFlashMaterial([1.0, 0.88, 0.25]);
      m.opacity = 0.55;
      const mesh = new THREE.Mesh(gfGeo, m);
      mesh.position.set(cpos[3 * slot], cpos[3 * slot + 1], cpos[3 * slot + 2]);
      group.add(mesh);
      gfMeshes.push(mesh);
    }

    // 4. 56-slot incandescent additive-blending 3D spike flash pool (exact desktop-fly flashPool!)
    const flashGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const flashPool: THREE.Mesh[] = [];
    const flashState: Array<{ ttl: number; dur: number; peak: number }> = [];
    for (let i = 0; i < 56; i++) {
      const m = makeFlashMaterial([0.75, 0.96, 1.0]);
      const node = new THREE.Mesh(flashGeo, m);
      node.visible = false;
      group.add(node);
      flashPool.push(node);
      flashState.push({ ttl: 0, dur: 1, peak: 0.85 });
    }
    let flashNext = 0;

    const triggerFlash = (slot: number, isGF: boolean, customRgb?: [number, number, number]) => {
      if (slot < 0 || slot >= n) return;
      const idx = flashNext;
      flashNext = (flashNext + 1) % flashPool.length;
      const node = flashPool[idx];
      node.position.set(cpos[3 * slot], cpos[3 * slot + 1], cpos[3 * slot + 2]);
      node.visible = true;
      const mat = node.material as THREE.MeshBasicMaterial;
      if (customRgb) {
        mat.color.setRGB(customRgb[0], customRgb[1], customRgb[2], THREE.SRGBColorSpace);
      } else if (isGF) {
        mat.color.setRGB(1.0, 0.92, 0.35, THREE.SRGBColorSpace);
      } else {
        const reg = atlas.nodes[slot][3] | 0;
        const rgb = reg === 3 ? [1.0, 0.45, 0.85] : reg === 4 ? [1.0, 0.68, 0.28] : [0.72, 0.95, 1.0];
        mat.color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      }
      const peak = isGF ? 1.0 : 0.88;
      mat.opacity = peak;
      const s = isGF ? 3.2 : 1.15;
      node.scale.set(s, s, s);
      const dur = isGF ? 0.55 : 0.28;
      flashState[idx] = { ttl: dur, dur, peak };
    };

    // 5. Reusable expanding golden 3D stimulation sphere ring (exact desktop-fly stimRing!)
    const ringMat = makeFlashMaterial([1.0, 0.9, 0.45]);
    ringMat.opacity = 0.28;
    ringMat.side = THREE.DoubleSide;
    const stimRing = new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 14), ringMat);
    stimRing.visible = false;
    group.add(stimRing);
    let stimRingT = 0;

    const triggerRing = (x: number, y: number, z: number) => {
      stimRing.position.set(x, y, z);
      stimRing.visible = true;
      stimRing.scale.set(0.45, 0.45, 0.45);
      ringMat.opacity = 0.85;
      stimRingT = 0.55;
    };

    // 6. Real 3D THREE.Raycaster click-to-stimulate + drag-to-orbit!
    const raycaster = new THREE.Raycaster();
    let idleSince = 3.0;
    let hovering = false;
    let dragging = false;
    let dragMoved = 0;
    let dragX = 0;
    let dragY = 0;
    let labelTimer: number | null = null;

    const showToast = (txt: string) => {
      setClickLabel(txt);
      if (labelTimer) window.clearTimeout(labelTimer);
      labelTimer = window.setTimeout(() => setClickLabel(""), 2400);
    };

    const handleClick = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      group.updateMatrixWorld();
      const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
      const a = raycaster.ray.origin.clone().applyMatrix4(inv);
      const b = raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(100)).applyMatrix4(inv);
      const d = b.sub(a).normalize();

      let best = -1;
      let bestPerp = Infinity;
      const ap = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        ap.set(cpos[3 * i] - a.x, cpos[3 * i + 1] - a.y, cpos[3 * i + 2] - a.z);
        const along = ap.dot(d);
        const perp = Math.hypot(ap.x - along * d.x, ap.y - along * d.y, ap.z - along * d.z);
        if (perp < bestPerp) {
          bestPerp = perp;
          best = i;
        }
      }
      if (best < 0) return;

      const ax = cpos[3 * best];
      const ay = cpos[3 * best + 1];
      const az = cpos[3 * best + 2];
      const reg = atlas.nodes[best][3] | 0;
      const lbl = atlas.node_labels?.[best] ?? "MaleCNS";
      let targetRegion = "central";
      let humanLabel = `⚡ ${lbl} 神经群电刺激！`;
      if (reg === 5 || lbl === "DNp01") {
        targetRegion = "giant_fiber";
        humanLabel = "⚡ 巨纤维 DNp01 · 模拟刺激";
      } else if (reg === 0) {
        targetRegion = "optic_L";
        humanLabel = `⚡ 左复眼迫近视觉 (${lbl}) · 左视叶`;
      } else if (reg === 1) {
        targetRegion = "optic_R";
        humanLabel = `⚡ 右复眼迫近视觉 (${lbl}) · 右视叶`;
      } else if (reg === 3) {
        targetRegion = "mushroom";
        humanLabel = `⚡ 蘑菇体 (${lbl})`;
      } else if (reg === 4) {
        targetRegion = "descending";
        humanLabel = `⚡ 下降神经元 (${lbl})`;
      }
      const count = atlas.region_sizes[targetRegion] ?? 0;
      if (!count) {
        showToast("当前卡带没有该区域的刺激目标");
        return;
      }
      // Flash nearby neighborhood in 3D + expanding stimRing
      for (let i = 0; i < n; i++) {
        const dx = cpos[3 * i] - ax;
        const dy = cpos[3 * i + 1] - ay;
        const dz = cpos[3 * i + 2] - az;
        if (dx * dx + dy * dy + dz * dz < 4.5) {
          triggerFlash(i, targetRegion === "giant_fiber", [1.0, 0.92, 0.45]);
        }
      }
      triggerRing(ax, ay, az);
      showToast(`${humanLabel} · 图节点 #${atlas.sampled_node_ids[best]} · 区域刺激 ${count} 个节点`);
      onStimRef.current(targetRegion);
    };

    const dom = renderer.domElement;
    const onDown = (ev: PointerEvent) => {
      dragging = true;
      dragMoved = 0;
      dragX = ev.clientX;
      dragY = ev.clientY;
      idleSince = 0;
      hovering = true;
      dom.style.cursor = "grabbing";
      dom.setPointerCapture(ev.pointerId);
    };
    const onMove = (ev: PointerEvent) => {
      hovering = true;
      idleSince = 0;
      if (!dragging) return;
      const dx = ev.clientX - dragX;
      const dy = ev.clientY - dragY;
      dragX = ev.clientX;
      dragY = ev.clientY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      group.rotation.y += dx * 0.008;
      group.rotation.x = Math.max(-1.15, Math.min(1.15, group.rotation.x + dy * 0.008));
    };
    const onUp = (ev: PointerEvent) => {
      if (dragging && dragMoved < 6) handleClick(ev);
      dragging = false;
      idleSince = 0;
      dom.style.cursor = "grab";
      if (dom.hasPointerCapture(ev.pointerId)) dom.releasePointerCapture(ev.pointerId);
    };
    const onEnter = () => {
      hovering = true;
      idleSince = 0;
    };
    const onLeave = () => {
      hovering = false;
      dragging = false;
      dom.style.cursor = "grab";
    };

    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointerenter", onEnter);
    dom.addEventListener("pointerleave", onLeave);

    const onResize = () => {
      if (!mountRef.current) return;
      const nw = Math.max(260, mountRef.current.clientWidth || 380);
      camera.aspect = nw / height;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, height);
    };
    window.addEventListener("resize", onResize);

    // 7. Continuous 60fps Three.js render loop driven by real connectome spikes!
    let rafId = 0;
    let lastT = performance.now() / 1000;
    let lastRenderT = 0;
    let spikeTickAcc = 0;


    renderer.render(scene, camera);

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const t = nowMs / 1000;
      if (powerRef.current && t - lastRenderT < 1 / 25) return;
      lastRenderT = t;
      const dt = Math.min(0.05, Math.max(0.001, t - lastT));
      lastT = t;

      // Exact desktop-fly gentle Y-axis orbit (parks while aiming)
      idleSince += dt;
      if (!dragging && (!hovering || idleSince > 4) && idleSince > 1.8) {
        group.rotation.y += 0.24 * dt;
      }

      // Feed live 60Hz Danmaku King spikes into the 3D incandescent flashPool!
      const pkt = telemRef.current;
      const gfPot = pkt?.neuro.gf_potential ?? 0;
      spikeTickAcc += dt;
      if (spikeTickAcc >= 0.045) {
        spikeTickAcc = 0;
        const spikes = pkt?.neuro.active_spikes ?? [];
        const take = Math.min(8, spikes.length);
        for (let i = 0; i < take; i++) {
          const slot = spikes[(Math.floor(t * 60) + i * 5) % spikes.length];
          triggerFlash(slot, false);
        }
        if (gfPot > 0.65 && atlas.gf_slots.length > 0) {
          triggerFlash(atlas.gf_slots[0], true);
        }
      }

      // Pulse Giant Fiber (DNp01) golden spheres with live potential
      const gfScale = 1.0 + gfPot * 1.45;
      for (const gm of gfMeshes) {
        gm.scale.set(gfScale, gfScale, gfScale);
        (gm.material as THREE.MeshBasicMaterial).opacity = 0.45 + gfPot * 0.55;
      }

      // Decay flashPool spheres
      for (let i = 0; i < flashPool.length; i++) {
        const st = flashState[i];
        if (st.ttl <= 0) continue;
        st.ttl -= dt;
        if (st.ttl <= 0) {
          flashPool[i].visible = false;
          continue;
        }
        (flashPool[i].material as THREE.MeshBasicMaterial).opacity = st.peak * (st.ttl / st.dur);
      }

      // Expand & fade golden stimulation ring
      if (stimRingT > 0) {
        stimRingT -= dt;
        const k = Math.max(0, stimRingT / 0.55);
        const s = 0.45 + 1.05 * (1 - k);
        stimRing.scale.set(s, s, s);
        ringMat.opacity = k * 0.85;
        if (stimRingT <= 0) stimRing.visible = false;
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      if (labelTimer) window.clearTimeout(labelTimer);
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointerenter", onEnter);
      dom.removeEventListener("pointerleave", onLeave);
      renderer.dispose();
    };
  }, [atlas, bgPoints, compact]);

  // Live Scrolling Spike Raster (Left brain blue vs Right brain orange + yellow R-L Steering Trace)
  useEffect(() => {
    const rCanvas = rasterCanvasRef.current;
    if (!rCanvas || compact || !telemetry) return;
    const rctx = rCanvas.getContext("2d");
    if (!rctx) return;

    const rw = rCanvas.width;
    const rh = rCanvas.height;
    const ld = telemetry.neuro.left_drive ?? 0;
    const rd = telemetry.neuro.right_drive ?? 0;
    rasterHistRef.current.push({
      spikes: (telemetry.neuro.active_spikes ?? []).slice(0, 22),
      lr: Math.max(-1, Math.min(1, (rd - ld) * 0.8)),
      gf: telemetry.neuro.gf_potential ?? 0,
    });
    if (rasterHistRef.current.length > 90) rasterHistRef.current.shift();

    rctx.fillStyle = "#030712";
    rctx.fillRect(0, 0, rw, rh);
    rctx.strokeStyle = "rgba(51, 65, 85, 0.5)";
    rctx.beginPath();
    rctx.moveTo(0, rh * 0.5);
    rctx.lineTo(rw, rh * 0.5);
    rctx.stroke();

    const hist = rasterHistRef.current;
    const dx = rw / 90;
    for (let t = 0; t < hist.length; t++) {
      const x = t * dx;
      for (const spk of hist[t].spikes) {
        const isLeft = spk % 2 === 0;
        const y = isLeft ? (spk % 24) * ((rh * 0.45) / 24) + 2 : rh * 0.52 + (spk % 24) * ((rh * 0.45) / 24);
        rctx.fillStyle = isLeft ? "rgba(56, 189, 248, 0.85)" : "rgba(251, 146, 60, 0.85)";
        rctx.fillRect(x, y, 2.2, 2.0);
      }
    }
    rctx.strokeStyle = "#facc15";
    rctx.lineWidth = 1.6;
    rctx.beginPath();
    for (let t = 0; t < hist.length; t++) {
      const x = t * dx;
      const y = rh * 0.5 - hist[t].lr * (rh * 0.36);
      if (t === 0) rctx.moveTo(x, y);
      else rctx.lineTo(x, y);
    }
    rctx.stroke();
  }, [telemetry, compact]);

  const gfPct = Math.round((telemetry?.neuro.gf_potential ?? 0) * 100);
  const bgCount = bgPoints?.points.length ?? 0;

  return (
    <div className="glass-panel rounded-2xl p-3 space-y-2 border border-purple-400/35">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-purple-300 whitespace-nowrap">
          <Brain className="w-3.5 h-3.5 flex-shrink-0" />
          <span>MaleCNS · {atlas ? (atlas.has_real_em_xyz ? "电镜坐标" : "模拟布局") : "加载中"} · {atlas?.n_sampled ?? 0}/{atlas?.n_total ?? 0} 节点</span>
        </div>
        <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1 whitespace-nowrap">
          <Zap className="w-3 h-3 flex-shrink-0" /> {compact ? "拖拽 · 点刺" : "拖拽旋转 · 点击电刺激"}
        </span>
      </div>

      {/* Three.js WebGL 23,000-soma Whole-Brain Mount */}
      <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#06080f]">
        <div ref={mountRef} className="w-full" style={{ height: compact ? 156 : 210 }} />

        {/* Subtle HUD corners */}
        <div className="pointer-events-none absolute top-1.5 left-2 right-2 flex items-center justify-between text-[9px] font-mono">
          <span className="text-cyan-300/80">L-OPTIC</span>
          <span className="text-sky-300/80">R-OPTIC</span>
        </div>
        <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[9px] font-mono">
          <span className="text-amber-300 font-bold">{atlas?.gf_slots.length ? `GF DNp01: ${gfPct}%` : "GF 无标注"}</span>
          <span className="text-slate-300/80">
            {`背景 ${bgCount} 胞体`}
          </span>
        </div>

        {/* Click-to-stimulate anatomical label toast */}
        {clickLabel && (
          <div className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-slate-950/90 border border-amber-400/60 text-[10px] font-bold text-amber-200 whitespace-nowrap shadow-lg">
            {clickLabel}
          </div>
        )}
      </div>

      {/* Quick Anatomical Region Stimulus Pills + Live Spike Raster */}
      {!compact && (
        <>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ["giant_fiber", "⚡ 刺激巨纤维 DNp01"],
                ["optic_L", "👁️ 刺左视叶"],
                ["optic_R", "👁️ 刺右视叶"],
                ["mushroom", "🍄 激活蘑菇体"],
                ["grooming", "🧼 刺激理毛中枢"],
              ] as const
            ).map(([reg, lbl]) => (
              <button
                key={reg}
                disabled={!atlas?.region_sizes[reg === "grooming" ? "central" : reg]}
                onClick={() => onStimulate(reg)}
                className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-900/90 hover:bg-purple-500/30 text-slate-200 border border-slate-700 hover:border-purple-400 transition"
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>
                实时神经脉冲光栅 <span className="text-sky-400">(左脑蓝</span> /{" "}
                <span className="text-orange-400">右脑橙</span> · <span className="text-amber-300">黄线=转向差)</span>
              </span>
              <span className="font-mono text-cyan-300">
                放电 {telemetry?.neuro.active_spikes?.length ?? 0} 胞体/帧
              </span>
            </div>
            <canvas
              ref={rasterCanvasRef}
              width={360}
              height={46}
              className="block w-full h-[46px] rounded-lg border border-slate-800"
            />
          </div>
        </>
      )}
    </div>
  );
};

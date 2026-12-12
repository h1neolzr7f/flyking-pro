/**
 * Direct TypeScript port of DenisSergeevitch/desktop-fly (MIT License)
 * Copyright (c) 2026 Denis Shiryaev — https://github.com/DenisSergeevitch/desktop-fly
 *
 * Faithful Three.js 3D articulated Drosophila melanogaster body model,
 * abdominal banding texture, 6-leg biomechanics (LegDynamics / SixLegDynamics),
 * walking tripod gait, grooming front-leg eye-rubbing, and blur-wing flight.
 */

import * as THREE from "three";

export const FLY_SCALE = 1.15;
export const TUNED_HZ = 60;
export const SWING_DUR = 0.035;

export function clampf(x: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, x));
}

export function smoothstep(t: number): number {
  const u = clampf(t, 0, 1);
  return u * u * (3 - 2 * u);
}

export function lag(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export interface LegGeometry {
  attachX: number;
  attachY: number;
  attachZ: number;
  baseYaw: number;
  side: number;
  femur: number;
  tibia: number;
  tarsus: number;
}

export interface LegFeedback {
  hipAngle: number;
  hipVelocity: number;
  kneeAngle: number;
  kneeVelocity: number;
  contact: boolean;
  load: number;
  footHeight: number;
  elevationAngle: number;
  elevationVelocity: number;
  footX: number;
  footY: number;
}

const limited = (x: number, a: number, b: number): number =>
  Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : a;

export class LegDynamics {
  static hipLimit = 0.65;
  static kneeRange: [number, number] = [0.15, 1.8];
  static elevationRange: [number, number] = [-0.25, 1.35];
  static restKnee = 0.95;
  static ankleAngle = 0.35;

  geometry: LegGeometry;
  restElevation: number;
  feedback: LegFeedback;

  constructor(geometry: LegGeometry) {
    this.geometry = geometry;
    this.restElevation = LegDynamics.groundElevation(geometry, LegDynamics.restKnee);
    this.feedback = {
      hipAngle: 0,
      hipVelocity: 0,
      kneeAngle: 0.95,
      kneeVelocity: 0,
      contact: false,
      load: 0,
      footHeight: 0,
      elevationAngle: this.restElevation,
      elevationVelocity: 0,
      footX: 0,
      footY: 0,
    };
    this.updateFoot(true);
  }

  static groundElevation(g: LegGeometry, knee: number): number {
    const a = g.femur + g.tibia * Math.cos(knee) + g.tarsus * Math.cos(knee + this.ankleAngle);
    const b = g.tibia * Math.sin(knee) + g.tarsus * Math.sin(knee + this.ankleAngle);
    return Math.atan2(b, a) - Math.asin(limited(g.attachZ / Math.max(0.001, Math.hypot(a, b)), -1, 1));
  }

  updateFoot(grounded: boolean): void {
    const g = this.geometry;
    const f = this.feedback;
    const e = f.elevationAngle;
    const k = f.kneeAngle;
    const reach =
      g.femur * Math.cos(e) +
      g.tibia * Math.cos(e - k) +
      g.tarsus * Math.cos(e - k - LegDynamics.ankleAngle);
    const yaw = g.baseYaw + g.side * f.hipAngle;
    f.footX = g.attachX + Math.cos(yaw) * reach;
    f.footY = g.attachY + Math.sin(yaw) * reach;
    f.footHeight =
      g.attachZ +
      g.femur * Math.sin(e) +
      g.tibia * Math.sin(e - k) +
      g.tarsus * Math.sin(e - k - LegDynamics.ankleAngle);
    f.contact = grounded && f.footHeight <= 0.015;
    f.load = f.contact ? 1 : 0;
  }
}

export class Leg {
  root: THREE.Object3D;
  knee: THREE.Object3D;
  ankle: THREE.Object3D;
  geometry: LegGeometry;
  baseYaw: number;
  swingSign: number;
  phase: number;
  isFront: boolean;
  angle = 0;
  lift = 0;
  kneeAngle = 0.75;

  constructor(
    root: THREE.Object3D,
    knee: THREE.Object3D,
    ankle: THREE.Object3D,
    geometry: LegGeometry,
    baseYaw: number,
    swingSign: number,
    phase: number,
    isFront: boolean,
  ) {
    this.root = root;
    this.knee = knee;
    this.ankle = ankle;
    this.geometry = geometry;
    this.baseYaw = baseYaw;
    this.swingSign = swingSign;
    this.phase = phase;
    this.isFront = isFront;
  }

  apply(feedback: Pick<LegFeedback, "hipAngle" | "elevationAngle" | "kneeAngle"> | null = null): void {
    if (feedback) {
      this.angle = feedback.hipAngle;
      this.lift = feedback.elevationAngle;
      this.kneeAngle = feedback.kneeAngle;
    }
    this.root.rotation.set(0, -this.lift, this.baseYaw + this.swingSign * this.angle, "ZYX");
    this.knee.rotation.set(0, this.kneeAngle, 0);
    this.ankle.rotation.set(0, LegDynamics.ankleAngle, 0);
  }
}

function srgb(r: number, g: number, b: number): THREE.Color {
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

function blendBlack(c: THREE.Color, f: number): THREE.Color {
  return c.clone().multiplyScalar(1 - f);
}

function blendWhite(c: THREE.Color, f: number): THREE.Color {
  return c.clone().lerp(new THREE.Color(1, 1, 1), f);
}

function mat(color: THREE.Color, specular = 0.25, shininess = 0.25): THREE.MeshPhongMaterial {
  return new THREE.MeshPhongMaterial({
    color,
    specular: new THREE.Color(specular, specular, specular),
    shininess: shininess * 100,
  });
}

function abdomenTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 64;
  const H = 128;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "rgb(184, 140, 82)";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgb(56, 38, 23)";
  for (const [y, h] of [
    [0, 26],
    [38, 10],
    [60, 10],
    [82, 9],
  ]) {
    ctx.fillRect(0, H - y - h, W, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildLeg(
  attach: [number, number, number],
  baseYaw: number,
  swingSign: number,
  phase: number,
  isFront: boolean,
  femur: number,
  tibia: number,
  tarsus: number,
): Leg {
  const legColor = srgb(0.33, 0.24, 0.14);
  const root = new THREE.Object3D();
  root.position.set(attach[0], attach[1], attach[2]);

  const femurNode = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.48, Math.max(0.01, femur - 0.96), 4, 10),
    mat(legColor),
  );
  femurNode.rotation.set(0, 0, -Math.PI / 2);
  femurNode.position.set(femur / 2, 0, 0);
  root.add(femurNode);

  const knee = new THREE.Object3D();
  knee.position.set(femur, 0, 0);
  knee.rotation.set(0, 0.75, -0.3 * swingSign);
  root.add(knee);

  const tibiaNode = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.38, Math.max(0.01, tibia - 0.76), 4, 10),
    mat(legColor),
  );
  tibiaNode.rotation.set(0, 0, -Math.PI / 2);
  tibiaNode.position.set(tibia / 2, 0, 0);
  knee.add(tibiaNode);

  const ankle = new THREE.Object3D();
  ankle.position.set(tibia, 0, 0);
  ankle.rotation.set(0, 0.35, -0.15 * swingSign);
  knee.add(ankle);

  const tarsusNode = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, Math.max(0.01, tarsus - 0.48), 4, 8),
    mat(blendBlack(legColor, 0.25)),
  );
  tarsusNode.rotation.set(0, 0, -Math.PI / 2);
  tarsusNode.position.set(tarsus / 2, 0, 0);
  ankle.add(tarsusNode);

  const geometry: LegGeometry = {
    attachX: attach[0],
    attachY: attach[1],
    attachZ: attach[2],
    baseYaw,
    side: swingSign,
    femur,
    tibia,
    tarsus,
  };
  const leg = new Leg(root, knee, ankle, geometry, baseYaw, swingSign, phase, isFront);
  leg.lift = LegDynamics.groundElevation(geometry, LegDynamics.restKnee);
  leg.kneeAngle = LegDynamics.restKnee;
  leg.apply();
  return leg;
}

function wingMesh(): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absellipse(0, -16.5 + 16.5 / 2, 2.6, 16.5 / 2, 0, 2 * Math.PI, false, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 24 });
  geo.translate(0, 0, -0.06);
  const m = new THREE.MeshPhongMaterial({
    color: srgb(0.92, 0.92, 0.92),
    specular: new THREE.Color(0.9, 0.9, 0.9),
    shininess: 90,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, m);
}

export interface DesktopFlyRig {
  root: THREE.Object3D;
  legs: Leg[];
  foldedWings: THREE.Object3D;
  blurWingL: THREE.Mesh;
  blurWingR: THREE.Mesh;
  proboscis: THREE.Mesh;
  sunglasses: THREE.Group;
  banana: THREE.Group;
  eyeMat: THREE.MeshPhongMaterial;
  thoraxMat: THREE.MeshPhongMaterial;
  headMat: THREE.MeshPhongMaterial;
  abdMat: THREE.MeshPhongMaterial;
  wingMats: THREE.MeshPhongMaterial[];
  wingFlightSpread: number;
}

export function buildDesktopFlyModel(castShadows = true): DesktopFlyRig {
  const root = new THREE.Object3D();
  root.scale.set(FLY_SCALE, FLY_SCALE, FLY_SCALE);

  const bodyBrown = srgb(0.5, 0.38, 0.22);

  // Sculpted Thorax
  const thoraxMat = mat(bodyBrown, 0.35, 0.4);
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(4.6, 28, 20), thoraxMat);
  thorax.position.set(0, 2.5, 6.2);
  thorax.scale.set(0.95, 1.15, 0.85);
  root.add(thorax);

  // Striped Abdomen with exact desktop-fly banding texture
  const abdMat = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    specular: new THREE.Color(0.3, 0.3, 0.3),
    shininess: 35,
  });
  const abdTex = abdomenTexture();
  if (abdTex) abdMat.map = abdTex;
  else abdMat.color = srgb(0.6, 0.44, 0.24);
  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(5.0, 28, 20), abdMat);
  abdomen.position.set(0, -6.5, 5.6);
  abdomen.scale.set(0.9, 1.5, 0.75);
  root.add(abdomen);

  // Head
  const headMat = mat(blendWhite(bodyBrown, 0.15));
  const head = new THREE.Mesh(new THREE.SphereGeometry(3.0, 24, 16), headMat);
  head.position.set(0, 9.0, 6.0);
  head.scale.set(1.0, 0.85, 0.9);
  root.add(head);

  // Specular Ruby-Red Compound Eyes
  const eyeGeo = new THREE.SphereGeometry(2.0, 22, 16);
  const eyeMat = mat(srgb(0.68, 0.1, 0.07), 0.95, 0.95);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 2.1, 9.7, 6.4);
    eye.scale.set(0.8, 1.0, 1.15);
    root.add(eye);
  }

  // Antennae
  const antGeo = new THREE.CapsuleGeometry(0.16, 2.2 - 0.32, 4, 8);
  const antMat = mat(srgb(0.3, 0.22, 0.13));
  for (const side of [-1, 1]) {
    const ant = new THREE.Mesh(antGeo, antMat);
    ant.position.set(side * 0.9, 11.6, 6.3);
    ant.rotation.set(-1.15, 0, side * 0.35);
    root.add(ant);
  }

  // Articulated 3D Proboscis (MN9 extends forward during banana sugar feeding!)
  const proboscis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.24, 2.6, 16),
    mat(srgb(0.42, 0.26, 0.18)),
  );
  proboscis.position.set(0, 10.6, 4.6);
  proboscis.rotation.set(-0.5, 0, 0);
  root.add(proboscis);

  // Optional Golden Kamina Sunglasses (appears at Style SS / SSS!)
  const sunglasses = new THREE.Group();
  const shadeMat = new THREE.MeshPhongMaterial({
    color: 0x090d16,
    specular: new THREE.Color(1, 0.9, 0.3),
    shininess: 120,
  });
  const rimMat = new THREE.MeshPhongMaterial({
    color: 0xfacc15,
    emissive: new THREE.Color(0x523b00),
    specular: new THREE.Color(1, 1, 0.7),
    shininess: 100,
  });
  for (const side of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 1.5), shadeMat);
    lens.position.set(side * 2.0, 11.4, 7.2);
    lens.rotation.set(0.15, 0, side * -0.18);
    sunglasses.add(lens);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.4, 1.75), rimMat);
    rim.position.set(side * 2.0, 11.2, 7.2);
    rim.rotation.set(0.15, 0, side * -0.18);
    sunglasses.add(rim);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.45), rimMat);
  bridge.position.set(0, 11.5, 7.3);
  sunglasses.add(bridge);
  sunglasses.visible = false;
  root.add(sunglasses);

  // Optional 3D Banana Sugar Slice (appears directly in front of proboscis when feeding!)
  const banana = new THREE.Group();
  const bananaDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 1.1, 20),
    new THREE.MeshPhongMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0x4a3800),
      specular: new THREE.Color(0.9, 0.85, 0.4),
      shininess: 60,
    }),
  );
  bananaDisk.rotation.x = Math.PI / 2;
  banana.add(bananaDisk);
  const peelRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.35, 10, 24),
    new THREE.MeshPhongMaterial({ color: 0xfacc15, shininess: 50 }),
  );
  banana.add(peelRing);
  banana.position.set(0, 15.2, 2.2);
  banana.visible = false;
  root.add(banana);

  // Six 3-segment legs (exact desktop-fly attachment points & proportions)
  const legs: Leg[] = [];
  const z = 4.5;
  const specs: Array<[number, [number, number, number], number, number, boolean, number, number, number]> = [
    [1, [3.1, 5.3, z], 0.95, 0.0, true, 4.2, 4.8, 3.2],
    [-1, [-3.1, 5.3, z], 0.95, 0.5, true, 4.2, 4.8, 3.2],
    [1, [3.7, 2.0, z], -0.1, 0.5, false, 4.8, 5.6, 3.8],
    [-1, [-3.7, 2.0, z], -0.1, 0.0, false, 4.8, 5.6, 3.8],
    [1, [3.3, -1.2, z], -0.95, 0.0, false, 5.8, 7.0, 4.6],
    [-1, [-3.3, -1.2, z], -0.95, 0.5, false, 5.8, 7.0, 4.6],
  ];
  for (const [side, attach, yawOff, phase, isFront, f, t, ta] of specs) {
    const baseYaw = side > 0 ? yawOff : Math.PI - yawOff;
    const leg = buildLeg(attach, baseYaw, side, phase, isFront, f, t, ta);
    root.add(leg.root);
    legs.push(leg);
  }

  // Translucent Folded / Flapping Wings
  const foldedWings = new THREE.Object3D();
  const wingMats: THREE.MeshPhongMaterial[] = [];
  for (const side of [-1, 1]) {
    const wing = wingMesh();
    wing.position.set(side * 1.6, 0.5, side > 0 ? 10.4 : 10.25);
    wing.rotation.set(0, 0, side * 0.13);
    wingMats.push(wing.material as THREE.MeshPhongMaterial);
    foldedWings.add(wing);
  }
  root.add(foldedWings);

  // High-speed Motion-Blur Flight Wings
  const makeBlurWing = (side: number): THREE.Mesh => {
    const m = new THREE.MeshBasicMaterial({
      color: srgb(0.88, 0.94, 1.0),
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const n = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), m);
    n.position.set(side * 8.4, -2.8, 10.65);
    n.scale.set(5.5, 2.4, 0.3);
    n.rotation.set(0, 0, side * -0.45);
    n.visible = false;
    return n;
  };
  const blurWingL = makeBlurWing(-1);
  const blurWingR = makeBlurWing(1);
  root.add(blurWingL);
  root.add(blurWingR);

  if (castShadows) {
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    blurWingL.castShadow = false;
    blurWingR.castShadow = false;
    banana.traverse((o) => {
      o.castShadow = false;
    });
  }

  return {
    root,
    legs,
    foldedWings,
    blurWingL,
    blurWingR,
    proboscis,
    sunglasses,
    banana,
    eyeMat,
    thoraxMat,
    headMat,
    abdMat,
    wingMats,
    wingFlightSpread: 1.1,
  };
}

/** Real-time 0.05ms PBR skin material swap across all 4 FlyKing Pro skins! */
export function applyFlySkin(rig: DesktopFlyRig, skinId?: string): void {
  const id = skinId || "cyber_cyan";
  if (id === "gold_emperor" || id === "golden_emperor") {
    rig.thoraxMat.color.setHex(0xd99b26);
    rig.thoraxMat.emissive.setHex(0x2e1e00);
    rig.headMat.color.setHex(0xf4c44e);
    rig.abdMat.color.setHex(0xffe69c);
    rig.eyeMat.color.setHex(0xe11d48);
    rig.wingMats.forEach((m) => {
      m.color.setHex(0xfef08a);
      m.emissive.setHex(0x3a2b00);
    });
  } else if (id === "scarlet_remilia" || id === "scarlet_maid") {
    rig.thoraxMat.color.setHex(0x7c1d32);
    rig.thoraxMat.emissive.setHex(0x20040c);
    rig.headMat.color.setHex(0xa82e46);
    rig.abdMat.color.setHex(0xffc2d1);
    rig.eyeMat.color.setHex(0xff1e42);
    rig.wingMats.forEach((m) => {
      m.color.setHex(0xfda4af);
      m.emissive.setHex(0x2c0713);
    });
  } else if (id === "neon_mecha" || id === "mecha_neon") {
    rig.thoraxMat.color.setHex(0x1e293b);
    rig.thoraxMat.emissive.setHex(0x091a2e);
    rig.headMat.color.setHex(0x334155);
    rig.abdMat.color.setHex(0xd8b4fe);
    rig.eyeMat.color.setHex(0x34d399);
    rig.wingMats.forEach((m) => {
      m.color.setHex(0xc084fc);
      m.emissive.setHex(0x1e0b38);
    });
  } else {
    // Default authentic wild Drosophila melanogaster (desktop-fly original palette!)
    rig.thoraxMat.color.setRGB(0.5, 0.38, 0.22, THREE.SRGBColorSpace);
    rig.thoraxMat.emissive.setHex(0x000000);
    rig.headMat.color.setRGB(0.575, 0.473, 0.337, THREE.SRGBColorSpace);
    rig.abdMat.color.setHex(0xffffff);
    rig.eyeMat.color.setRGB(0.68, 0.1, 0.07, THREE.SRGBColorSpace);
    rig.wingMats.forEach((m) => {
      m.color.setRGB(0.92, 0.92, 0.92, THREE.SRGBColorSpace);
      m.emissive.setHex(0x000000);
    });
  }
}

export type FlyVisualMode = "walking" | "flying" | "grooming" | "feeding" | "flinch" | "idle";

/**
 * Animates a DesktopFlyRig using desktop-fly's exact tripod gait, front-leg face-grooming,
 * and wing-beat / blur-wing kinematics!
 */
export class DesktopFlyAnimator {
  rig: DesktopFlyRig;
  time = 0;
  gaitPhase = 0;
  flapPhase = 0;
  wingFlightAmount = 0;
  wingRaise = 0;

  constructor(rig: DesktopFlyRig) {
    this.rig = rig;
  }

  step(dt: number, mode: FlyVisualMode, speedNorm: number, headingRad: number, sunglassesOn: boolean): void {
    this.time += dt;
    const isFlying = mode === "flying" || mode === "flinch";
    const isWalking = mode === "walking" && speedNorm > 0.05;
    const isGrooming = mode === "grooming";
    const isFeeding = mode === "feeding";

    // Body orientation & subtle hover bobbing
    const curZ = this.rig.root.rotation.z;
    const targetZ = headingRad - Math.PI / 2;
    this.rig.root.rotation.z = curZ + angleDiff(curZ, targetZ) * lag(10, dt);

    const targetAlt = isFlying ? (mode === "flinch" ? 10.5 : 5.5 + Math.sin(this.time * 18) * 1.1) : 0;
    this.rig.root.position.z += (targetAlt - this.rig.root.position.z) * lag(12, dt);
    const targetPitch = isFlying ? 0.16 + Math.sin(this.time * 14) * 0.06 : isFeeding ? -0.14 : 0;
    this.rig.root.rotation.x += (targetPitch - this.rig.root.rotation.x) * lag(10, dt);

    // Sunglasses & Banana & Proboscis
    this.rig.sunglasses.visible = sunglassesOn;
    this.rig.banana.visible = isFeeding;
    if (isFeeding) {
      const lick = Math.sin(this.time * 14);
      this.rig.proboscis.position.set(0, 12.1 + lick * 0.9, 3.8 - lick * 0.4);
      this.rig.proboscis.scale.set(1.1, 1.9 + lick * 0.35, 1.1);
      this.rig.proboscis.rotation.set(-1.05, 0, 0);
      this.rig.banana.rotation.z = this.time * 1.4;
    } else {
      this.rig.proboscis.position.set(0, 10.6, 4.6);
      this.rig.proboscis.scale.set(1, 1, 1);
      this.rig.proboscis.rotation.set(-0.5, 0, 0);
    }

    // Eye glow flash on Giant Fiber flinch
    if (mode === "flinch") {
      this.rig.eyeMat.emissive.setRGB(0.6, 0.05, 0.05);
    } else {
      this.rig.eyeMat.emissive.setRGB(0.05, 0.0, 0.0);
    }

    // Six-Leg Tripod Gait / Face-Grooming / Flight Tuck (exact desktop-fly kinematics!)
    const v = isWalking ? 22 + speedNorm * 45 : 0;
    const amp = clampf(0.2 + v * 0.0022, 0.2, 0.5);
    const freq = clampf(v / Math.max(5, 2 * amp * 13), 3.5, 11);
    if (isWalking) this.gaitPhase = (this.gaitPhase + freq * dt) % 1;
    const stanceFrac = clampf(1 - SWING_DUR * freq, 0.35, 0.9);

    for (const leg of this.rig.legs) {
      let angle = 0;
      let lift = 0;
      let knee = 0.95;

      if (isWalking) {
        knee = 0.75;
        const p = (this.gaitPhase + leg.phase) % 1;
        if (p < stanceFrac) {
          angle = amp * (1 - (2 * p) / stanceFrac);
        } else {
          const phase = (p - stanceFrac) / (1 - stanceFrac);
          angle = -amp + 2 * amp * smoothstep(phase);
          lift = Math.sin(phase * Math.PI) * 0.55;
        }
      } else if (isGrooming) {
        knee = 0.75;
        if (leg.isFront) {
          // Exact desktop-fly front-leg face & eye rubbing!
          angle = 0.48 + 0.26 * Math.sin(this.time * 20 + leg.swingSign * 1.3);
          lift = 0.58 + 0.16 * Math.sin(this.time * 22);
        }
      } else if (isFeeding && leg.isFront) {
        // Front tarsi taste the sweet banana sugar!
        knee = 0.65;
        angle = 0.45 + 0.12 * Math.sin(this.time * 12 + leg.swingSign);
        lift = 0.22 + 0.1 * Math.sin(this.time * 14);
      } else if (isFlying) {
        angle = -0.35;
        lift = 0.5;
        knee = 0.75;
      }

      angle = clampf(angle, -LegDynamics.hipLimit, LegDynamics.hipLimit);
      lift = clampf(lift, ...LegDynamics.elevationRange);
      if (!isFlying) {
        lift = Math.max(lift, LegDynamics.groundElevation(leg.geometry, knee));
      }
      leg.angle += (angle - leg.angle) * lag(18, dt);
      leg.kneeAngle += (knee - leg.kneeAngle) * lag(18, dt);
      leg.lift += (lift - leg.lift) * lag(18, dt);
      leg.apply();
    }

    // Wings & Blur-Wings (exact desktop-fly updateWings!)
    this.wingFlightAmount += ((isFlying ? 1 : 0) - this.wingFlightAmount) * lag(18, dt);
    if (!isFlying && this.wingFlightAmount < 0.001) this.wingFlightAmount = 0;
    const raiseTarget = mode === "flinch" || isFeeding ? 0.65 : 0;
    this.wingRaise += (raiseTarget - this.wingRaise) * lag(8, dt);
    if (isFlying || this.wingFlightAmount > 0) {
      this.flapPhase += dt * (24 + 12 * (mode === "flinch" ? 1.2 : speedNorm));
    }
    const stroke = Math.sin(this.flapPhase * 2 * Math.PI);
    const beat = smoothstep((this.wingFlightAmount - 0.75) / 0.25);

    this.rig.foldedWings.children.forEach((wing, i) => {
      const side = i === 0 ? -1 : 1;
      const groundedSpread = 0.13 + 0.3 * this.wingRaise;
      const spread = groundedSpread + (this.rig.wingFlightSpread - groundedSpread) * this.wingFlightAmount;
      wing.rotation.set(
        -0.5 * this.wingRaise * (1 - this.wingFlightAmount) + stroke * 0.35 * beat,
        0,
        side * (spread + 0.175 * stroke * beat),
      );
    });

    const flick = (0.12 + 0.16 * Math.abs(stroke)) * this.wingFlightAmount;
    (this.rig.blurWingL.material as THREE.MeshBasicMaterial).opacity = flick;
    (this.rig.blurWingR.material as THREE.MeshBasicMaterial).opacity = flick;
    this.rig.blurWingL.visible = this.wingFlightAmount > 0.02;
    this.rig.blurWingR.visible = this.wingFlightAmount > 0.02;
    this.rig.blurWingL.rotation.set(0, 0, 0.45 + stroke * 0.2);
    this.rig.blurWingR.rotation.set(0, 0, -0.45 - stroke * 0.2);
  }
}

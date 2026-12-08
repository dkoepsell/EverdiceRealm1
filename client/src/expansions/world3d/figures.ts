/** Everdice 3D: blocky figures for heroes, townsfolk and monsters. */
import * as THREE from "three";
import type { Look3D } from "./model";

const matCache = new Map<string, THREE.MeshLambertMaterial>();
export const mat = (c: number | string, o: Partial<THREE.MeshLambertMaterialParameters> = {}) => {
  const k = `${c}|${JSON.stringify(o)}`;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o }); matCache.set(k, m); }
  return m;
};
const geoCache = new Map<string, THREE.BoxGeometry>();
const boxGeo = (w: number, h: number, d: number) => { const k = `${w},${h},${d}`; let g = geoCache.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); } return g; };

const SKIN = 0xeec39a;
function box(g: THREE.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}

interface PersonOpts { body: number; skin?: number; legs?: number; hat?: string; gear?: string; shield?: boolean; shieldColor?: number; robe?: boolean; holy?: boolean; apron?: boolean; ears?: boolean; scale?: number; ghost?: boolean }

function person(o: PersonOpts) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.scale.setScalar(o.scale ?? 1); g.add(inner);
  const legs = o.legs ?? 0x3b3a45;
  inner.userData.legL = box(inner, 0.14, 0.42, 0.16, legs, -0.09, 0.21, 0);
  inner.userData.legR = box(inner, 0.14, 0.42, 0.16, legs, 0.09, 0.21, 0);
  box(inner, 0.38, 0.42, 0.24, o.body, 0, 0.63, 0);
  if (o.apron) box(inner, 0.3, 0.36, 0.02, 0xeeeeee, 0, 0.6, 0.13);
  if (o.holy) { box(inner, 0.04, 0.2, 0.02, 0xfbf236, 0, 0.66, 0.13); box(inner, 0.14, 0.04, 0.02, 0xfbf236, 0, 0.7, 0.13); }
  if (o.robe) box(inner, 0.42, 0.3, 0.28, o.body, 0, 0.3, 0);
  inner.userData.armL = box(inner, 0.1, 0.38, 0.12, o.body, -0.25, 0.64, 0);
  inner.userData.armR = box(inner, 0.1, 0.38, 0.12, o.body, 0.25, 0.64, 0);
  box(inner, 0.26, 0.26, 0.26, o.skin ?? SKIN, 0, 0.98, 0);
  box(inner, 0.05, 0.05, 0.02, 0x1b1a2a, 0.06, 1.0, 0.13); box(inner, 0.05, 0.05, 0.02, 0x1b1a2a, -0.06, 1.0, 0.13);
  switch (o.hat) {
    case "helm": box(inner, 0.3, 0.12, 0.3, 0xc9cdd1, 0, 1.14, 0); break;
    case "wizard": { const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 6), mat(o.body)); c.position.set(0, 1.35, 0); inner.add(c); box(inner, 0.46, 0.04, 0.46, o.body, 0, 1.12, 0); break; }
    case "hood": box(inner, 0.3, 0.3, 0.3, o.body, 0, 1.01, -0.03); box(inner, 0.2, 0.16, 0.04, o.skin ?? SKIN, 0, 0.98, 0.14); break;
    case "crown": for (let i = 0; i < 3; i++) box(inner, 0.06, 0.12, 0.06, 0xfbf236, -0.1 + i * 0.1, 1.16, 0.08); box(inner, 0.28, 0.05, 0.28, 0xfbf236, 0, 1.12, 0); break;
    case "straw": box(inner, 0.5, 0.04, 0.5, 0xe3c27a, 0, 1.12, 0); box(inner, 0.26, 0.1, 0.26, 0xe3c27a, 0, 1.17, 0); break;
    case "cap": box(inner, 0.28, 0.08, 0.28, 0xffffff, 0, 1.13, 0); break;
    case "feather": box(inner, 0.32, 0.08, 0.32, o.body, 0, 1.13, 0); box(inner, 0.03, 0.22, 0.03, 0xfbf236, 0.12, 1.26, -0.05); break;
    case "horns": box(inner, 0.06, 0.16, 0.06, 0xe6dcc4, -0.12, 1.16, 0); box(inner, 0.06, 0.16, 0.06, 0xe6dcc4, 0.12, 1.16, 0); break;
  }
  if (o.ears) { box(inner, 0.16, 0.06, 0.04, o.skin ?? SKIN, -0.19, 1.02, 0); box(inner, 0.16, 0.06, 0.04, o.skin ?? SKIN, 0.19, 1.02, 0); }
  const hand = new THREE.Group(); hand.position.set(0.25, 0.48, 0.06); inner.add(hand);
  switch (o.gear) {
    case "sword": box(hand, 0.05, 0.6, 0.03, 0xe6e6e6, 0, 0.3, 0.05); box(hand, 0.16, 0.04, 0.05, 0xfbf236, 0, 0.02, 0.05); break;
    case "staff": box(hand, 0.05, 1.2, 0.05, 0x663931, 0, 0.35, 0.05); box(hand, 0.1, 0.1, 0.1, 0x9ee6f5, 0, 0.98, 0.05); break;
    case "dagger": box(hand, 0.04, 0.3, 0.03, 0xc9cdd1, 0, 0.15, 0.05); break;
    case "mace": box(hand, 0.05, 0.5, 0.05, 0x663931, 0, 0.2, 0.05); box(hand, 0.13, 0.13, 0.13, 0xc9cdd1, 0, 0.48, 0.05); break;
    case "bow": box(hand, 0.03, 0.8, 0.03, 0x663931, 0.02, 0.2, 0.1); break;
    case "club": box(hand, 0.1, 0.7, 0.1, 0x663931, 0, 0.3, 0.05); break;
    case "axe": box(hand, 0.05, 0.7, 0.05, 0x663931, 0, 0.3, 0.05); box(hand, 0.2, 0.18, 0.04, 0xc9cdd1, 0.08, 0.6, 0.05); break;
    case "spear": box(hand, 0.04, 1.3, 0.04, 0x663931, 0, 0.4, 0.05); box(hand, 0.07, 0.15, 0.07, 0xc9cdd1, 0, 1.08, 0.05); break;
    case "lute": box(inner, 0.26, 0.2, 0.06, 0xa86a45, 0, 0.6, 0.16); break;
  }
  if (o.shield) box(inner, 0.06, 0.36, 0.3, o.shieldColor ?? 0xa86a45, -0.32, 0.62, 0.04);
  if (o.ghost) g.traverse((m) => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).material = mat(0xcbdbfc, { transparent: true, opacity: 0.55 }); });
  return g;
}

function beast(o: { color: number; snout?: number; scale?: number; legs?: number; long?: boolean }) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.scale.setScalar(o.scale ?? 1); g.add(inner);
  box(inner, 0.3, 0.26, o.long === false ? 0.4 : 0.7, o.color, 0, 0.4, 0);
  box(inner, 0.24, 0.22, 0.28, o.color, 0, 0.52, 0.42);
  box(inner, 0.12, 0.1, 0.16, o.snout ?? o.color, 0, 0.47, 0.6);
  box(inner, 0.04, 0.04, 0.02, 0xfbf236, 0.07, 0.56, 0.57); box(inner, 0.04, 0.04, 0.02, 0xfbf236, -0.07, 0.56, 0.57);
  const legs = o.legs ?? 4;
  const lz = legs > 4 ? [0.25, 0.08, -0.08, -0.25] : [0.25, -0.25];
  for (const z of lz) for (const x of [0.1, -0.1]) box(inner, 0.08, 0.3, 0.08, o.color, x * (legs > 4 ? 2.2 : 1), 0.15, z);
  return g;
}

const LOOKS: Record<Look3D, () => THREE.Group> = {
  fighter: () => person({ body: 0x5b6ee1, hat: "helm", gear: "sword", shield: true, shieldColor: 0x7a86e8 }),
  paladin: () => person({ body: 0xdfe3ea, hat: "helm", gear: "sword", shield: true, shieldColor: 0xfbf236, holy: true }),
  barbarian: () => person({ body: 0x8f563b, gear: "axe", hat: "horns" }),
  wizard: () => person({ body: 0x76428a, hat: "wizard", gear: "staff", robe: true }),
  sorcerer: () => person({ body: 0xd95763, hat: "none", gear: "staff", robe: true }),
  warlock: () => person({ body: 0x45283c, hat: "hood", gear: "staff", robe: true }),
  rogue: () => person({ body: 0x37946e, hat: "hood", gear: "dagger", scale: 0.85 }),
  ranger: () => person({ body: 0x4b692f, hat: "hood", gear: "bow" }),
  monk: () => person({ body: 0xdf7126, gear: "none" }),
  druid: () => person({ body: 0x6abe30, hat: "hood", gear: "staff", robe: true }),
  cleric: () => person({ body: 0xe8dcc0, gear: "mace", holy: true, shield: true, legs: 0x8f563b }),
  bard: () => person({ body: 0xd95763, hat: "feather", gear: "lute" }),
  adventurer: () => person({ body: 0x8f563b, gear: "sword" }),
  goblin: () => person({ body: 0x8f3a2a, skin: 0x99e550, ears: true, gear: "sword", scale: 0.72, legs: 0x4a3a2a }),
  goblin_archer: () => person({ body: 0x6a4a2a, skin: 0x99e550, ears: true, gear: "bow", hat: "hood", scale: 0.72, legs: 0x4a3a2a }),
  goblin_boss: () => person({ body: 0x8f2a2a, skin: 0x8acd40, ears: true, gear: "sword", hat: "crown", shield: true, shieldColor: 0x55535f, scale: 0.9 }),
  orc: () => person({ body: 0x5a3a2a, skin: 0x7aa860, gear: "axe", scale: 1.1 }),
  bandit: () => person({ body: 0x6a3a3a, hat: "hood", gear: "sword" }),
  cultist: () => person({ body: 0x2a2030, hat: "hood", gear: "staff", robe: true }),
  knight: () => person({ body: 0x9badb7, hat: "helm", gear: "spear", shield: true, shieldColor: 0xac3232 }),
  skeleton: () => person({ body: 0xe6dcc4, skin: 0xf0e8d0, legs: 0xe6dcc4, gear: "sword", scale: 0.95 }),
  zombie: () => person({ body: 0x4a5a3a, skin: 0x7f9a6a, legs: 0x3a3a2a, gear: "none" }),
  ghost: () => person({ body: 0xcbdbfc, robe: true, gear: "none", ghost: true }),
  wolf: () => beast({ color: 0x7a6a5a, snout: 0x5a4a3a }),
  rat: () => beast({ color: 0x847e87, scale: 0.6 }),
  spider: () => beast({ color: 0x2a2838, legs: 8, long: false, scale: 0.9 }),
  bear: () => beast({ color: 0x663931, scale: 1.5 }),
  brute: () => person({ body: 0x8f563b, skin: 0x8aa468, gear: "club", scale: 1.5 }),
  villager: () => person({ body: 0xdf7126, gear: "none" }),
  barkeep: () => person({ body: 0x8f563b, apron: true, hat: "cap" }),
  elder: () => person({ body: 0x847e87, gear: "staff", robe: true }),
  patron: () => person({ body: 0x5b6ee1, gear: "none" }),
  minstrel: () => person({ body: 0xd95763, hat: "feather", gear: "lute" }),
  captain: () => person({ body: 0xac3232, hat: "helm", gear: "spear", shield: true, shieldColor: 0xac3232 }),
  priest: () => person({ body: 0xf1e6c8, holy: true, robe: true, gear: "staff" }),
};

export function makeFigure(look: Look3D, scale = 1): THREE.Group {
  const f = (LOOKS[look] ?? LOOKS.adventurer)();
  if (scale !== 1) f.scale.setScalar(scale);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; ring.visible = false; f.add(ring);
  f.userData.ring = ring; f.userData.seed = Math.random() * 10;
  return f;
}

export function animateFigure(f: THREE.Object3D, t: number, moving: boolean) {
  const inner = f.children[0] as THREE.Object3D | undefined;
  const u = inner?.userData;
  if (!u) return;
  const sw = moving ? Math.sin(t * 12) * 0.5 : 0;
  if (u.legL) { u.legL.rotation.x = sw; u.legR.rotation.x = -sw; }
  if (u.armL) { u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8; }
  inner!.position.y = moving ? Math.abs(Math.sin(t * 12)) * 0.04 : Math.sin(t * 2 + (f.userData.seed ?? 0)) * 0.01;
}

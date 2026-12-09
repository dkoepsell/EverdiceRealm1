// Everdice 3D: blocky figures for the party, townsfolk and monsters.
import * as THREE from "three";

const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const SKIN = 0xeec39a;

function box(g, w, h, d, c, x, y, z, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
  m.position.set(x, y, z); m.castShadow = true; if (name) m.name = name; g.add(m); return m;
}

/** A person: legs, body, arms, head, then the class's gear. About 1.15 units (six feet) tall. */
function person(o) {
  const g = new THREE.Group(), s = o.scale ?? 1;
  const inner = new THREE.Group(); inner.scale.setScalar(s); g.add(inner);
  const legs = o.legs ?? 0x3b3a45;
  inner.userData.legL = box(inner, 0.14, 0.42, 0.16, legs, -0.09, 0.21, 0);
  inner.userData.legR = box(inner, 0.14, 0.42, 0.16, legs, 0.09, 0.21, 0);
  box(inner, 0.38, 0.42, 0.24, o.body, 0, 0.63, 0, "body");
  if (o.apron) box(inner, 0.3, 0.36, 0.02, 0xeeeeee, 0, 0.6, 0.13);
  if (o.holy) { box(inner, 0.04, 0.2, 0.02, 0xfbf236, 0, 0.66, 0.13); box(inner, 0.14, 0.04, 0.02, 0xfbf236, 0, 0.7, 0.13); }
  if (o.robe) box(inner, 0.42, 0.3, 0.28, o.body, 0, 0.3, 0);
  inner.userData.armL = box(inner, 0.1, 0.38, 0.12, o.body, -0.25, 0.64, 0);
  inner.userData.armR = box(inner, 0.1, 0.38, 0.12, o.body, 0.25, 0.64, 0);
  box(inner, 0.26, 0.26, 0.26, o.skin ?? SKIN, 0, 0.98, 0, "head");
  box(inner, 0.05, 0.05, 0.02, 0x1b1a2a, 0.06, 1.0, 0.13); box(inner, 0.05, 0.05, 0.02, 0x1b1a2a, -0.06, 1.0, 0.13);
  switch (o.hat) {
    case "helm": box(inner, 0.3, 0.12, 0.3, 0xc9cdd1, 0, 1.14, 0); break;
    case "wizard": { const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 6), mat(o.body)); c.position.set(0, 1.35, 0); inner.add(c); box(inner, 0.46, 0.04, 0.46, o.body, 0, 1.12, 0); break; }
    case "hood": box(inner, 0.3, 0.3, 0.3, o.body, 0, 1.01, -0.03); box(inner, 0.2, 0.16, 0.04, o.skin ?? SKIN, 0, 0.98, 0.14); break;
    case "crown": for (let i = 0; i < 3; i++) box(inner, 0.06, 0.12, 0.06, 0xfbf236, -0.1 + i * 0.1, 1.16, 0.08); box(inner, 0.28, 0.05, 0.28, 0xfbf236, 0, 1.12, 0); break;
    case "straw": box(inner, 0.5, 0.04, 0.5, 0xe3c27a, 0, 1.12, 0); box(inner, 0.26, 0.1, 0.26, 0xe3c27a, 0, 1.17, 0); break;
    case "cap": box(inner, 0.28, 0.08, 0.28, 0xffffff, 0, 1.13, 0); break;
    case "feather": box(inner, 0.32, 0.08, 0.32, o.body, 0, 1.13, 0); box(inner, 0.03, 0.22, 0.03, 0xfbf236, 0.12, 1.26, -0.05); break;
  }
  if (o.ears) { box(inner, 0.16, 0.06, 0.04, o.skin, -0.19, 1.02, 0); box(inner, 0.16, 0.06, 0.04, o.skin, 0.19, 1.02, 0); }
  const hand = new THREE.Group(); hand.position.set(0.25, 0.48, 0.06); inner.add(hand); inner.userData.hand = hand;
  switch (o.gear) {
    case "sword": box(hand, 0.05, 0.6, 0.03, 0xe6e6e6, 0, 0.3, 0.05); box(hand, 0.16, 0.04, 0.05, 0xfbf236, 0, 0.02, 0.05); break;
    case "staff": box(hand, 0.05, 1.2, 0.05, 0x663931, 0, 0.35, 0.05); box(hand, 0.1, 0.1, 0.1, 0x9ee6f5, 0, 0.98, 0.05); break;
    case "dagger": box(hand, 0.04, 0.3, 0.03, 0xc9cdd1, 0, 0.15, 0.05); break;
    case "mace": box(hand, 0.05, 0.5, 0.05, 0x663931, 0, 0.2, 0.05); box(hand, 0.13, 0.13, 0.13, 0xc9cdd1, 0, 0.48, 0.05); break;
    case "bow": box(hand, 0.03, 0.8, 0.03, 0x663931, 0.02, 0.2, 0.1); break;
    case "club": box(hand, 0.1, 0.7, 0.1, 0x663931, 0, 0.3, 0.05); break;
    case "spear": box(hand, 0.04, 1.3, 0.04, 0x663931, 0, 0.4, 0.05); box(hand, 0.07, 0.15, 0.07, 0xc9cdd1, 0, 1.08, 0.05); break;
  }
  if (o.shield) box(inner, 0.06, 0.36, 0.3, o.shieldColor ?? 0xa86a45, -0.32, 0.62, 0.04);
  return g;
}

function beast(o) {
  const g = new THREE.Group(), s = o.scale ?? 1;
  const inner = new THREE.Group(); inner.scale.setScalar(s); g.add(inner);
  box(inner, 0.3, 0.26, 0.7, o.color, 0, 0.4, 0, "body");
  box(inner, 0.24, 0.22, 0.28, o.color, 0, 0.52, 0.42, "head");
  box(inner, 0.12, 0.1, 0.16, o.snout ?? o.color, 0, 0.47, 0.6);
  box(inner, 0.04, 0.04, 0.02, 0xfbf236, 0.07, 0.56, 0.57); box(inner, 0.04, 0.04, 0.02, 0xfbf236, -0.07, 0.56, 0.57);
  box(inner, 0.06, 0.12, 0.05, o.color, 0.08, 0.68, 0.36); box(inner, 0.06, 0.12, 0.05, o.color, -0.08, 0.68, 0.36);
  for (const [x, z] of [[0.1, 0.25], [-0.1, 0.25], [0.1, -0.25], [-0.1, -0.25]]) box(inner, 0.08, 0.3, 0.08, o.leg ?? o.color, x, 0.15, z);
  const tail = box(inner, 0.06, 0.06, 0.3, o.color, 0, 0.5, -0.45); tail.rotation.x = 0.5;
  return g;
}

const LOOKS = {
  fighter: (c) => person({ body: c, hat: "helm", gear: "sword", shield: true, shieldColor: 0x7a86e8 }),
  wizard: (c) => person({ body: c, hat: "wizard", gear: "staff", robe: true }),
  rogue: (c) => person({ body: c, hat: "hood", gear: "dagger", scale: 0.8 }),
  cleric: (c) => person({ body: c, hat: "none", gear: "mace", holy: true, shield: true, scale: 0.85, legs: 0x8f563b }),
  goblin: () => person({ body: 0x8f3a2a, skin: 0x99e550, ears: true, gear: "sword", scale: 0.72, legs: 0x4a3a2a }),
  goblin_archer: () => person({ body: 0x6a4a2a, skin: 0x99e550, ears: true, gear: "bow", hat: "hood", scale: 0.72, legs: 0x4a3a2a }),
  goblin_boss: () => person({ body: 0x8f2a2a, skin: 0x8acd40, ears: true, gear: "sword", hat: "crown", shield: true, shieldColor: 0x55535f, scale: 0.9 }),
  skeleton: () => person({ body: 0xe6dcc4, skin: 0xf0e8d0, legs: 0xe6dcc4, gear: "sword", scale: 0.95 }),
  zombie: () => person({ body: 0x4a5a3a, skin: 0x7f9a6a, legs: 0x3a3a2a, gear: "none" }),
  bandit: () => person({ body: 0x6a3a3a, hat: "hood", gear: "sword" }),
  wolf: () => beast({ color: 0x7a6a5a, snout: 0x5a4a3a }),
  rat: () => beast({ color: 0x847e87, scale: 0.6 }),
  barkeep: () => person({ body: 0x8f563b, apron: true, hat: "cap" }),
  captain: () => person({ body: 0xac3232, hat: "helm", gear: "spear", shield: true, shieldColor: 0xac3232 }),
  farmer: () => person({ body: 0x6a8a3a, hat: "straw", gear: "none", legs: 0x5a4a3a }),
  priest: () => person({ body: 0xf1e6c8, holy: true, robe: true, gear: "staff" }),
  patron: (c) => person({ body: c ?? 0x5b6ee1, gear: "none" }),
  bard: () => person({ body: 0xd95763, hat: "feather", gear: "none" }),
  pell: () => person({ body: 0x9c8a6a, gear: "none", scale: 0.85 }),
};

export function makeFigure(look, color) {
  const f = (LOOKS[look] ?? LOOKS.patron)(color);
  // A selection ring under the feet, hidden until needed.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; f.add(ring); f.userData.ring = ring;
  return f;
}

/** Walk cycle and idle bob. t in seconds, moving 0..1. */
export function animateFigure(f, t, moving) {
  const inner = f.children[0];
  const u = inner?.userData;
  if (!u) return;
  const sw = moving ? Math.sin(t * 12) * 0.5 : 0;
  if (u.legL) { u.legL.rotation.x = sw; u.legR.rotation.x = -sw; }
  if (u.armL) { u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8; }
  inner.position.y = moving ? Math.abs(Math.sin(t * 12)) * 0.04 : Math.sin(t * 2 + (f.userData.seed ?? 0)) * 0.01;
}

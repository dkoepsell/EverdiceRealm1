// Everdice 3D: The Barrow Mouth. A free-roaming 3D world on the fifth-edition rules.
import * as THREE from "three";
import { buildWorld } from "./world.js";
import { makeFigure, animateFigure } from "./figures.js";
import * as R from "./rules.js";
import { teach as teachOnce, TIPS, helpHtml, setTeaching, resetTeaching } from "./teach.js";

const $ = (id) => document.getElementById(id);
const teach = (key) => teachOnce(key, log);
const check = (c, ...a) => { if (c?.kind === "pc") teach("check"); return R.check(c, ...a); };
const saveRoll = (c, ...a) => { if (c?.kind === "pc") teach("save"); return R.save(c, ...a); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

// ── Renderer, camera, light ─────────────────────────────────────────────────
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a5a2a, 0.9);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 120 });
scene.add(hemi, sun, sun.target);
const torch = new THREE.PointLight(0xffb060, 0, 11, 1.5); scene.add(torch);
scene.fog = new THREE.Fog(0x9fd4ef, 40, 120);

let pixel = true;
function resize() {
  renderer.setPixelRatio(pixel ? Math.max(0.3, 0.42 * Math.min(devicePixelRatio, 2) / 1.5) : Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener("resize", resize);

const W = buildWorld(scene);
const A = W.areas;

// ── State ───────────────────────────────────────────────────────────────────
const party = R.makeParty();
const S = { area: "overworld", lead: 0, min: 8 * 60, day: 1, flags: {}, quests: {}, gold: 40, pack: { potion: 3 }, sneaking: false, mode: "title", ringOn: null, xpPool: 0 };
const npcs = [], foes = [];
let clockAcc = 0;

function place(e, area, x, z) {
  e.area = area; e.x = x; e.z = z;
  const p = A[area].world(x, z); e.fig.position.copy(p); e.from = null; e.path = [];
}
for (const p of party) { p.fig = makeFigure(p.look, p.color); p.fig.userData.seed = Math.random() * 10; p.fig.userData.ent = p; scene.add(p.fig); }
party.forEach((p, i) => place(p, "overworld", 60 + (i % 2), 86 + Math.floor(i / 2)));

// ── Townsfolk ───────────────────────────────────────────────────────────────
const TALK = {
  agna: {
    name: "Mother Agna", look: "barkeep", role: "Barkeep of the Gilded Flagon",
    greet: () => S.flags.pell_home ? "Agna throws her arms around the nearest of you. \"You brought my [Pell] home. Your [room] is free, now and always.\"" : "A broad woman wipes the same mug for the third time. \"Welcome to the [Gilded Flagon], loves.\"",
    topics: {
      name: "Agna. Mother Agna, they call me, since I mother half this village.",
      job: "I keep the Flagon. [Ale], a hot meal, and a [room] for the night.",
      "gilded flagon": "Oldest inn on the east road. My grandmother poured the first ale here.",
      ale: "Two coppers a mug, and it's the best in the valley.",
      room: () => S.flags.pell_home ? "Free for you, always. Rest well." : "Five silver for a bed and breakfast. You'll wake rested.",
      goblins: "Thieving little wretches. They've had Hobb's hens, and they come up the [east road] after dark.",
      "east road": "Runs past the woods to the old [barrow]. Nobody goes that way now.",
      barrow: "Don't speak of that place in my house. Please.",
      pell: () => S.flags.agna_secret ? "My boy. Sixteen, and braver than he's got sense. He went east after the hens three nights ago." : "Who told you that name?",
    },
    checks: { goblins: { skill: "insight", dc: 13, label: "Insight: is she hiding something?", ok: () => { S.flags.agna_secret = true; quest("pell", "Find Pell", "Agna's son Pell went east after the goblins three nights ago and never came back. He may be in the Barrow."); return "Her hands shake. \"My son. My [Pell]. He went after the hens three nights back, toward the [barrow]. He hasn't come home.\""; }, fail: "She smiles too brightly and refills a mug that wasn't empty. You can't read her." } },
    actions: () => [{ label: S.flags.pell_home ? "Rest in your room (free)" : "Rent a room (5 sp): long rest", run: () => { if (!S.flags.pell_home) { if (S.gold < 0.5) return say("You can't afford it."); S.gold -= 0.5; } closeDlg(); longRest("a soft bed at the Gilded Flagon"); } }],
  },
  mara: {
    name: "Captain Mara", look: "captain", role: "Captain of the Millbrook watch",
    greet: () => S.flags.camp_cleared && !S.flags.camp_paid ? "Mara looks at the goblin ears on your belt and laughs. \"So it's done? Then you've earned your [reward].\"" : "A woman in a red cloak leans on a spear. \"Strangers. Good. I need [swords].\"",
    topics: {
      name: "Captain Mara of the Millbrook watch. The whole watch, these days.",
      job: "Keeping the peace, with two farmhands and a spear. The [goblins] make it hard.",
      swords: () => { quest("camp", "Goblin trouble", "Captain Mara will pay the village purse for clearing the goblin camp east along the road, near the Barrow Mouth."); return "There's a goblin [camp] east along the road, near the [barrow]. Clear it and there's a [reward] from the village purse."; },
      goblins: () => TALK.mara.topics.swords(),
      camp: "Past the woods, where the road bends toward the old mound. Mind the [wolves] after dark.",
      wolves: "They come down from the hills at night. Travel the road by day.",
      barrow: "The old king's tomb. Folk say the dead don't rest there. I say goblins found a dry place to sleep.",
      reward: () => {
        if (S.flags.camp_cleared && !S.flags.camp_paid) { const g = S.flags.raise ? 75 : 50; S.gold += g; S.flags.camp_paid = true; done("camp"); let t = `She counts out ${g} gold. \"The village thanks you.\"`; if (S.flags.hens_found) { S.gold += 10; t += " \"And Hobb will want to thank you for finding his hens. Ten more, from me.\""; } return t; }
        return S.flags.raise ? "Seventy-five gold, as agreed. When the camp is cleared." : "Fifty gold from the village purse.";
      },
    },
    checks: { reward: { skill: "persuasion", dc: 13, label: "Persuasion: ask for more", ok: () => { S.flags.raise = true; return "She weighs you up, then nods. \"Seventy-five, then. But I want that camp gone.\""; }, fail: "\"Fifty. The purse isn't deep, friend.\"", once: true } },
  },
  hobb: {
    name: "Hobb", look: "farmer", role: "Farmer",
    greet: "An old farmer leans on his fence. \"Mind the turnips.\"",
    topics: {
      name: "Hobb. Turnips, mostly.",
      job: "Farming. Or I was, before the [goblins] took my [hens].",
      goblins: "Little green devils. Came up the road at night, bold as you like.",
      hens: "Six good layers. Gone. Captain [Mara] says she'll see to it.",
      mara: "Good woman. Too few of her.",
      lights: "Saw them at the Barrow Mouth, I did. Green ones. Not goblin fires. Something [older].",
      older: "The barrow-king's down there, and his guard with him. Stay out of the [barrow].",
      barrow: "Saw [lights] there, nights ago. Green ones.",
      wolves: "Wolves on the east road at night. Travel by day.",
    },
  },
  aldo: {
    name: "Brother Aldo", look: "priest", role: "Priest of the Morning Lord",
    greet: "A priest in white sweeps the temple steps. \"Peace, travellers.\"",
    topics: {
      name: "Brother Aldo.",
      job: "I tend the Morning Lord's house. I can [heal] the hurt, for an offering.",
      heal: "Ten gold, and the Morning Lord mends what the road has broken.",
      undead: "If the dead walk, strike with something heavy: [bones] break. Radiance burns them too.",
      bones: "A mace serves better than a blade against a skeleton. They take double harm from bludgeoning.",
      barrow: "The barrow-king was laid to rest with his [guard]. If the dead walk, they are [undead], and I'd not go without your cleric.",
      guard: "Skeletons, if the old songs are right.",
      king: "A minor king, long forgotten. His tomb had a hidden way, a [loose stone] by the first chamber.",
      "loose stone": "So the songs say. Look carefully where the first chamber meets the north... or was it the south? I'm a priest, not a bard.",
    },
    checks: { barrow: { skill: "religion", dc: 12, label: "Religion: what do you know of the barrow-king?", ok: "You recall the old rites: kings were buried with a secret way for their priests. Aldo nods. \"Yes, the [king]'s tomb had one. A [loose stone].\"", fail: "Nothing comes to mind beyond the old songs." } },
    actions: () => [
      { label: "Heal the party (10 gp)", run: () => { if (S.gold < 10) return say("\"Come back when you can make the offering.\""); S.gold -= 10; for (const p of party) if (!p.dead) { p.hp = p.maxHp; p.deathSaves = { ok: 0, fail: 0 }; } log("Brother Aldo prays. The party is healed.", "good"); refresh(); } },
      ...party.filter((p) => p.dead).map((p) => ({ label: `Raise ${p.name} (50 gp, house rule)`, run: () => { if (S.gold < 50) return say("\"The rite needs an offering of fifty.\""); S.gold -= 50; p.dead = false; p.gone = false; p.hp = 1; p.deathSaves = { ok: 0, fail: 0 }; log(`${p.name} breathes again.`, "good"); place(p, S.area, party[S.lead].x, party[S.lead].z); p.fig.rotation.z = 0; refresh(); } })),
    ],
  },
  bard: {
    name: "Sela the Bard", look: "bard", role: "Traveling bard",
    greet: "A bard tunes her lute. \"A song for a copper, a [rumor] for a silver.\"",
    topics: { name: "Sela. You'll have heard my songs, or you will.", job: "Songs, stories, [rumors].", rumor: "They say the barrow-king wore a [ring] that turned blades. Buried with him, if goblins haven't found it.", rumors: "They say the barrow-king wore a [ring] that turned blades.", ring: "A ring of protection, the song says. Somewhere in the crypt below the first chamber." },
  },
  pell: {
    name: "Pell", look: "pell", role: "Agna's son, a prisoner",
    greet: () => foes.some((f) => f.group === "boss" && !f.dead) ? "A young man tied to a post hisses: \"Not while the boss is watching! Get him first!\"" : "\"You came! Untie me, please. Is my mother all right?\"",
    topics: { name: "Pell. Agna's son.", job: "I was trying to get Hobb's hens back. Stupid.", mother: "Tell her I'm sorry. No, I'll tell her myself." },
    actions: () => foes.some((f) => f.group === "boss" && !f.dead) ? [] : [{ label: "Untie Pell and send him home", run: () => { S.flags.pell_home = true; done("pell"); closeDlg(); if (!S.flags.offered) { S.flags.offered = true; setTimeout(() => openHandoff(true), 2500); } const n = npcs.find((x) => x.key === "pell"); place(n, "tavern", 9, 5); log("Pell runs for home. Agna will want to see you.", "good"); } }],
  },
  patron: { name: "A patron", look: "patron", role: "Drinking", greet: "\"Mind your own ale.\"", topics: { name: "Who's asking?", job: "Drinking. Watching the goblins win.", goblins: "Somebody ought to do something. Not me, mind." } },
};

function addNpc(key, area, x, z, color) {
  const d = TALK[key];
  const fig = makeFigure(d.look, color); fig.userData.seed = Math.random() * 10;
  const n = { key, name: d.name, role: d.role, fig, kind: "npc", home: { area, x, z } };
  fig.userData.ent = n; scene.add(fig); place(n, area, x, z); npcs.push(n); return n;
}
addNpc("agna", "tavern", 9, 1); addNpc("mara", "overworld", 62, 84); addNpc("hobb", "overworld", 43, 91);
addNpc("aldo", "overworld", 69, 76); addNpc("bard", "tavern", 3, 2); addNpc("patron", "tavern", 5, 6, 0x5b6ee1); addNpc("pell", "barrow", 39, 8);
const schedule = (n) => {
  const h = S.min / 60;
  if (n.key === "mara") return h >= 20 || h < 6 ? { area: "tavern", x: 7, z: 4 } : { area: "overworld", x: 62, z: 84 };
  if (n.key === "hobb") return h >= 19 || h < 6 ? { area: "tavern", x: 10, z: 6 } : { area: "overworld", x: 43, z: 91 };
  return null;
};

// ── Foes ────────────────────────────────────────────────────────────────────
function addFoe(key, area, x, z, group, extra = {}) {
  const m = R.makeMonster(key, extra);
  m.fig = makeFigure(key === "goblin_archer" ? "goblin_archer" : m.look); m.fig.userData.seed = Math.random() * 10; m.fig.userData.ent = m;
  m.group = group; m.home = { x, z }; scene.add(m.fig); place(m, area, x, z); m.fig.rotation.y = Math.PI; foes.push(m); return m;
}
[[94, 84], [96, 86], [93, 87]].forEach(([x, z]) => addFoe("wolf", "overworld", x, z, "wolves", { nocturnal: true }));
[[114, 66], [119, 66], [116, 71]].forEach(([x, z]) => addFoe("goblin", "overworld", x, z, "camp"));
addFoe("goblin_archer", "overworld", 120, 70, "camp");
[[16, 2], [20, 3], [21, 5]].forEach(([x, z]) => addFoe("skeleton", "barrow", x, z, "hall"));
[[12, 11], [15, 12], [17, 10]].forEach(([x, z]) => addFoe("giant_rat", "barrow", x, z, "cellar"));
addFoe("zombie", "barrow", 4, 14, "crypt");
addFoe("goblin_boss", "barrow", 36, 6, "boss"); addFoe("goblin", "barrow", 33, 4, "boss"); addFoe("goblin", "barrow", 34, 8, "boss");

// ── Log, prompts, quests ────────────────────────────────────────────────────
function log(t, cls = "") { const p = document.createElement("p"); p.className = cls; p.textContent = t; const l = $("log"); l.appendChild(p); while (l.children.length > 160) l.firstChild.remove(); l.scrollTop = l.scrollHeight; }
function say(t) { $("dlgText").insertAdjacentHTML("beforeend", `<p>${esc(t)}</p>`); }
function quest(id, title, text) { if (S.quests[id]) return; S.quests[id] = { title, text, done: false }; log(`New quest: ${title}.`, "good"); }
function done(id) { if (S.quests[id] && !S.quests[id].done) { S.quests[id].done = true; log(`Quest complete: ${S.quests[id].title}.`, "good"); } }

// ── Movement and paths ──────────────────────────────────────────────────────
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function canStep(area, x, z, nx, nz, occ) {
  const a = A[area];
  if (a.blocked(nx, nz) || (occ && occ.has(`${nx},${nz}`))) return false;
  if (nx !== x && nz !== z && (a.blocked(nx, z) || a.blocked(x, nz))) return false; // no cutting corners
  if (!a.indoor && Math.abs(a.hAt(nx, nz) - a.hAt(x, z)) > 1.3) return false;
  return true;
}
function findPath(area, sx, sz, tx, tz, occ, max = 4000) {
  if (sx === tx && sz === tz) return [];
  const key = (x, z) => z * 4096 + x;
  const open = [[sx, sz, 0, Math.max(Math.abs(tx - sx), Math.abs(tz - sz))]], came = new Map([[key(sx, sz), null]]), g = new Map([[key(sx, sz), 0]]);
  let n = 0;
  while (open.length && n++ < max) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][3] < open[bi][3]) bi = i;
    const [x, z] = open.splice(bi, 1)[0];
    if (x === tx && z === tz) { const path = []; let k = key(x, z); while (k !== key(sx, sz)) { path.unshift({ x: k % 4096, z: Math.floor(k / 4096) }); k = came.get(k); } return path; }
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      const goal = nx === tx && nz === tz;
      if (!canStep(area, x, z, nx, nz, goal ? null : occ) && !(goal && !A[area].blocked(nx, nz))) continue;
      const ng = g.get(key(x, z)) + 1, k = key(nx, nz);
      if (g.has(k) && g.get(k) <= ng) continue;
      g.set(k, ng); came.set(k, key(x, z)); open.push([nx, nz, ng, ng + Math.max(Math.abs(tx - nx), Math.abs(tz - nz))]);
    }
  }
  return null;
}
/** Tween one step. Resolves when the figure arrives. */
function step(e, x, z, dur = 0.16) {
  return new Promise((res) => {
    const from = e.fig.position.clone(), to = A[e.area].world(x, z);
    e.fig.rotation.y = Math.atan2(x - e.x, z - e.z);
    e.x = x; e.z = z; e.anim = { from, to, t: 0, dur, res };
  });
}
function tickAnim(e, dt) {
  if (!e.anim) return;
  const a = e.anim; a.t += dt / a.dur;
  const k = Math.min(1, a.t);
  e.fig.position.lerpVectors(a.from, a.to, k);
  if (k >= 1) { e.anim = null; a.res(); }
}

// Exploration walking: the leader steps, the others follow in a line (Ultima style).
let trail = [], walkQueue = [], walking = false;
const leader = () => party[S.lead];
const nameOf = (id) => party.find((p) => p.id === id)?.name ?? id;
const alive = () => party.filter((p) => !p.dead);
async function walkTo(path, onArrive) {
  walkQueue = path.slice(); if (walking) { walkArrive = onArrive; return; }
  walkArrive = onArrive;
  walking = true;
  while (walkQueue.length && S.mode === "explore") {
    const n = walkQueue.shift(), L = leader();
    if (!canStep(S.area, L.x, L.z, n.x, n.z)) { walkQueue = []; break; }
    await leaderStep(n.x, n.z);
  }
  walking = false;
  const f = walkArrive; walkArrive = null; if (f && S.mode === "explore") f();
}
let walkArrive = null;
async function leaderStep(x, z) {
  const L = leader();
  trail.unshift({ x: L.x, z: L.z }); trail.length = 6;
  const followers = alive().filter((p) => p !== L);
  const moves = [step(L, x, z, S.sneaking ? 0.3 : 0.17)];
  followers.forEach((p, i) => { const t = trail[i]; if (t && (t.x !== p.x || t.z !== p.z) && !(t.x === x && t.z === z)) moves.push(step(p, t.x, t.z, S.sneaking ? 0.3 : 0.17)); });
  await Promise.all(moves);
  S.min += S.sneaking ? 0.4 : 0.2;
  afterStep();
}
function regroup() {
  const L = leader(); trail = [];
  const spots = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, 2], [1, 2]];
  let i = 0;
  for (const p of alive()) { if (p === L) continue; let placed = false;
    for (; i < spots.length && !placed; i++) { const x = L.x + spots[i][0], z = L.z + spots[i][1]; if (!A[S.area].blocked(x, z)) { place(p, S.area, x, z); placed = true; } }
    if (!placed) place(p, S.area, L.x, L.z);
  }
}
function changeArea(to) {
  for (const p of party) { if (p.dead) { p.area = to.area; p.fig.visible = false; continue; } }
  place(leader(), to.area, to.x, to.z); S.area = to.area; regroup();
  for (const p of party) if (!p.dead) p.area = to.area;
  log(`You enter ${to.area === "overworld" ? "the open air" : to.area === "tavern" ? "the Gilded Flagon" : "the Barrow"}.`, "sys");
  if (to.area === "barrow" && !S.flags.barrow_seen) { S.flags.barrow_seen = true; log(`Cold air and old bones. ${nameOf("wren")} lifts a torch; your elves and dwarves see the rest in shades of grey (darkvision).`, "say"); }
  camYaw = to.area === "overworld" ? camYaw : 0.6;
  refresh();
}

// ── Exploration: checks, traps, secrets, detection ──────────────────────────
const best = (skill, list = alive().filter((p) => p.hp > 0)) => list.reduce((a, b) => (R.skillBonus(b, skill) > R.skillBonus(a, skill) ? b : a));
function afterStep() {
  const L = leader();
  // Traps under any of us.
  for (const it of W.interact) if (it.kind === "trap" && it.area === S.area && !it.disarmed) {
    const victim = alive().find((p) => p.x === it.x && p.z === it.z);
    if (victim && !it.found) triggerTrap(it, victim);
  }
  // Passive Perception against hidden things nearby.
  for (const it of W.interact) if (it.area === S.area && it.hidden && !it.found && cheb(L, it) <= 2) {
    const b = best("perception"), pp = R.passive(b, "perception");
    if (pp >= it.dc) reveal(it, `${b.name} notices ${it.name.toLowerCase()} (passive Perception ${pp} vs DC ${it.dc}).`);
  }
  checkDetection();
  if (S.area === "overworld" && night() && !S.flags.nightWolves && Math.hypot(L.x - 60, L.z - 82) > 22 && Math.random() < 0.004) {
    S.flags.nightWolves = true; log("Howls close by. Something has your scent.", "bad");
    [[2, -2], [3, 1], [-2, 3]].forEach(([dx, dz]) => { const x = L.x + dx, z = L.z + dz; if (!A.overworld.blocked(x, z)) addFoe("wolf", "overworld", x, z, "night", { nocturnal: true }); });
  }
  updatePrompt(); refresh();
}
function reveal(it, text) {
  it.found = true; log(text, "good");
  if (it.kind === "trap") { const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.8), new THREE.MeshLambertMaterial({ color: 0xac3232 })); m.position.copy(A[it.area].world(it.x, it.z)).add(new THREE.Vector3(0, 0.03, 0)); scene.add(m); it.mesh = m; A[it.area].setBlock(it.x, it.z, 5); }
}
function triggerTrap(it, p) {
  it.found = true; reveal(it, "Click. A pressure plate!");
  const s = saveRoll(p, it.save.a, it.save.dc);
  log(s.text, "roll");
  if (!s.success) { const d = R.roll(it.save.dmg); log(`Darts hiss from the walls: ${d.text} ${it.save.type}.`, "hit"); hurt(p, d.total, it.save.type, null, false); }
  else log(`${p.name} twists aside.`, "good");
}
function search() {
  teach("search");
  if (S.mode !== "explore") return;
  const L = leader();
  const near = W.interact.filter((it) => it.area === S.area && it.hidden && !it.found && cheb(L, it) <= 4);
  const who = best("perception"), who2 = best("investigation");
  const a = check(who, "perception", null), b = check(who2, "investigation", null);
  log(a.text, "roll"); log(b.text, "roll"); S.min += 1;
  let any = false;
  for (const it of near) if (Math.max(a.total, b.total) >= it.dc) { reveal(it, `Found: ${it.name.toLowerCase()} (DC ${it.dc}).`); any = true; }
  if (!any) log("You search carefully and find nothing new.", "sys");
  updatePrompt();
}
/** Walking distance in squares (walls count), or Infinity past `max`. */
function walkDist(a, b, max = 14) {
  if (cheb(a, b) > max) return Infinity;
  const p = findPath(S.area, a.x, a.z, b.x, b.z, null, 1500);
  return p && p.length <= max ? p.length : Infinity;
}
function groupFoes(g) { return foes.filter((f) => f.group === g && !f.dead); }
function activeFoe(f) { return !f.dead && f.area === S.area && (!f.nocturnal || night()); }
function checkDetection() {
  if (S.mode !== "explore") return;
  const L = leader();
  const range = A[S.area].indoor ? 6 : 8;
  const groups = new Set(foes.filter((f) => activeFoe(f) && cheb(f, L) <= range && walkDist(L, f, range + 2) <= range + 2).map((f) => f.group));
  for (const g of groups) {
    const list = groupFoes(g).filter(activeFoe);
    if (S.sneaking) {
      if (S.flags[`hid_${g}`] === S.day * 10000 + Math.floor(S.min / 10)) continue;
      // Group check: half the party must beat the foes' best passive Perception.
      const pp = Math.max(...list.map((f) => 10 + R.mod(f.ab.wis) + (f.key === "wolf" ? 3 : 0)));
      const rolls = alive().map((p) => check(p, "stealth", pp));
      rolls.forEach((r) => log(r.text, "roll"));
      if (rolls.filter((r) => r.success).length * 2 >= rolls.length) { log(`Unseen (group Stealth vs passive Perception ${pp}). Click a foe to strike first.`, "good"); S.flags[`hid_${g}`] = S.day * 10000 + Math.floor(S.min / 10); S.flags.unseen = g; continue; }
      log("A foe spots you!", "bad");
    }
    startCombat(list, false);
    return;
  }
}

// ── Interaction ─────────────────────────────────────────────────────────────
function nearbyThing() {
  const L = leader();
  const n = npcs.filter((n) => n.area === S.area && cheb(n, L) <= 2).sort((a, b) => cheb(a, L) - cheb(b, L))[0];
  if (n) return { npc: n, label: `Talk to ${n.name}` };
  const it = W.interact.filter((i) => i.area === S.area && (!i.hidden || i.found) && !i.used && cheb(i, L) <= 1).sort((a, b) => cheb(a, L) - cheb(b, L))[0];
  if (it) {
    const verb = { door: "Enter", sign: "Look at", lockdoor: it.open ? "" : "Open", chest: "Open", secret: "Open", trap: "Disarm" }[it.kind];
    if (verb) return { it, label: `${verb} ${it.name.toLowerCase()}` };
  }
  return null;
}
function updatePrompt() {
  const t = S.mode === "explore" ? nearbyThing() : null;
  const p = $("prompt");
  p.style.display = t ? "block" : "none";
  if (t) p.textContent = `E: ${t.label}`;
}
function interact() {
  if (S.mode !== "explore") return;
  const t = nearbyThing(); if (!t) return;
  if (t.npc) return talk(t.npc);
  const it = t.it;
  if (it.kind === "door") { changeArea(it.to); return; }
  if (it.kind === "sign") { log(`${it.name}: ${it.text}`, "say"); if (it.flag) { S.flags[it.flag] = true; } return; }
  if (it.kind === "trap") {
    const r = check(best("thieves_tools"), "thieves_tools", 12); log(r.text, "roll");
    if (r.success) { it.disarmed = true; it.used = true; A[it.area].setBlock(it.x, it.z, 0); if (it.mesh) it.mesh.material.color.set(0x55535f); log("The plate is jammed with a wedge. Safe.", "good"); }
    else log("Not quite. It's still live; better walk around it.", "bad");
    S.min += 1; updatePrompt(); return;
  }
  if (it.kind === "secret") { it.used = true; A[it.area].setBlock(it.x, it.z, 0); it.mesh.position.y = -1.05; log("The stone grinds aside. A narrow passage leads down.", "good"); updatePrompt(); return; }
  if (it.kind === "lockdoor" || it.kind === "chest") return lockDialog(it);
}
function lockDialog(it) {
  const tam = alive().find((p) => p.skills.includes("thieves_tools") && p.hp > 0), brute = best("athletics");
  const opts = [];
  if (tam) opts.push({ label: `${tam.name}: pick the lock (Thieves' Tools, DC ${it.dc})`, run: () => tryLock(it, tam, "thieves_tools", it.dc) });
  if (it.forceDc) opts.push({ label: `${brute.name}: force it (Athletics, DC ${it.forceDc})`, run: () => tryLock(it, brute, "athletics", it.forceDc) });
  if (it.kind === "chest" && !it.forceDc) opts.push({ label: `${brute.name}: smash it open (Strength, DC ${it.dc + 3})`, run: () => tryLock(it, brute, "str", it.dc + 3) });
  openDlg(it.name, "It's locked.", [], opts.map((o) => ({ ...o, close: true })));
}
function tryLock(it, who, skill, dc) {
  teach("lock");
  const r = check(who, skill, dc); log(r.text, "roll"); S.min += 1;
  if (!r.success) { log("It holds. You can try again.", "bad"); return; }
  it.used = true;
  if (it.kind === "lockdoor") { it.open = true; A[it.area].setBlock(it.x, it.z, 0); it.mesh.rotation.y = 1.3; it.mesh.position.x += 0.35; log("The door swings open.", "good"); }
  else { it.lid.rotation.x = -1.1; it.lid.position.z -= 0.2; S.gold += it.loot.gold; const items = it.loot.items.map((i) => { S.pack[i.id] = (S.pack[i.id] ?? 0) + i.qty; return `${i.qty} × ${i.name}`; }); log(`Inside: ${it.loot.gold} gold, ${items.join(", ")}.`, "good");
    if (it.loot.items.some((i) => i.id === "ring") && !S.ringOn) { const h = S.hero && party.find((p) => p.id === S.hero && !p.dead); S.ringOn = h ? h.id : "wren"; log(`${nameOf(S.ringOn)} slips on the Ring of Protection: +1 to AC and saving throws.`, "good"); } }
  updatePrompt(); refresh();
}

// ── Dialogue (keywords, as in Ultima) ───────────────────────────────────────
let talking = null;
function openDlg(name, html, chips, actions) {
  $("dlgName").textContent = name; $("dlgText").innerHTML = html; renderChips(chips, actions); $("dlg").classList.add("open");
  $("dlgForm").style.display = talking ? "flex" : "none";
  S.mode === "explore" && (S.mode = "dialog");
  setTimeout(() => (talking ? $("dlgInput") : $("dlgChips").querySelector("button"))?.focus(), 30);
}
function closeDlg() { $("dlg").classList.remove("open"); talking = null; if (S.mode === "dialog") S.mode = "explore"; updatePrompt(); refresh(); }
function linkify(t) { return esc(t).replace(/\[([^\]]+)\]/g, (_, w) => `<a data-k="${esc(w.toLowerCase())}">${esc(w)}</a>`); }
function renderChips(chips, actions = []) {
  const box = $("dlgChips"); box.innerHTML = "";
  for (const c of chips) { const b = document.createElement("button"); b.className = "btn"; b.textContent = c.label; b.onclick = c.run; box.appendChild(b); }
  for (const a of actions) { const b = document.createElement("button"); b.className = "btn on"; b.textContent = a.label; b.onclick = () => { if (a.close) closeDlg(); a.run(); }; box.appendChild(b); }
  const bye = document.createElement("button"); bye.className = "btn"; bye.textContent = "Bye"; bye.onclick = closeDlg; box.appendChild(bye);
}
function talk(n) {
  teach("talk");
  talking = n; const d = TALK[n.key];
  n.fig.rotation.y = Math.atan2(leader().x - n.x, leader().z - n.z);
  const greet = typeof d.greet === "function" ? d.greet() : d.greet;
  openDlg(d.name, `<p><i>${esc(d.role)}</i></p><p>${linkify(greet)}</p>`, talkChips(d), d.actions?.() ?? []);
}
function talkChips(d) {
  const chips = [{ label: "Name", run: () => ask("name") }, { label: "Job", run: () => ask("job") }];
  for (const [topic, c] of Object.entries(d.checks ?? {})) {
    if (!S.flags[`asked_${d.name}_${topic}`] || S.flags[`check_${d.name}_${topic}`] !== undefined) continue;
    if (c.once && S.flags[`check_${d.name}_${topic}`] !== undefined) continue;
    const who = best(c.skill);
    chips.push({ label: `${c.label} (${who.name}, ${R.SKILL_NAME(c.skill)} ${R.sign(R.skillBonus(who, c.skill))}, DC ${c.dc})`, run: () => {
      const r = check(who, c.skill, c.dc); log(r.text, "roll"); S.flags[`check_${d.name}_${topic}`] = r.success;
      const out = r.success ? c.ok : c.fail; const t = typeof out === "function" ? out() : out;
      $("dlgText").insertAdjacentHTML("beforeend", `<p><b>${esc(R.SKILL_NAME(c.skill))} ${r.success ? "succeeds" : "fails"} (${r.total} vs ${c.dc}).</b> ${linkify(t)}</p>`);
      renderChips(talkChips(d), d.actions?.() ?? []); bindLinks(); refresh();
    } });
  }
  return chips;
}
function ask(word) {
  const n = talking; if (!n) return; const d = TALK[n.key]; const w = word.trim().toLowerCase();
  if (!w) return;
  if (w === "bye") return closeDlg();
  const t0 = d.topics[w];
  const t = typeof t0 === "function" ? t0() : t0;
  $("dlgText").insertAdjacentHTML("beforeend", `<p class="px" style="color:var(--dim)">&gt; ${esc(w.toUpperCase())}</p><p>${t ? linkify(t) : esc("\"I cannot help thee with that.\"")}</p>`);
  if (t) S.flags[`asked_${d.name}_${w}`] = true;
  renderChips(talkChips(d), d.actions?.() ?? []); bindLinks();
  $("dlgText").scrollTop = 1e6; $("dlg").querySelector(".card").scrollTop = 1e6;
}
function bindLinks() { $("dlgText").querySelectorAll("a[data-k]").forEach((a) => (a.onclick = () => ask(a.dataset.k))); }
$("dlgForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("dlgInput").value); $("dlgInput").value = ""; });
new MutationObserver(bindLinks).observe($("dlgText"), { childList: true });

// ── Rest ────────────────────────────────────────────────────────────────────
function restMenu() {
  if (S.mode !== "explore") return;
  teach("rest");
  const near = foes.some((f) => activeFoe(f) && cheb(f, leader()) < 14);
  openDlg("Rest", "<p>A short rest takes an hour: spend Hit Dice to heal, and Fighter, Wizard and Cleric features recover. A long rest takes eight hours and restores everything; it needs a safe place.</p>", [], [
    { label: "Short rest (1 hour)", close: true, run: () => near ? log("Not with enemies this close.", "bad") : shortRest() },
    { label: "Long rest here (8 hours)", close: true, run: () => near || S.area === "barrow" ? log("This is no place to sleep.", "bad") : longRest(S.area === "tavern" ? "the common room floor" : "a cold camp") },
  ]);
}
function shortRest() {
  S.min += 60; log("You rest for an hour.", "sys");
  for (const p of alive()) {
    while (p.hp < p.maxHp * 0.7 && p.hitDice > 0) { const r = R.roll(`1d${p.hd}`); const g = Math.max(1, r.total + R.mod(p.ab.con)); p.hp = Math.min(p.maxHp, p.hp + g); p.hitDice--; log(`${p.name} spends a Hit Die: ${r.text} ${R.sign(R.mod(p.ab.con))} = ${g} HP.`, "roll"); }
    if (p.features?.secondWind) p.uses.secondWind = 1; if (p.features?.actionSurge) p.uses.actionSurge = 1;
    if (p.cls === "Cleric") p.uses.channel = 1;
    if (p.cls === "Wizard" && !p.uses.recovered) { p.uses.recovered = true; if (p.slots[1] < p.slotsMax[1]) { p.slots[1]++; log(`${p.name} uses Arcane Recovery to regain a 1st-level slot.`, "good"); } }
  }
  refresh();
}
function longRest(where) {
  const outdoors = S.area === "overworld";
  S.min += 8 * 60; log(`You sleep on ${where}.`, "sys");
  if (outdoors && Math.hypot(leader().x - 60, leader().z - 82) > 20 && R.rnd(6) === 1) {
    log("You wake to growling in the dark!", "bad");
    [[2, 0], [0, 2], [-2, 1]].forEach(([dx, dz]) => { const x = leader().x + dx, z = leader().z + dz; if (!A.overworld.blocked(x, z)) addFoe("wolf", "overworld", x, z, "ambush"); });
    checkDetection(); return;
  }
  for (const p of alive()) {
    p.hp = p.maxHp; p.hitDice = Math.min(p.level, p.hitDice + Math.max(1, Math.floor(p.level / 2)));
    p.slots = { ...p.slotsMax }; p.uses = { ...(p.features ?? {}) }; if (p.cls === "Cleric") p.uses.channel = 1; p.deathSaves = { ok: 0, fail: 0 }; p.conditions = {};
  }
  S.flags.nightWolves = false;
  log("Everyone wakes rested: hit points, spell slots and features restored.", "good"); refresh();
}

// ── Combat ──────────────────────────────────────────────────────────────────
let CB = null, ui = { mode: "move", spell: null, weapon: 0 };
const isPC = (c) => c.kind === "pc";
const conscious = (c) => !c.dead && c.hp > 0;
const acOf = (c) => c.ac + (c.conditions.shield ? 5 : 0) + (S.ringOn === c.id ? 1 : 0);
const speedOf = (c) => c.speed;
const occupied = (except) => new Set([...party, ...foes].filter((c) => c !== except && !c.dead && (isPC(c) ? true : true) && c.area === S.area && (c.hp > 0 || isPC(c))).map((c) => `${c.x},${c.z}`));

function startCombat(list, surpriseFoes) {
  if (S.mode === "combat") return;
  closeDlg(); walkQueue = []; S.mode = "combat"; S.sneaking = false; $("bSneak")?.classList.remove("on");
  const L = leader();
  const near = foes.filter((f) => activeFoe(f) && (list.includes(f) || walkDist(L, f, 10) <= 10));
  const pcs = alive();
  // Snap the party around the leader so nobody stands in a wall.
  for (const p of pcs) if (A[S.area].blocked(p.x, p.z)) place(p, S.area, L.x, L.z);
  const order = [...pcs, ...near].map((c) => {
    const r = R.d20(0, c.lucky); const b = R.mod(c.ab.dex); c.init = r.nat + b + Math.random() * 0.01;
    log(`${c.name} initiative: ${r.text} ${R.sign(b)} = ${r.nat + b}`, "roll");
    c.cb = { surprised: !isPC(c) && surpriseFoes, reaction: !(!isPC(c) && surpriseFoes) };
    return c;
  }).sort((a, b) => b.init - a.init);
  CB = { order, i: -1, round: 1, foes: near };
  log(surpriseFoes ? "You strike from hiding! The foes are surprised." : "Roll for initiative!", surpriseFoes ? "good" : "bad");
  for (const f of near) f.fig.userData.ring.visible = false;
  teach("initiative");
  renderTurnbar(); nextTurn();
}
function renderTurnbar() {
  const tb = $("turnbar"); tb.style.display = CB ? "flex" : "none"; if (!CB) return;
  tb.innerHTML = CB.order.filter((c) => !c.dead && (isPC(c) || c.hp > 0)).map((c) => `<span class="${CB.order[CB.i] === c ? "now" : ""}" title="${esc(c.name)}" style="background:${isPC(c) ? "#" + c.color.toString(16).padStart(6, "0") : "#d9534a"}">${esc(c.name.split(" ").map((w) => w[0]).join("").slice(0, 3))}</span>`).join("");
}
async function nextTurn() {
  if (!CB) return;
  if (checkEnd()) return;
  CB.i++;
  if (CB.i >= CB.order.length) { CB.i = 0; CB.round++; S.min += 0.1; for (const c of CB.order) if (c.conditions.bless && --c.conditions.bless <= 0) delete c.conditions.bless; for (const c of CB.order) if (c.conditions.turned && --c.conditions.turned <= 0) delete c.conditions.turned; }
  const c = CB.order[CB.i];
  renderTurnbar(); $("bar").innerHTML = "";
  if (c.dead || (!isPC(c) && c.hp <= 0)) return nextTurn();
  const surprised = c.cb?.surprised && CB.round === 1;
  c.cb = { move: c.conditions.prone ? Math.floor(speedOf(c) / 2) : speedOf(c), act: 1, bonus: 1, reaction: !surprised, disengaged: false, sneak: false, bonusSpell: false, levelSpell: false };
  if (c.conditions.prone) { delete c.conditions.prone; log(`${c.name} stands up (half movement).`, "sys"); }
  delete c.conditions.shield; delete c.conditions.dodge;
  if (surprised) { log(`${c.name} is surprised and loses the turn.`, "sys"); c.cb.surprised = false; await sleep(400); return nextTurn(); }
  focusCam(c);
  if (isPC(c)) {
    if (c.hp <= 0) { await deathSave(c); refresh(); await sleep(500); return nextTurn(); }
    if (c.conditions.asleep) { log(`${c.name} is magically asleep. An ally can use an action to wake them.`, "sys"); await sleep(400); return nextTurn(); }
    S.lead = party.indexOf(c); ui = { mode: "move", spell: null, weapon: 0 }; showReach(c); refresh(); renderActions(); return;
  }
  if (c.conditions.asleep) { log(`${c.name} is asleep.`, "sys"); await sleep(350); return nextTurn(); }
  await aiTurn(c); refresh();
  await sleep(250); nextTurn();
}
function checkEnd() {
  if (!CB) return true;
  const foesUp = CB.order.filter((c) => !isPC(c) && c.hp > 0 && !c.dead && !c.conditions.fled);
  const pcsUp = party.filter((p) => !p.dead && p.hp > 0);
  if (!foesUp.length) { endCombat(true); return true; }
  if (!pcsUp.length) { endCombat(false); return true; }
  return false;
}
function endCombat(won) {
  const order = CB.order; CB = null; clearOverlay(); $("turnbar").style.display = "none"; renderActions();
  for (const c of order) { delete c.conditions.bless; delete c.conditions.dodge; delete c.conditions.shield; delete c.conditions.asleep; delete c.conditions.prone; delete c.conditions.marked; delete c.conditions.turned; }
  party.forEach((p) => (p.spirit = null)); spiritMesh.visible = false;
  if (won) {
    const killed = order.filter((c) => !isPC(c) && c.dead && !c.counted);
    const xp = killed.reduce((a, c) => a + R.CR_XP(c), 0); killed.forEach((c) => (c.counted = true));
    const up = party.filter((p) => !p.dead);
    up.forEach((p) => (p.xp += Math.floor(xp / up.length)));
    const coins = killed.reduce((a, c) => a + (c.look.startsWith("goblin") || c.look === "bandit" ? R.rnd(6) + (c.key === "goblin_boss" ? 20 : 0) : 0), 0);
    S.gold += coins;
    log(`Victory! ${xp} XP split ${up.length} ways (${Math.floor(xp / up.length)} each)${coins ? `, and ${coins} gold from the fallen` : ""}.`, "good");
    teach("xp");
    // Anyone at 0 HP but stable wakes with 1 HP after a while.
    for (const p of party) if (!p.dead && p.hp <= 0) { p.hp = 1; p.deathSaves = { ok: 0, fail: 0 }; log(`${p.name} comes round with 1 hit point.`, "good"); p.fig.rotation.z = 0; }
    if (!groupFoes("camp").length && !S.flags.camp_cleared) { S.flags.camp_cleared = true; log("The goblin camp is cleared. Captain Mara will want to hear.", "good"); }
    if (!groupFoes("boss").length && !S.flags.boss_dead) { S.flags.boss_dead = true; log("The goblin boss is dead. Pell is tied to a post at the back of the hall.", "good"); }
    S.mode = "explore";
  } else {
    log("Darkness takes you…", "bad");
    setTimeout(() => {
      for (const p of party) { p.dead = false; p.gone = false; p.stable = false; p.hp = Math.max(1, Math.floor(p.maxHp / 2)); p.deathSaves = { ok: 0, fail: 0 }; p.fig.rotation.z = 0; }
      S.lead = 0;
      S.gold = Math.floor(S.gold / 2); S.min += 8 * 60;
      for (const f of foes) if (!f.dead) { f.hp = f.maxHp; place(f, f.area, f.home?.x ?? f.x, f.home?.z ?? f.z); }
      S.area = "overworld"; place(leader(), "overworld", 69, 77); regroup(); S.mode = "explore";
      log("You wake on the temple steps. Brother Aldo found you on the road. Half your gold is gone.", "say"); refresh();
    }, 1200);
  }
  refresh(); updatePrompt();
}

// Reach overlay.
const overlay = []; const ovGeo = new THREE.PlaneGeometry(0.92, 0.92);
const ovMats = { move: new THREE.MeshBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.38, depthWrite: false }), target: new THREE.MeshBasicMaterial({ color: 0xd9534a, transparent: true, opacity: 0.4, depthWrite: false }), area: new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.4, depthWrite: false }) };
function clearOverlay() { for (const m of overlay) m.visible = false; }
function ovAt(i, x, z, kind) {
  let m = overlay[i]; if (!m) { m = new THREE.Mesh(ovGeo, ovMats.move); m.rotation.x = -Math.PI / 2; scene.add(m); overlay[i] = m; }
  m.material = ovMats[kind]; m.visible = true; m.position.copy(A[S.area].world(x, z)).add(new THREE.Vector3(0, 0.06, 0));
}
let reach = new Map();
function reachable(c) {
  const occ = occupied(c), res = new Map([[`${c.x},${c.z}`, 0]]), q = [[c.x, c.z, 0]];
  const allies = new Set(party.filter((p) => p !== c && !p.dead).map((p) => `${p.x},${p.z}`));
  while (q.length) {
    const [x, z, d] = q.shift();
    if (d >= c.cb.move) continue;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz, k = `${nx},${nz}`;
      const ally = isPC(c) && allies.has(k);
      if (!canStep(S.area, x, z, nx, nz, ally ? null : occ) || res.has(k)) continue;
      res.set(k, d + 1); q.push([nx, nz, d + 1]);
    }
  }
  for (const k of allies) res.delete(k); // you can pass through an ally but not stop there
  res.delete(`${c.x},${c.z}`);
  return res;
}
function showReach(c) {
  clearOverlay(); reach = reachable(c); let i = 0;
  if (ui.mode === "move") for (const k of reach.keys()) { const [x, z] = k.split(",").map(Number); ovAt(i++, x, z, "move"); }
  for (const f of CB.order) if (!isPC(f) && f.hp > 0 && !f.dead) ovAt(i++, f.x, f.z, "target");
}

// Moving in combat, with opportunity attacks.
async function combatMove(c, path) {
  for (const n of path) {
    if (c.hp <= 0 || c.dead) break;
    if (!c.cb.disengaged) {
      for (const h of CB.order) {
        if (h === c || h.dead || h.hp <= 0 || isPC(h) === isPC(c) || !h.cb?.reaction || h.conditions.asleep) continue;
        const melee = h.attacks.find((a) => a.reach); if (!melee) continue;
        if (cheb(h, c) <= 1 && cheb(h, n) > 1) { h.cb.reaction = false; log(`${h.name} makes an opportunity attack!`, "bad"); teach("opportunity"); await attack(h, c, melee, { oa: true }); if (c.hp <= 0) return; }
      }
    }
    c.cb.move--;
    await step(c, n.x, n.z, 0.16);
  }
}

// Advantage and disadvantage, with the reasons, as the rules give them.
function advFor(att, tgt, ranged) {
  const adv = [], dis = [];
  if (tgt.conditions.asleep || (isPC(tgt) && tgt.hp <= 0)) adv.push("target unconscious");
  if (tgt.conditions.prone) (cheb(att, tgt) <= 1 ? adv : dis).push("target prone");
  if (tgt.conditions.marked) adv.push("Guiding Bolt");
  if (att.conditions.hidden) adv.push("hidden");
  if (tgt.conditions.dodge) dis.push("target dodging");
  if (att.pack && CB.order.some((o) => o !== att && !isPC(o) === !isPC(att) && conscious(o) && !o.conditions.asleep && cheb(o, tgt) <= 1)) adv.push("pack tactics");
  if (ranged) {
    if (CB.order.some((o) => isPC(o) !== isPC(att) && conscious(o) && !o.conditions.asleep && cheb(o, att) <= 1)) dis.push("enemy adjacent");
    if (ranged.long) dis.push("long range");
  }
  return { adv, dis, net: adv.length && dis.length ? 0 : adv.length ? 1 : dis.length ? -1 : 0 };
}

/** One attack roll and its damage. atk may be a weapon or a spell attack {spell:true,...}. */
async function attack(att, tgt, atk, o = {}) {
  const dist = cheb(att, tgt);
  const isRanged = !!atk.range && (dist > 1 || !atk.reach) || o.spell;
  const longR = atk.range && dist > atk.range[0];
  const a = advFor(att, tgt, isRanged ? { long: longR } : null);
  teach("attack"); if (a.adv.length || a.dis.length) teach("advantage");
  const r = R.d20(a.net, att.lucky);
  let bonus = o.spell ? R.spellAtk(att) : R.attackBonus(att, atk), extra = "";
  if (att.conditions.bless) { const b = R.rnd(4); bonus += b; extra = ` +${b} bless`; }
  const total = r.nat + bonus;
  const critOn = !o.spell && att.uses?.critOn ? att.uses.critOn : att.features?.critOn && !o.spell ? att.features.critOn : 20;
  let crit = r.nat >= critOn;
  let ac = acOf(tgt);
  let hit = r.nat === 20 || (r.nat !== 1 && total >= ac);
  att.fig.rotation.y = Math.atan2(tgt.x - att.x, tgt.z - att.z);
  lunge(att);
  if (hit && !crit && isPC(tgt) && tgt.spells?.includes("shield") && tgt.cb?.reaction !== false && tgt.slots[1] > 0 && total < ac + 5 && tgt.hp > 0) {
    tgt.slots[1]--; tgt.conditions.shield = true; if (tgt.cb) tgt.cb.reaction = false; ac += 5; hit = false;
    log(`${tgt.name} casts Shield as a reaction: AC ${ac}.`, "good");
  }
  if (hit && (tgt.conditions.asleep || (isPC(tgt) && tgt.hp <= 0)) && dist <= 1) crit = true;
  const why = [...a.adv.map((x) => `adv: ${x}`), ...a.dis.map((x) => `dis: ${x}`)].join(", ");
  log(`${att.name} → ${tgt.name}, ${atk.name}: ${r.text} ${R.sign(o.spell ? R.spellAtk(att) : R.attackBonus(att, atk))}${extra} = ${total} vs AC ${ac}${why ? ` (${why})` : ""}: ${crit && hit ? "CRITICAL HIT!" : hit ? "hit" : "miss"}`, "roll");
  delete att.conditions.hidden; if (tgt.conditions.marked && !o.mark) delete tgt.conditions.marked;
  if (!hit) { await sleep(280); return false; }
  if (crit) teach("crit");
  let expr = o.spell ? atk.dmg : R.damageExpr(att, atk);
  const d = R.roll(expr, crit);
  let dmg = d.total, txt = d.text;
  if (att.uses?.sneak && !att.cb.sneak && !o.spell && (atk.finesse || atk.range) && a.net >= 0 && (a.net > 0 || CB.order.some((x) => x !== att && isPC(x) && conscious(x) && cheb(x, tgt) <= 1))) {
    const s = R.roll(att.uses.sneak, crit); dmg += s.total; txt += ` + Sneak Attack ${s.text}`; att.cb.sneak = true;
  }
  log(`Damage: ${txt} ${atk.type}.`, "hit");
  if (o.mark) tgt.conditions.marked = true;
  hurt(tgt, dmg, atk.type, att, crit);
  if (hit && atk.knockdown && conscious(tgt) && !tgt.conditions.prone) { const s = saveRoll(tgt, "str", atk.knockdown); log(s.text, "roll"); if (!s.success) { tgt.conditions.prone = true; log(`${tgt.name} is knocked prone.`, "bad"); } }
  await sleep(320);
  return true;
}
function lunge(e) { const f = e.fig, y = f.rotation.y, p = f.position.clone(); f.position.add(new THREE.Vector3(Math.sin(y) * 0.25, 0, Math.cos(y) * 0.25)); setTimeout(() => f.position.copy(p), 140); }

function hurt(t, amount, type, src, crit) {
  const m = R.applyDamageType(t, amount, type);
  let dmg = m.amount; if (m.note) log(`${t.name} ${m.note === "vulnerable" ? "is vulnerable" : m.note}: ${dmg}.`, "sys");
  if (t.temp) { const s = Math.min(t.temp, dmg); t.temp -= s; dmg -= s; }
  delete t.conditions.asleep; delete t.conditions.turned;
  if (isPC(t)) {
    if (t.hp <= 0) { t.deathSaves.fail += crit ? 2 : 1; log(`${t.name} takes damage while down: ${t.deathSaves.fail} death save failure${t.deathSaves.fail > 1 ? "s" : ""}.`, "bad"); if (t.deathSaves.fail >= 3) die(t); return; }
    const over = dmg - t.hp; t.hp -= dmg;
    if (t.hp <= 0) { t.hp = 0; if (over >= t.maxHp) { log(`Massive damage: ${t.name} is killed outright.`, "bad"); die(t); return; } t.deathSaves = { ok: 0, fail: 0 }; t.stable = false; log(`${t.name} falls unconscious!`, "bad"); teach("dying"); t.fig.rotation.z = Math.PI / 2; t.fig.position.y = A[t.area].hAt(t.x, t.z) + 0.15; }
    if (t.conditions.concentrating && t.hp > 0) { const s = saveRoll(t, "con", Math.max(10, Math.floor(dmg / 2))); log(`Concentration: ${s.text}`, "roll"); if (!s.success) endConcentration(t); }
    if (t.hp <= 0 && t.conditions.concentrating) endConcentration(t);
  } else {
    t.hp -= dmg;
    if (t.hp <= 0 && t.fortitude && type !== "radiant" && !crit) { const s = saveRoll(t, "con", 5 + dmg); log(`Undead Fortitude: ${s.text}`, "roll"); if (s.success) { t.hp = 1; log(`${t.name} refuses to fall!`, "bad"); } }
    if (t.hp <= 0) { t.hp = 0; t.dead = true; log(`${t.name} is slain.`, "good"); t.fig.rotation.z = Math.PI / 2; t.fig.position.y += 0.1; setTimeout(() => { if (t.dead) t.gone = true; }, 2500); }
  }
  refresh();
}
function die(p) { p.dead = true; p.hp = 0; log(`${p.name} has died.`, "bad"); if (p.conditions.concentrating) endConcentration(p); setTimeout(() => { if (p.dead) p.gone = true; }, 1500); if (party[S.lead] === p) { const i = party.findIndex((x) => !x.dead); if (i >= 0) S.lead = i; } }
function endConcentration(c, quiet) { delete c.conditions.concentrating; for (const p of party) if (p.blessedBy === c.id) { delete p.conditions.bless; p.blessedBy = null; } log(quiet ? `${c.name} lets the old Bless go.` : `${c.name} loses concentration. Bless ends.`, quiet ? "sys" : "bad"); }
async function deathSave(p) {
  if (p.stable) { log(`${p.name} is unconscious but stable.`, "sys"); return; }
  const r = R.d20(0, p.lucky);
  if (r.nat === 20) { p.hp = 1; p.deathSaves = { ok: 0, fail: 0 }; p.fig.rotation.z = 0; log(`${p.name}: death save ${r.text}: natural 20! Back on their feet with 1 HP.`, "good"); return; }
  if (r.nat === 1) p.deathSaves.fail += 2; else if (r.nat >= 10) p.deathSaves.ok++; else p.deathSaves.fail++;
  log(`${p.name}: death save ${r.text}: ${p.deathSaves.ok} success, ${p.deathSaves.fail} failure.`, "roll");
  if (p.deathSaves.fail >= 3) die(p); else if (p.deathSaves.ok >= 3) { p.stable = true; log(`${p.name} is stable.`, "good"); }
}
function heal(p, n, by) {
  if (p.dead) return;
  const was = p.hp; p.hp = Math.min(p.maxHp, p.hp + n);
  if (was <= 0) { p.deathSaves = { ok: 0, fail: 0 }; p.stable = false; p.fig.rotation.z = 0; p.fig.position.y = A[p.area].hAt(p.x, p.z); }
  log(`${p.name} regains ${p.hp - was} HP${by ? ` (${by})` : ""}.`, "good"); refresh();
}

// The spiritual weapon (one at a time).
const spiritMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.85 })); spiritMesh.visible = false; scene.add(spiritMesh);

// The player's options this turn.
function actionsFor(c) {
  const L = [], cb = c.cb;
  const canSpell = (lvl, bonusSpell) => (bonusSpell ? !cb.levelSpell || lvl === 0 : !cb.bonusSpell || lvl === 0) && (lvl === 0 || c.slots[lvl] > 0);
  c.attacks.forEach((w, i) => L.push({ key: `w${i}`, label: `${w.name} (${R.sign(R.attackBonus(c, w))}, ${R.damageExpr(c, w)})`, need: "act", mode: "weapon", weapon: i }));
  for (const s of c.spells ?? []) {
    const sp = R.SPELLS[s]; if (sp.kind === "reaction") continue;
    const lvl = sp.level; const bonusSp = !!sp.bonus;
    L.push({ key: s, label: `${sp.name}${lvl ? ` (L${lvl}, ${c.slots[lvl] ?? 0} left)` : ""}`, need: bonusSp ? "bonus" : "act", mode: "spell", spell: s, ok: canSpell(lvl, bonusSp), title: sp.desc });
  }
  if (c.spirit && c.spirit.rounds > 0) L.push({ key: "sw", label: "Spiritual Weapon attack", need: "bonus", mode: "spirit" });
  if (c.uses.secondWind) L.push({ key: "sw2", label: "Second Wind (1d10+3)", need: "bonus", run: () => { c.uses.secondWind = 0; c.cb.bonus = 0; const r = R.roll(`1d10+${c.level}`); log(`${c.name} uses Second Wind: ${r.text}.`, "roll"); heal(c, r.total); } });
  if (c.uses.actionSurge && !cb.surged) L.push({ key: "as", label: "Action Surge (+1 action)", need: null, run: () => { c.uses.actionSurge = 0; cb.surged = true; cb.act++; log(`${c.name} surges: one more action this turn.`, "good"); } });
  if (c.cls === "Cleric" && c.uses.channel) {
    L.push({ key: "tu", label: "Turn Undead", need: "act", run: () => turnUndead(c) });
    L.push({ key: "pl", label: "Preserve Life (15 HP)", need: "act", run: () => preserveLife(c) });
  }
  if (c.uses.cunning) {
    L.push({ key: "cd", label: "Cunning: Dash", need: "bonus", run: () => { cb.move += speedOf(c); cb.bonus = 0; log(`${c.name} dashes (bonus action).`, "sys"); } });
    L.push({ key: "cg", label: "Cunning: Disengage", need: "bonus", run: () => { cb.disengaged = true; cb.bonus = 0; log(`${c.name} disengages (bonus action).`, "sys"); } });
    L.push({ key: "ch", label: "Cunning: Hide", need: "bonus", run: () => hide(c, "bonus") });
  }
  L.push({ key: "dash", label: "Dash", need: "act", run: () => { cb.move += speedOf(c); cb.act--; log(`${c.name} dashes.`, "sys"); } });
  L.push({ key: "dis", label: "Disengage", need: "act", run: () => { cb.disengaged = true; cb.act--; log(`${c.name} disengages.`, "sys"); } });
  L.push({ key: "dodge", label: "Dodge", need: "act", run: () => { c.conditions.dodge = true; cb.act--; log(`${c.name} takes the Dodge action.`, "sys"); } });
  if ((S.pack.potion ?? 0) > 0) L.push({ key: "pot", label: `Potion (${S.pack.potion})`, need: "act", mode: "potion" });
  const sleeper = party.find((p) => p !== c && !p.dead && p.conditions.asleep && cheb(p, c) <= 1);
  if (sleeper) L.push({ key: "wake", label: `Shake ${sleeper.name} awake`, need: "act", run: () => { cb.act--; delete sleeper.conditions.asleep; log(`${c.name} shakes ${sleeper.name} awake.`, "good"); } });
  const down = party.find((p) => p !== c && !p.dead && p.hp <= 0 && !p.stable && cheb(p, c) <= 1);
  if (down) L.push({ key: "stab", label: `Stabilize ${down.name} (Medicine DC 10)`, need: "act", run: () => { cb.act--; const r = check(c, "medicine", 10); log(r.text, "roll"); if (r.success) { down.stable = true; log(`${down.name} is stable.`, "good"); } } });
  return L;
}
function renderActions() {
  const bar = $("bar"); bar.innerHTML = "";
  if (S.mode === "combat" && CB) {
    const c = CB.order[CB.i]; if (!c || !isPC(c) || c.hp <= 0) return;
    const head = document.createElement("div"); head.className = "panel px"; head.style.cssText = "padding:6px 10px;width:100%;text-align:center";
    head.textContent = `${c.name}'s turn · Move ${c.cb.move * 5} ft · Action ${c.cb.act ? "✓" : "–"} · Bonus ${c.cb.bonus ? "✓" : "–"} · Reaction ${c.cb.reaction ? "✓" : "–"}${ui.mode !== "move" ? ` · Choose a target for ${ui.label}` : ""}`;
    head.title = TIPS.economy; bar.appendChild(head);
    teach("turn");
    for (const a of actionsFor(c)) {
      const b = document.createElement("button"); b.className = "btn" + (ui.key === a.key ? " on" : ""); b.textContent = a.label;
      b.title = (a.mode === "weapon" ? TIPS.weapon : a.mode === "spell" ? `${a.title ?? ""} (${a.need === "bonus" ? "Bonus Action" : "Action"})` : TIPS[a.key]) ?? a.title ?? "";
      const have = a.need === null || (a.need === "act" ? c.cb.act > 0 : c.cb.bonus > 0);
      b.disabled = !have || a.ok === false;
      b.onclick = async () => {
        if (busy) return;
        if (a.spell === "bless") { busy = true; try { await castSpell(c, "bless"); } finally { busy = false; } ui = { mode: "move" }; return afterAction(c); }
        if (a.run) { await a.run(); ui = { mode: "move" }; afterAction(c); }
        else { ui = ui.key === a.key ? { mode: "move" } : { ...a, mode: a.mode }; showReach(c); renderActions(); }
      };
      bar.appendChild(b);
    }
    const e = document.createElement("button"); e.className = "btn on"; e.textContent = "End turn (Space)"; e.title = TIPS.end; e.onclick = endTurn; bar.appendChild(e);
    return;
  }
  if (S.mode === "explore") {
    const sn = document.createElement("button"); sn.className = "btn" + (S.sneaking ? " on" : ""); sn.id = "bSneak"; sn.textContent = S.sneaking ? "Sneaking (Z)" : "Sneak (Z)"; sn.onclick = toggleSneak; sn.title = TIPS.sneakBtn;
    const se = document.createElement("button"); se.className = "btn"; se.textContent = "Search (F)"; se.title = TIPS.searchBtn; se.onclick = search;
    const re = document.createElement("button"); re.className = "btn"; re.textContent = "Rest (R)"; re.title = TIPS.restBtn; re.onclick = restMenu;
    const it = document.createElement("button"); it.className = "btn"; it.textContent = "Use (E)"; it.title = TIPS.use; it.onclick = interact;
    bar.append(it, se, sn, re);
  }
}
function afterAction(c) { if (checkEnd()) return; if (c.cb.act <= 0 && c.cb.bonus <= 0 && c.cb.move <= 0) return endTurn(); showReach(c); renderActions(); refresh(); }
function endTurn() { if (!CB) return; const c = CB.order[CB.i]; if (!isPC(c)) return; ui = { mode: "move" }; clearOverlay(); nextTurn(); }

async function hide(c, cost) {
  const r = check(c, "stealth", null); log(r.text, "roll");
  const pp = Math.max(...CB.order.filter((o) => !isPC(o) && conscious(o)).map((o) => 10 + R.mod(o.ab.wis)));
  if (r.total > pp) { c.conditions.hidden = true; log(`${c.name} is hidden (beat passive Perception ${pp}). Next attack has advantage.`, "good"); } else log(`${c.name} fails to hide (passive Perception ${pp}).`, "bad");
  c.cb[cost === "bonus" ? "bonus" : "act"] = 0;
}
function turnUndead(c) {
  c.uses.channel = 0; c.cb.act--; const dc = R.spellDC(c);
  log(`${c.name} presents her holy symbol: Turn Undead (Wisdom save DC ${dc}).`, "sys");
  for (const f of CB.order) if (!isPC(f) && f.undead && conscious(f) && cheb(f, c) <= 6) { const s = saveRoll(f, "wis", dc); log(s.text, "roll"); if (!s.success) { f.conditions.turned = 10; log(`${f.name} is turned and flees!`, "good"); } }
}
function preserveLife(c) {
  c.uses.channel = 0; c.cb.act--; let pool = 5 * c.level;
  log(`${c.name} channels Preserve Life: ${pool} HP to share.`, "sys");
  const list = party.filter((p) => !p.dead && cheb(p, c) <= 6 && p.hp < Math.floor(p.maxHp / 2)).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  for (const p of list) { const room = Math.floor(p.maxHp / 2) - p.hp; const g = Math.min(room, pool); if (g > 0) { heal(p, g, "Preserve Life"); pool -= g; } }
  if (pool === 5 * c.level) log("No one is below half their hit points; the power fades unused.", "sys");
}

// A click on a square or a creature during the player's turn.
async function combatClick(tile, target) {
  const c = CB?.order[CB.i]; if (!c || !isPC(c) || busy) return;
  busy = true;
  try {
    if (ui.mode === "potion") {
      const who = target && isPC(target) ? target : c;
      if (cheb(who, c) > 1) { log("Too far to hand it over.", "bad"); return; }
      S.pack.potion--; c.cb.act--; const r = R.roll("2d4+2"); log(`${c.name} ${who === c ? "drinks" : "gives " + who.name} a Potion of Healing: ${r.text}.`, "roll"); heal(who, r.total);
      ui = { mode: "move" }; return afterAction(c);
    }
    if (ui.mode === "spell") { await castSpell(c, ui.spell, target, tile); ui = { mode: "move" }; return afterAction(c); }
    if (ui.mode === "spirit") {
      if (!target || isPC(target)) return;
      c.cb.bonus = 0; spiritMesh.position.copy(target.fig.position).add(new THREE.Vector3(0.4, 0.9, 0));
      await attack(c, target, { name: "Spiritual Weapon", dmg: `1d8+${R.mod(c.ab.wis)}`, type: "force" }, { spell: true });
      ui = { mode: "move" }; return afterAction(c);
    }
    if (target && !isPC(target) && conscious(target)) {
      if (c.cb.act <= 0) { log("No action left this turn.", "bad"); return; }
      // Choose the weapon: the one selected, else melee when in reach, else the best ranged one.
      const melee = c.attacks.find((a) => a.reach), ranged = c.attacks.find((a) => a.range && !a.thrown) ?? c.attacks.find((a) => a.range);
      let w = ui.mode === "weapon" ? c.attacks[ui.weapon] : null;
      let dist = cheb(c, target);
      if (!w) w = dist <= 1 ? (melee ?? ranged) : ranged && dist <= ranged.range[1] ? ranged : (melee ?? ranged);
      if (w.reach && !w.range && dist > 1) {
        // Walk into reach first, if this turn's movement allows.
        const spots = [...reach.keys()].map((k) => k.split(",").map(Number)).filter(([x, z]) => Math.max(Math.abs(x - target.x), Math.abs(z - target.z)) <= 1).sort((a, b) => reach.get(a.join(",")) - reach.get(b.join(",")));
        if (!spots.length) { log(`${target.name} is out of reach this turn.`, "bad"); return; }
        const path = findPath(S.area, c.x, c.z, spots[0][0], spots[0][1], occupied(c));
        if (!path || path.length > c.cb.move) { log("Can't get there this turn.", "bad"); return; }
        clearOverlay(); await combatMove(c, path); if (c.hp <= 0) return;
        dist = cheb(c, target);
      }
      if (w.thrown && dist <= 1) w = { ...w, range: null, reach: 1 };       // a javelin used in melee
      if (w.range && dist > w.range[1]) { log("Out of range.", "bad"); return; }
      if (!w.range && dist > 1) { log("Out of reach.", "bad"); return; }
      if (w.range && !losClear(c, target)) { log("No clear line of sight.", "bad"); return; }
      c.cb.act--; await attack(c, target, w);
      ui = { mode: "move" }; return afterAction(c);
    }
    if (tile && ui.mode === "move") {
      const k = `${tile.x},${tile.z}`; if (!reach.has(k)) return;
      const path = findPath(S.area, c.x, c.z, tile.x, tile.z, occupied(c));
      if (!path || path.length > c.cb.move) return;
      clearOverlay(); await combatMove(c, path); return afterAction(c);
    }
  } finally { busy = false; refresh(); }
}
let busy = false;
function losClear(a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
  for (let i = 1; i < n; i++) { const x = Math.round(a.x + ((b.x - a.x) * i) / n), z = Math.round(a.z + ((b.z - a.z) * i) / n); const v = A[S.area].block[z * A[S.area].w + x]; if (v === 2 || v === 4) return false; }
  return true;
}

async function castSpell(c, key, target, tile) {
  const sp = R.SPELLS[key], lvl = sp.level, dc = R.spellDC(c);
  const needTarget = !["bless"].includes(sp.kind);
  if (needTarget && !target) { log("Choose a creature.", "bad"); return; }
  if (target && sp.range && cheb(c, target) > sp.range) { log("Out of range.", "bad"); return; }
  if (target && sp.kind !== "heal" && !losClear(c, target)) { log("No clear line of sight.", "bad"); return; }
  if (sp.kind === "heal" && (!target || !isPC(target) || target.dead)) { log("Choose a living ally.", "bad"); return; }
  if (["attack", "save", "missiles", "sleep", "rays", "spiritual", "cone"].includes(sp.kind) && target && isPC(target) && sp.kind !== "cone") { log("Choose a foe.", "bad"); return; }
  if (lvl) { c.slots[lvl]--; teach("spells"); }
  if (sp.bonus) { c.cb.bonus = 0; c.cb.bonusSpell = true; } else { c.cb.act--; if (lvl) c.cb.levelSpell = true; }
  log(`${c.name} casts ${sp.name}${lvl ? ` (level ${lvl} slot)` : ""}.`, "sys");
  lunge(c); spellFx(c, target);
  switch (sp.kind) {
    case "attack": await attack(c, target, { name: sp.name, dmg: sp.dmg(c), type: sp.type }, { spell: true, mark: sp.mark }); break;
    case "save": { const s = saveRoll(target, sp.save, dc); log(s.text, "roll"); if (!s.success) { const d = R.roll(sp.dmg(c)); log(`Damage: ${d.text} ${sp.type}.`, "hit"); hurt(target, d.total, sp.type, c); } else log("No effect.", "sys"); break; }
    case "missiles": { let tot = 0; const parts = []; for (let i = 0; i < 3; i++) { const d = R.roll("1d4+1"); tot += d.total; parts.push(d.total); } log(`Three darts strike ${target.name}: ${parts.join(" + ")} = ${tot} force.`, "hit"); hurt(target, tot, "force", c); break; }
    case "rays": for (let i = 0; i < 3 && conscious(target); i++) await attack(c, target, { name: `Scorching Ray ${i + 1}`, dmg: "2d6", type: "fire" }, { spell: true }); break;
    case "sleep": {
      let pool = R.roll("5d8"); log(`Sleep: ${pool.text} hit points of creatures.`, "roll"); let left = pool.total;
      const list = CB.order.filter((f) => !f.dead && f.hp > 0 && !f.conditions.asleep && cheb(f, target) <= sp.radius).sort((a, b) => a.hp - b.hp);
      for (const f of list) { if (f.undead) { log(`${f.name} is undead and unaffected.`, "sys"); continue; } if (f.hp > left) break; left -= f.hp; f.conditions.asleep = true; log(`${f.name} falls asleep.`, "good"); }
      break;
    }
    case "cone": {
      const dir = new THREE.Vector2(target.x - c.x, target.z - c.z).normalize();
      // Sculpt Spells (Evocation): allies in the cone are spared.
      const hit = CB.order.filter((f) => f !== c && !f.dead && f.hp > 0 && !isPC(f) && cheb(f, c) <= 3 && new THREE.Vector2(f.x - c.x, f.z - c.z).normalize().dot(dir) > 0.6);
      const d = R.roll(sp.dmg(c)); log(`Fire roars out: ${d.text}.`, "hit");
      for (const f of hit) { const s = saveRoll(f, "dex", dc); log(s.text, "roll"); hurt(f, s.success ? Math.floor(d.total / 2) : d.total, "fire", c); }
      break;
    }
    case "bless": {
      endConcentration2(c);
      const list = party.filter((p) => !p.dead && p.hp > 0 && cheb(p, c) <= 6).slice(0, 3);
      for (const p of list) { p.conditions.bless = 10; p.blessedBy = c.id; }
      c.conditions.concentrating = true; teach("concentration"); log(`Blessed: ${list.map((p) => p.name).join(", ")} (+1d4 to attacks and saves, concentration).`, "good"); break;
    }
    case "heal": { if (sp.range === 1 && cheb(c, target) > 1) { log("Cure Wounds needs a touch.", "bad"); c.slots[lvl]++; c.cb.act++; return; } const r = R.roll(sp.heal(c, lvl)); log(`${sp.name}: ${r.text}.`, "roll"); heal(target, r.total, sp.name); break; }
    case "spiritual": { c.spirit = { rounds: 10 }; spiritMesh.visible = true; spiritMesh.position.copy(target.fig.position).add(new THREE.Vector3(0.4, 0.9, 0)); await attack(c, target, { name: "Spiritual Weapon", dmg: `1d8+${R.mod(c.ab.wis)}`, type: "force" }, { spell: true }); break; }
  }
  refresh();
}
function endConcentration2(c) { if (c.conditions.concentrating) endConcentration(c, true); }
function spellFx(c, t) {
  if (!t) return;
  const g = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
  g.position.copy(c.fig.position).add(new THREE.Vector3(0, 0.9, 0)); scene.add(g);
  const to = t.fig.position.clone().add(new THREE.Vector3(0, 0.6, 0)); let k = 0;
  const id = setInterval(() => { k += 0.12; g.position.lerp(to, 0.25); if (k >= 1) { clearInterval(id); scene.remove(g); } }, 16);
}

// Monster tactics.
async function aiTurn(m) {
  const pcs = party.filter((p) => !p.dead && p.area === S.area);
  const awake = pcs.filter((p) => p.hp > 0); if (!awake.length) return;
  const melee = m.attacks.find((a) => a.reach), ranged = m.attacks.find((a) => a.range);
  const by = (p) => cheb(p, m);
  if (m.conditions.turned) { // flee from the cleric
    const from = party.find((p) => p.cls === "Cleric") ?? awake[0];
    const best = [...reachable(m).entries()].sort((a, b) => cheb({ x: +b[0].split(",")[0], z: +b[0].split(",")[1] }, from) - cheb({ x: +a[0].split(",")[0], z: +a[0].split(",")[1] }, from))[0];
    if (best) { const [x, z] = best[0].split(",").map(Number); m.cb.disengaged = false; await combatMove(m, findPath(S.area, m.x, m.z, x, z, occupied(m)) ?? []); }
    log(`${m.name} cowers from the holy light.`, "sys"); return;
  }
  const target = awake.sort((a, b) => by(a) - by(b) || a.hp - b.hp)[0];
  const shoot = async (t) => { for (let i = 0; i < (m.multiattack && !ranged ? m.multiattack : 1); i++) await attack(m, t, ranged); };
  const swing = async (t) => { for (let i = 0; i < (m.multiattack ?? 1) && conscious(t); i++) await attack(m, t, melee); };
  if ((m.prefersRange || !melee) && ranged) {
    if (by(target) <= 1 && m.nimble) { m.cb.disengaged = true; m.cb.bonus = 0; log(`${m.name} uses Nimble Escape to disengage.`, "sys");
      const spots = [...reachable(m).entries()].map(([k, d]) => ({ x: +k.split(",")[0], z: +k.split(",")[1], d })).filter((s) => awake.every((p) => cheb(p, s) > 1)).sort((a, b) => Math.min(...awake.map((p) => cheb(p, b))) - Math.min(...awake.map((p) => cheb(p, a))));
      if (spots[0]) await combatMove(m, findPath(S.area, m.x, m.z, spots[0].x, spots[0].z, occupied(m)) ?? []); }
    const t = awake.filter((p) => cheb(p, m) <= ranged.range[1] && losClear(m, p)).sort((a, b) => by(a) - by(b))[0];
    if (t) return shoot(t);
  }
  if (melee) {
    if (by(target) > 1) {
      // Can't reach this turn but can shoot? Shoot instead (goblins aren't stupid).
      const spots = [...reachable(m).entries()].map(([k, d]) => ({ x: +k.split(",")[0], z: +k.split(",")[1], d })).filter((s) => cheb(s, target) <= 1).sort((a, b) => a.d - b.d);
      if (!spots.length && ranged && by(target) <= ranged.range[1] && losClear(m, target)) return shoot(target);
      const goal = spots[0];
      if (goal) await combatMove(m, findPath(S.area, m.x, m.z, goal.x, goal.z, occupied(m)) ?? []);
      else { const path = findPath(S.area, m.x, m.z, target.x, target.z, occupied(m)); if (path) await combatMove(m, path.slice(0, Math.min(m.cb.move, path.length - 1))); }
    }
    if (m.hp > 0 && cheb(m, target) <= 1 && conscious(target)) await swing(target);
    else if (m.hp > 0) { const adj = awake.find((p) => cheb(p, m) <= 1); if (adj) await swing(adj); }
  }
}

// ── Day and night ───────────────────────────────────────────────────────────
const hour = () => (S.min / 60) % 24;
const night = () => hour() >= 20 || hour() < 6;
const SKY = { day: new THREE.Color(0x8fd0ef), dusk: new THREE.Color(0xe7906a), night: new THREE.Color(0x10142a) };
function lighting() {
  const h = hour(), area = A[S.area];
  const dayK = Math.max(0, Math.min(1, (h - 5) / 2)) * Math.max(0, Math.min(1, (20 - h) / 2));
  const duskK = Math.max(0, 1 - Math.abs(h - 19) / 1.5) + Math.max(0, 1 - Math.abs(h - 6) / 1.2);
  const sky = SKY.night.clone().lerp(SKY.day, dayK).lerp(SKY.dusk, Math.min(0.6, duskK * 0.6));
  const L = leader();
  if (!area.indoor) {
    scene.background = sky; scene.fog.color.copy(sky); scene.fog.near = 30; scene.fog.far = 110;
    const ang = ((h - 6) / 12) * Math.PI;
    sun.position.set(L.fig.position.x + Math.cos(ang) * 40, Math.max(6, Math.sin(ang) * 50), L.fig.position.z + 20);
    sun.target.position.copy(L.fig.position); sun.intensity = 0.15 + 1.5 * dayK; sun.color.set(duskK > 0.3 ? 0xffb080 : 0xfff1d6);
    hemi.intensity = 0.25 + 0.75 * dayK; hemi.color.set(dayK > 0.3 ? 0xcfe8ff : 0x5060a0);
    torch.intensity = dayK < 0.3 ? 2.2 : 0;
    for (const m of W.windows) m.emissive.setHex(dayK < 0.4 ? 0xffb040 : 0x000000);
  } else {
    const dark = area.dark;
    // Underground, the elf and the dwarf see in darkvision (dim grey), and Wren's torch lights the rest.
    scene.background = new THREE.Color(0x05040a); scene.fog.color.set(0x05040a); scene.fog.near = dark ? 10 : 14; scene.fog.far = dark ? 34 : 40;
    sun.intensity = 0; hemi.intensity = dark ? 0.62 : 0.5; hemi.color.set(dark ? 0x9aa8d0 : 0xffe0b0); hemi.groundColor.set(dark ? 0x2a2838 : 0x3a5a2a);
    torch.intensity = dark ? 5 : 0.8; torch.distance = dark ? 14 : 11;
  }
  torch.position.copy(L.fig.position).add(new THREE.Vector3(0.2, 1.6, 0.2));
  for (const n of npcs) { const s = schedule(n); if (s && (s.area !== n.area || cheb(s, n) > 0) && talking !== n) place(n, s.area, s.x, s.z); }
}

// ── Camera and input ────────────────────────────────────────────────────────
let camYaw = 0.6, camPitch = 0.85, camDist = 15;
const camTarget = new THREE.Vector3();
let camFocus = null;
function focusCam(c) { camFocus = c; }
function updateCam(dt) {
  const f = (S.mode === "combat" && camFocus ? camFocus : leader()).fig.position;
  camTarget.lerp(new THREE.Vector3(f.x, f.y + 0.6, f.z), Math.min(1, dt * 6));
  const d = A[S.area].indoor ? Math.min(camDist, 12) : camDist;
  camera.position.set(camTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * d, camTarget.y + Math.sin(camPitch) * d, camTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * d);
  camera.lookAt(camTarget);
}
const keys = new Set();
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") { if (e.key === "Escape") closeDlg(); return; }
  const k = e.key.toLowerCase();
  if (k === "escape") { closeDlg(); ["sheetM", "journalM", "helpM"].forEach((id) => $(id).classList.remove("open")); return; }
  if ($("title").classList.contains("open")) return;
  keys.add(k);
  if (k === "e") interact();
  if (k === "f") search();
  if (k === "z") toggleSneak();
  if (k === "r") restMenu();
  if (k === "c") openSheet();
  if (k === "j") openJournal();
  if (k === "p") togglePixel();
  if (k === "h" || k === "?") openHelp();
  if (k === " " && S.mode === "combat") { e.preventDefault(); endTurn(); }
  if (["1", "2", "3", "4"].includes(k) && S.mode === "explore") { const i = +k - 1; if (party[i] && !party[i].dead) { S.lead = i; trail = []; refresh(); } }
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());
function toggleSneak() { if (S.mode !== "explore") return; S.sneaking = !S.sneaking; if (S.sneaking) teach("sneak"); log(S.sneaking ? "The party moves quietly (slower; Stealth checks when foes are near)." : "You stop sneaking.", "sys"); renderActions(); }
function togglePixel() { pixel = !pixel; canvas.classList.toggle("pixel", pixel); $("bPixel").classList.toggle("on", pixel); resize(); }

let drag = null;
canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, yaw: camYaw, pitch: camPitch, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); mouseXY = [e.clientX, e.clientY];
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
  if (drag.moved) { camYaw = drag.yaw - dx * 0.008; camPitch = Math.max(0.35, Math.min(1.35, drag.pitch + dy * 0.006)); }
});
canvas.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (d && !d.moved) click(e); });
canvas.addEventListener("wheel", (e) => { camDist = Math.max(6, Math.min(34, camDist + e.deltaY * 0.02)); e.preventDefault(); }, { passive: false });

const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let mouseXY = [0, 0];
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pick(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const figs = [...party, ...foes, ...npcs].filter((c) => c.area === S.area && c.fig.visible).map((c) => c.fig);
  const hf = ray.intersectObjects(figs, true)[0];
  let ent = null; if (hf) { let o = hf.object; while (o && !o.userData.ent) o = o.parent; ent = o?.userData.ent ?? null; }
  const area = A[S.area]; let p = null;
  if (S.area === "overworld") { const hit = ray.intersectObject(area.group.getObjectByName("terrain"))[0]; p = hit?.point ?? null; }
  else { const v = new THREE.Vector3(); p = ray.ray.intersectPlane(groundPlane, v) ? v : null; }
  const tile = p ? { x: Math.floor(p.x - area.ox), z: Math.floor(p.z - area.oz) } : null;
  return { ent, tile };
}
function click(e) {
  if (S.mode === "title" || S.mode === "dialog") return;
  const { ent, tile } = pick(e);
  if (S.mode === "combat") return combatClick(tile, ent);
  if (ent && ent.kind === "monster" && activeFoe(ent)) {
    const group = groupFoes(ent.group).filter(activeFoe);
    if (S.flags.unseen === ent.group) { S.flags.unseen = null; return startCombat(group, true); }
    const pn = pathNear(ent.x, ent.z); if (pn) walkTo(pn);
    return;
  }
  if (ent && ent.kind === "npc") { const path = findPath(S.area, leader().x, leader().z, ent.x, ent.z, null); const pn = pathNear(ent.x, ent.z); if (pn) walkTo(pn, () => cheb(ent, leader()) <= 2 && talk(ent)); return; }
  if (tile && A[S.area].in(tile.x, tile.z)) {
    const it = W.interact.find((i) => i.area === S.area && i.x === tile.x && i.z === tile.z && (!i.hidden || i.found));
    const tx = tile.x, tz = tile.z;
    if (it) { const pn = pathNear(tx, tz); if (pn) return walkTo(pn, () => interact()); return; }
    const path = findPath(S.area, leader().x, leader().z, tx, tz, null);
    if (path) walkTo(path);
  }
}

/** A path to the nearest free square next to (tx, tz), or [] if already there. */
function pathNear(tx, tz) {
  const L = leader();
  if (cheb(L, { x: tx, z: tz }) <= 1) return [];
  const cand = DIRS.map(([dx, dz]) => ({ x: tx + dx, z: tz + dz })).filter((c) => !A[S.area].blocked(c.x, c.z)).sort((a, b) => cheb(a, L) - cheb(b, L));
  for (const c of cand) { const p = findPath(S.area, L.x, L.z, c.x, c.z, null); if (p) return p; }
  return null;
}

// Hover labels for people, monsters and things.
function hover() {
  const tip = $("tip");
  if (drag || S.mode === "title") { tip.style.display = "none"; return; }
  const { ent, tile } = pick({ clientX: mouseXY[0], clientY: mouseXY[1] });
  let html = "";
  if (ent) {
    if (ent.kind === "pc") html = `<b>${esc(ent.name)}</b><br>${esc(ent.race)} ${esc(ent.cls)} 3 · HP ${ent.hp}/${ent.maxHp} · AC ${acOf(ent)}`;
    else if (ent.kind === "npc") html = `<b>${esc(ent.name)}</b><br>${esc(ent.role)} · click or E to talk`;
    else if (ent.kind === "monster" && !ent.dead) { const f = ent.hp / ent.maxHp; html = `<b>${esc(ent.name)}</b><br>${f >= 1 ? "Unhurt" : f > 0.5 ? "Wounded" : f > 0.25 ? "Bloodied" : "Badly hurt"}${S.mode === "combat" ? " · on your turn, pick an attack, then click it" : " · hostile"}${ent.conditions.asleep ? " · asleep" : ""}${ent.conditions.prone ? " · prone" : ""}${ent.conditions.turned ? " · turned" : ""}${ent.undead ? " · undead" : ""}`; }
  } else if (tile) {
    const it = W.interact.find((i) => i.area === S.area && i.x === tile.x && i.z === tile.z && (!i.hidden || i.found));
    if (it) html = `<b>${esc(it.name)}</b>${it.kind === "lockdoor" && !it.open ? "<br>Locked" : it.kind === "chest" && !it.used ? "<br>Locked chest" : it.kind === "trap" ? "<br>A trap. E to disarm" : ""}`;
  }
  tip.style.display = html ? "block" : "none";
  if (html) { tip.innerHTML = html; tip.style.left = Math.min(innerWidth - 270, mouseXY[0] + 14) + "px"; tip.style.top = mouseXY[1] + 14 + "px"; }
}

// ── HUD ─────────────────────────────────────────────────────────────────────
function refresh() {
  const cur = CB?.order[CB.i];
  $("party").innerHTML = party.map((p, i) => {
    const cond = [p.dead ? "dead" : p.hp <= 0 ? (p.stable ? "stable" : `dying ${p.deathSaves.ok}✓ ${p.deathSaves.fail}✗`) : "", ...Object.keys(p.conditions).filter((k) => k !== "concentrating").map((k) => k === "bless" ? "blessed" : k)].filter(Boolean).join(", ");
    const slots = p.slotsMax[1] ? ` · slots ${p.slots[1]}/${p.slots[2] ?? 0}` : "";
    return `<div class="pc panel ${i === S.lead && S.mode !== "combat" ? "lead" : ""} ${cur === p ? "turn" : ""}" data-i="${i}" title="${esc(p.name)}: click to lead, double-click for the sheet">
      <div class="face" style="background:#${p.color.toString(16).padStart(6, "0")}">${i + 1}</div>
      <div><div class="nm">${esc(p.name)} <small>${esc(p.cls)} · AC ${acOf(p)}</small></div>
      <div class="bar"><i style="width:${Math.max(0, (100 * p.hp) / p.maxHp)}%;background:${p.hp / p.maxHp > 0.5 ? "var(--green)" : p.hp > 0 ? "#e8b64c" : "var(--red)"}"></i></div>
      <div class="st">HP ${p.hp}/${p.maxHp}${slots}${cond ? " · " + esc(cond) : ""}</div></div></div>`;
  }).join("");
  $("party").querySelectorAll(".pc").forEach((el) => { el.onclick = () => { const i = +el.dataset.i; if (S.mode === "explore" && !party[i].dead) { S.lead = i; trail = []; refresh(); } }; el.ondblclick = () => openSheet(+el.dataset.i); });
  const h = hour(), mm = Math.floor(S.min % 60), day = Math.floor(S.min / 1440) + 1;
  const part = h < 5 ? "Night" : h < 7 ? "Dawn" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : h < 20 ? "Evening" : "Night";
  $("clock").innerHTML = `Day ${day}, ${String(Math.floor(h)).padStart(2, "0")}:${String(mm).padStart(2, "0")}<small>${part} · ${esc(areaName())} · ${S.gold.toFixed(S.gold % 1 ? 1 : 0)} gp</small>`;
  $("goal").innerHTML = S.mode === "title" ? "" : `<b>Next:</b> ${esc(nextGoal())}`;
  if (S.mode !== "combat") renderActions();
}
// What a newcomer should do next, from the quest state.
function nextGoal() {
  const f = S.flags, q = S.quests;
  if (S.mode === "combat") return CB && isPC(CB.order[CB.i]) ? "Your turn: click a blue square to move, pick an attack or spell below, then click a foe. Space ends your turn." : "Wait for your turn. Watch the log to see every roll.";
  if (alive().some((p) => p.hp > 0 && p.hp < p.maxHp / 2)) { const hurtNote = " Someone is badly hurt: rest (R) before the next fight."; return base() + hurtNote; }
  return base();
  function base() {
    if (f.pell_home) return "You saved Pell! Explore, or take your hero on into Everdice (button, top right).";
    if (f.boss_dead) return "Pell is tied up at the back of the hall. Walk up to him and press E to untie him.";
    if (f.camp_cleared && !f.camp_paid) return "The camp is cleared. Go back to Captain Mara at the well in Millbrook for your reward.";
    if (q.pell) return "Find Pell: follow the east road to the Barrow Mouth and go inside. Sneak (Z) near foes to strike first.";
    if (q.camp && !f.camp_cleared) return "Clear the goblin camp east along the road. Sneak (Z) as you get close to strike first. Mother Agna at the Gilded Flagon may know more.";
    return "Walk to Captain Mara by the well (click her or press E) and ask about her JOB. Then visit Mother Agna in the Gilded Flagon, just north.";
  }
}
const areaName = () => S.area === "tavern" ? "The Gilded Flagon" : S.area === "barrow" ? "The Barrow" : Math.hypot(leader().x - 60, leader().z - 82) < 18 ? "Millbrook" : leader().x > 100 ? "The Barrow road" : "The wilds";

function plates() {
  const box = $("plates");
  if (S.mode !== "combat" || !CB) { box.innerHTML = ""; return; }
  const v = new THREE.Vector3();
  box.innerHTML = CB.order.filter((c) => !c.dead && c.area === S.area).map((c) => {
    v.copy(c.fig.position).add(new THREE.Vector3(0, 1.5, 0)).project(camera);
    if (v.z > 1) return "";
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight, f = c.hp / c.maxHp;
    return `<div class="plate" style="left:${x}px;top:${y}px;color:${isPC(c) ? "#fff" : "#ffb0a8"}">${esc(c.name)}${isPC(c) ? "" : `<i><b style="width:${Math.max(0, f * 100)}%"></b></i>`}</div>`;
  }).join("");
}

// Minimap: the overworld painted once; interiors drawn from their grids.
const mini = $("mini"), mctx = mini.getContext("2d");
const owImg = (() => {
  const c = document.createElement("canvas"); c.width = 160; c.height = 160; const x = c.getContext("2d"); const ow = A.overworld;
  for (let z = 0; z < 160; z++) for (let i = 0; i < 160; i++) {
    const h = ow.hAt(i, z), b = ow.block[z * 160 + i];
    x.fillStyle = h < 0.4 ? "#3f7fe0" : b === 2 ? "#ac3232" : b === 3 ? "#2a6a3a" : h > 7.5 ? "#e8eef2" : h > 5.6 ? "#8a8578" : h < 0.9 ? "#e3c27a" : "#6abe30";
    x.fillRect(i, z, 1, 1);
  }
  return c;
})();
function drawMini() {
  const a = A[S.area], L = leader(); mctx.imageSmoothingEnabled = false; mctx.fillStyle = "#05040a"; mctx.fillRect(0, 0, 150, 150);
  if (S.area === "overworld") { const s = 3, ox = 75 - L.x * s, oz = 75 - L.z * s; mctx.drawImage(owImg, ox, oz, 160 * s, 160 * s); dot(L.x * s + ox, L.z * s + oz, "#fff", 4); for (const f of foes) if (activeFoe(f) && cheb(f, L) < 12) dot(f.x * s + ox, f.z * s + oz, "#ff5040", 3); for (const n of npcs) if (n.area === "overworld") dot(n.x * s + ox, n.z * s + oz, "#fbf236", 3); }
  else { const s = Math.floor(Math.min(150 / a.w, 150 / a.h)); for (let z = 0; z < a.h; z++) for (let x = 0; x < a.w; x++) { if (a.blocked(x, z) && a.block[z * a.w + x] !== 5) continue; mctx.fillStyle = "#55535f"; mctx.fillRect(x * s, z * s, s, s); } dot(L.x * s + s / 2, L.z * s + s / 2, "#fff", 4); for (const n of npcs) if (n.area === S.area) dot(n.x * s + s / 2, n.z * s + s / 2, "#fbf236", 3); }
  // North arrow
  mctx.fillStyle = "#e8b64c"; mctx.font = "bold 12px sans-serif"; mctx.fillText("N", 138, 13);
}
const dot = (x, y, c, r) => { mctx.fillStyle = "#000"; mctx.fillRect(x - r / 2 - 1, y - r / 2 - 1, r + 2, r + 2); mctx.fillStyle = c; mctx.fillRect(x - r / 2, y - r / 2, r, r); };

// Character sheet and journal.
function openSheet(i = S.lead) {
  const p = party[i]; const b = (n) => R.sign(n);
  $("sheetC").innerHTML = `<h2>${esc(p.name)}</h2><p>${esc(p.race)} ${esc(p.cls)} (${esc(p.sub)}) level ${p.level} · ${p.xp} XP · AC ${acOf(p)} (${esc(p.acText)}${S.ringOn === p.id ? ", ring" : ""}) · HP ${p.hp}/${p.maxHp} · Speed ${p.speed * 5} ft · Proficiency ${b(R.prof(p.level))} · Hit Dice ${p.hitDice}d${p.hd}</p>
  <div class="abil">${R.ABIL.map((a) => `<div><small>${a.toUpperCase()}</small><b>${p.ab[a]}</b>${b(R.mod(p.ab[a]))}</div>`).join("")}</div>
  <div class="sheet"><div><h3>Saving throws</h3><table>${R.ABIL.map((a) => `<tr><td>${p.saves.includes(a) ? "● " : ""}${R.ABIL_NAME[a]}</td><td>${b(R.saveBonus(p, a))}</td></tr>`).join("")}</table></div>
  <div><h3>Skills</h3><table>${Object.keys(R.SKILLS).map((s) => `<tr><td>${p.expertise?.includes(s) ? "●● " : p.skills.includes(s) ? "● " : ""}${R.SKILL_NAME(s)}</td><td>${b(R.skillBonus(p, s))}</td></tr>`).join("")}</table><p>Passive Perception ${R.passive(p, "perception")}</p></div>
  <div><h3>Attacks</h3><table>${p.attacks.map((w) => `<tr><td>${esc(w.name)}</td><td>${b(R.attackBonus(p, w))}, ${R.damageExpr(p, w)} ${w.type}</td></tr>`).join("")}</table>
  ${p.casting ? `<h3>Spells</h3><p>Save DC ${R.spellDC(p)}, attack ${b(R.spellAtk(p))}. Slots: 1st ${p.slots[1]}/${p.slotsMax[1]}, 2nd ${p.slots[2]}/${p.slotsMax[2]}.</p><table>${p.spells.map((s) => `<tr><td title="${esc(R.SPELLS[s].desc)}">${esc(R.SPELLS[s].name)}</td><td>${R.SPELLS[s].level ? "L" + R.SPELLS[s].level : "cantrip"}</td></tr>`).join("")}</table>` : ""}
  <h3>Features</h3><p>${esc(featureText(p))}</p></div></div>
  <p class="px" style="color:var(--dim)">Pack: ${Object.entries(S.pack).map(([k, v]) => `${v} ${k === "potion" ? "Potion(s) of Healing" : k}`).join(", ") || "empty"} · ${S.gold} gp</p>
  <div class="chips">${party.map((q, j) => `<button class="btn ${j === i ? "on" : ""}" data-j="${j}">${esc(q.name)}</button>`).join("")}<button class="btn" data-x>Close</button></div>`;
  $("sheetC").querySelectorAll("[data-j]").forEach((x) => (x.onclick = () => openSheet(+x.dataset.j)));
  $("sheetC").querySelector("[data-x]").onclick = () => $("sheetM").classList.remove("open");
  $("sheetM").classList.add("open");
}
const featureText = (p) => ({ Fighter: `Fighting Style (Defense), Second Wind (${p.uses.secondWind ? "ready" : "used"}), Action Surge (${p.uses.actionSurge ? "ready" : "used"}), Improved Critical (19–20).`, Wizard: "Arcane Recovery, Evocation: Sculpt Spells. Darkvision.", Rogue: "Expertise (Stealth, Thieves' Tools), Sneak Attack 2d6, Cunning Action, Fast Hands, Lucky (reroll natural 1s), Naturally Stealthy.", Cleric: `Disciple of Life (+2 + spell level to healing), Channel Divinity: Turn Undead or Preserve Life (${p.uses.channel ? "ready" : "used"}), Dwarven Toughness, Darkvision.` })[p.cls];
function openHelp() {
  $("helpC").innerHTML = helpHtml(); $("helpM").classList.add("open");
  $("teachOn").onchange = (e) => setTeaching(e.target.checked);
  $("teachReset").onclick = () => { resetTeaching(); setTeaching(true); $("teachOn").checked = true; log("Rule explanations will show again as they come up.", "sys"); };
  $("helpClose").onclick = () => $("helpM").classList.remove("open");
}
function openJournal() {
  const q = Object.values(S.quests);
  $("journalC").innerHTML = `<h2>Quests</h2>${q.length ? q.map((x) => `<p><b class="px">${x.done ? "✓ " : ""}${esc(x.title)}</b><br>${esc(x.text)}</p>`).join("") : "<p>No quests yet. Talk to people in Millbrook: try the captain by the well, or the barkeep at the Gilded Flagon.</p>"}<button class="btn" id="jx">Close</button>`;
  $("jx").onclick = () => $("journalM").classList.remove("open"); $("journalM").classList.add("open");
}
$("bSheet").onclick = () => openSheet(); $("bJournal").onclick = openJournal; $("bPixel").onclick = togglePixel; $("bHelp").onclick = openHelp;
for (const id of ["sheetM", "journalM", "dlg"]) $(id).addEventListener("click", (e) => { if (e.target.id === id) id === "dlg" ? closeDlg() : $(id).classList.remove("open"); });

// ── Save and load (this browser only) ───────────────────────────────────────
const SAVE = "everdice3d.save.v1";
function save() {
  if (S.mode !== "explore") return;
  try {
    localStorage.setItem(SAVE, JSON.stringify({ S, party: party.map(({ fig, anim, path, from, cb, spirit, gone, lying, ...p }) => p), foes: foes.map((f) => ({ id: f.id, dead: f.dead, hp: f.hp, counted: f.counted })),
      world: W.interact.map((i) => ({ found: i.found, used: i.used, open: i.open, disarmed: i.disarmed })), npcs: npcs.map((n) => ({ key: n.key, area: n.area, x: n.x, z: n.z })) }));
  } catch { /* storage may be unavailable */ }
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE) || "null"); if (!d) return false;
    Object.assign(S, d.S); S.mode = "explore";
    if (CB) { CB = null; clearOverlay(); $("turnbar").style.display = "none"; }
    d.party.forEach((p, i) => { const { area, x, z, ...rest } = p; Object.assign(party[i], rest); place(party[i], area, x, z); party[i].gone = !!party[i].dead; if (party[i].hp <= 0 && !party[i].dead) party[i].hp = 1; });
    d.foes.forEach((f) => { const m = foes.find((x) => x.id === f.id); if (m) { Object.assign(m, f); m.gone = !!m.dead; m.conditions = {}; if (!m.dead && m.home) place(m, m.area, m.home.x, m.home.z); } });
    d.world.forEach((w, i) => { const it = W.interact[i]; if (!it) return; Object.assign(it, w);
      if (it.found && it.hidden) { it.found = false; reveal(it, ""); it.found = true; }
      if (it.kind === "secret" && it.used) { A[it.area].setBlock(it.x, it.z, 0); it.mesh.position.y = -1.05; }
      if (it.kind === "lockdoor" && it.open) { A[it.area].setBlock(it.x, it.z, 0); it.mesh.rotation.y = 1.3; }
      if (it.kind === "chest" && it.used) it.lid.rotation.x = -1.1;
      if (it.kind === "trap" && it.disarmed) A[it.area].setBlock(it.x, it.z, 0); });
    d.npcs.forEach((n) => { const x = npcs.find((y) => y.key === n.key); if (x) place(x, n.area, n.x, n.z); });
    return true;
  } catch { return false; }
}
setInterval(save, 15000);

// ── Your hero, and the way into Everdice ────────────────────────────────────
// The player is one of the four; the others travel with them. When the barrow is
// done (or whenever they like), the hero goes on into the full Everdice game:
// what they earned here is handed over and checked again by the server there.
const HANDOFF = "everdice.barrowHandoff";
let heroPick = S.hero ?? party[0].id;
function drawHeroes() {
  $("heroes").innerHTML = party.map((p) => `<button type="button" class="hero${p.id === heroPick ? " on" : ""}" role="radio" aria-checked="${p.id === heroPick}" data-hero="${p.id}"><b>${esc(R.makeParty().find((x) => x.id === p.id).name)}</b>${esc(p.race)}<br>${esc(p.cls)}</button>`).join("");
  $("heroes").querySelectorAll(".hero").forEach((b) => (b.onclick = () => {
    const was = R.makeParty().find((x) => x.id === heroPick).name;
    heroPick = b.dataset.hero;
    const def = R.makeParty().find((x) => x.id === heroPick).name;
    if (!$("heroName").value.trim() || $("heroName").value.trim() === was) $("heroName").value = def;
    drawHeroes();
  }));
}
$("heroName").value = party.find((p) => p.id === heroPick).name;
drawHeroes();
function chooseHero() {
  const h = party.find((p) => p.id === heroPick) ?? party[0];
  const name = $("heroName").value.replace(/[^\p{L}\p{N} '\-]/gu, "").trim().slice(0, 24);
  if (name) h.name = name;
  S.hero = h.id;
  S.lead = party.indexOf(h);
}
const heroOf = () => party.find((p) => p.id === S.hero) ?? party[0];
function handoffData() {
  const h = heroOf();
  return {
    v: 1, at: new Date().toISOString(),
    hero: { id: h.id, name: h.name, xp: h.xp, level: h.level, dead: !!h.dead },
    companions: party.filter((p) => p !== h && !p.dead).map((p) => p.id),
    gold: Math.floor(S.gold), potions: S.pack.potion ?? 0, ring: !!S.ringOn,
    quests: { pell: !!S.flags.pell_home, camp: !!S.flags.camp_cleared, hens: !!S.flags.hens_found, boss: !!S.flags.boss_dead },
  };
}
function openHandoff(finished) {
  const h = heroOf(), d = handoffData();
  const rest = party.filter((p) => p !== h && !p.dead).map((p) => p.name);
  $("handoffC").innerHTML = `<h2 id="hoH">${finished ? "Millbrook is safe. For now." : "Your story goes on"}</h2>
  <p>${finished ? "Pell is home and the barrow's goblins are broken. But someone paid that goblin boss in good silver, and the coin was stamped with a crest no one in Millbrook knows." : "You can take your hero into the full game whenever you like."}</p>
  <p>In <b>Everdice</b> the adventure goes on as a full D&amp;D campaign, told by an AI Dungeon Master who remembers everything. <b>${esc(h.name)}</b> comes with you:</p>
  <ul><li>${esc(h.race)} ${esc(h.cls)}, level ${h.level}, ${h.xp} XP</li>
  <li>${d.gold} gold${d.potions ? `, ${d.potions} Potion${d.potions === 1 ? "" : "s"} of Healing` : ""}${d.ring ? ", the barrow-king's Ring of Protection" : ""}</li>
  ${rest.length ? `<li>${esc(rest.join(", "))} as your companions</li>` : ""}</ul>
  <p style="color:var(--dim)">It's free. You'll make an account at the next step so your hero is kept.</p>
  <div class="chips"><button class="btn on" id="hoGo">Take ${esc(h.name)} into Everdice</button><button class="btn" id="hoStay">${finished ? "Keep exploring Millbrook" : "Not yet"}</button></div>`;
  $("handoffM").classList.add("open");
  $("hoGo").onclick = () => {
    try { localStorage.setItem(HANDOFF, JSON.stringify(handoffData())); save(); } catch { /* storage may be unavailable */ }
    location.href = "/barrow-claim";
  };
  $("hoStay").onclick = () => $("handoffM").classList.remove("open");
}
$("bEverdice").onclick = () => openHandoff(!!S.flags.pell_home);
$("handoffM").addEventListener("click", (e) => { if (e.target.id === "handoffM") $("handoffM").classList.remove("open"); });
try { if (localStorage.getItem(SAVE)) $("bLoad").style.display = "inline-block"; } catch { /* no storage */ }
$("bStart").onclick = () => { $("title").classList.remove("open"); if (S.mode === "title") { chooseHero(); S.mode = "explore"; log("Millbrook, on the east road. Morning. Captain Mara stands by the well; the Gilded Flagon is just north.", "say"); log("Tip: click a word in gold when someone talks, or type your own. WASD to walk, drag to look.", "sys"); teach("welcome"); } refresh(); updatePrompt(); };
$("bLoad").onclick = () => { if (load()) { $("title").classList.remove("open"); log("Welcome back.", "sys"); refresh(); updatePrompt(); } };

// ── Main loop ───────────────────────────────────────────────────────────────
const clock = new THREE.Clock(); let hoverT = 0, t = 0;
// Lying down is derived from state every frame, so every way back to 1+ HP (heal,
// potion, rest, hit dice, loading a save) stands the figure up again.
function syncPose(e) {
  const lying = !!e.dead || (isPC(e) && e.hp <= 0);
  if (lying === !!e.lying) return;
  e.lying = lying;
  e.fig.rotation.z = lying ? Math.PI / 2 : 0;
  if (!e.anim && A[e.area]) e.fig.position.y = A[e.area].hAt(e.x, e.z) + (lying ? 0.15 : 0);
}
function frame() {
  const dt = Math.min(0.05, clock.getDelta()); t += dt;
  for (const e of [...party, ...foes, ...npcs]) { tickAnim(e, dt); syncPose(e); animateFigure(e.fig, t, !!e.anim && !e.lying); e.fig.visible = e.area === S.area && !e.gone && !(e.nocturnal && !night()); }
  if (S.mode === "explore" && !walking && !$("title").classList.contains("open")) {
    let fx = 0, fz = 0;
    if (keys.has("w") || keys.has("arrowup")) fz -= 1; if (keys.has("s") || keys.has("arrowdown")) fz += 1;
    if (keys.has("a") || keys.has("arrowleft")) fx -= 1; if (keys.has("d") || keys.has("arrowright")) fx += 1;
    if (fx || fz) {
      const c = Math.cos(camYaw), s = Math.sin(camYaw);
      const wx = fx * c + fz * s, wz = -fx * s + fz * c;
      const ang = Math.atan2(wz, wx), oct = Math.round(ang / (Math.PI / 4));
      const dx = Math.round(Math.cos(oct * Math.PI / 4)), dz = Math.round(Math.sin(oct * Math.PI / 4));
      const L = leader();
      const tries = [[dx, dz], [dx, 0], [0, dz]].filter(([a, b]) => a || b);
      for (const [a, b] of tries) if (canStep(S.area, L.x, L.z, L.x + a, L.z + b)) { walkTo([{ x: L.x + a, z: L.z + b }]); break; }
    }
  }
  if (S.mode === "explore") { clockAcc += dt; if (clockAcc > 1) { S.min += clockAcc; clockAcc = 0; refresh(); } }
  for (const f of W.torches) f.scale.y = 0.85 + Math.sin(t * 13 + f.id) * 0.15;
  if (spiritMesh.visible) spiritMesh.rotation.y += dt * 3;
  lighting(); updateCam(dt);
  if ((hoverT += dt) > 0.12) { hoverT = 0; hover(); drawMini(); }
  plates();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
resize(); refresh(); renderActions();
$("loading").remove();
requestAnimationFrame(frame);
window.__everdice = { S, party, foes, npcs, W, startCombat, A, R, combatClick, CB: () => CB, talk, ask, changeArea, leaderStep, castSpell, endTurn, actionsFor };

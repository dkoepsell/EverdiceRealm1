/**
 * Everdice 3D: draws any Scene3D with Three.js. One instance per view; call
 * setScene whenever the game data changes. Figures that keep their id between
 * scenes walk from where they were to where they are now.
 */
import * as THREE from "three";
import type { Cell3D, Fig3D, Prop, Scene3D } from "./model";
import { animateFigure, makeFigure, mat } from "./figures";

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(k: string, make: () => T): T {
  let g = geoCache.get(k) as T | undefined;
  if (!g) { g = make(); geoCache.set(k, g); }
  return g;
}
const B = (w: number, h: number, d: number) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const hexGeo = (r: number, h: number) => geo(`hx${r},${h}`, () => new THREE.CylinderGeometry(r, r, h, 6));
const C = (c: string | number) => new THREE.Color(c);

export interface PickInfo { hit?: string; label?: string; sub?: string; figure?: boolean }
export interface PlatePos { id: string; x: number; y: number; name: string; hpPct?: number | null; side: string; out?: boolean; visible: boolean }

interface FigState { group: THREE.Group; look: string; from: THREE.Vector3; to: THREE.Vector3; t: number; fig: Fig3D }

export class Renderer3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  private world = new THREE.Group();
  private figs = new Map<string, FigState>();
  private hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a5a2a, 0.95);
  private sun = new THREE.DirectionalLight(0xfff1d6, 1.5);
  private torch = new THREE.PointLight(0xffb060, 0, 12, 1.5);
  private propLights: THREE.PointLight[] = [];
  private flames: THREE.Object3D[] = [];
  private rain: THREE.LineSegments | null = null;
  private current: Scene3D | null = null;
  private target = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private t = 0;
  private flash = 0;
  private baseHemi = 0.95;
  yaw = 0.7; pitch = 0.9; dist = 13;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
    this.scene.add(this.hemi, this.sun, this.sun.target, this.torch, this.world);
    this.scene.fog = new THREE.Fog(0x9fd4ef, 30, 90);
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xff9a3c, 0, 8, 1.6); this.propLights.push(l); this.scene.add(l); }
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix();
  }

  dispose() { this.renderer.dispose(); this.scene.clear(); }

  setScene(s: Scene3D) {
    const placeChanged = !this.current || this.current.key !== s.key;
    this.current = s;
    this.world.clear(); this.flames = [];
    const fires: THREE.Vector3[] = [];
    for (const c of s.cells) this.addCell(c, fires);
    for (const t of s.tints ?? []) this.addTint(t);
    for (const m of s.marks ?? []) { const d = new THREE.Mesh(geo("mark", () => new THREE.SphereGeometry(0.09, 6, 4)), new THREE.MeshBasicMaterial({ color: m.color })); d.position.set(m.x, (m.h ?? 0) + 0.08, m.z); this.world.add(d); }
    // The nearest fires and sconces get real light; the rest only glow.
    const f = new THREE.Vector3(s.focus.x, 0, s.focus.z);
    fires.sort((a, b) => a.distanceToSquared(f) - b.distanceToSquared(f));
    this.propLights.forEach((l, i) => { const p = fires[i]; l.intensity = p ? 2.2 : 0; if (p) l.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)); });
    this.setFigures(s.figures, placeChanged);
    this.applyLight(s);
    if (placeChanged) { this.target.set(s.focus.x, 0.6, s.focus.z); this.dist = s.outdoor ? 14 : 11; }
  }

  private ground(c: Cell3D) { return c.h ?? 0; }

  private addCell(c: Cell3D, fires: THREE.Vector3[]) {
    const size = c.size ?? 1, h = this.ground(c), hex = c.shape === "hex";
    const thick = h + 0.4;
    const color = c.fog ? "#15141f" : c.ground;
    const g = new THREE.Mesh(hex ? hexGeo(size * 0.985, thick) : B(size, thick, size), mat(color));
    g.position.set(c.x, h - thick / 2, c.z); g.receiveShadow = true;
    g.userData.pick = c.hit || c.label ? { hit: c.hit, label: c.label, sub: c.sub } : null;
    this.world.add(g);
    if (c.water && !c.fog) { const w = new THREE.Mesh(hex ? hexGeo(size * 0.985, 0.05) : B(size, 0.05, size), mat("#5b8ef0", { transparent: true, opacity: 0.7 })); w.position.set(c.x, h + 0.02, c.z); this.world.add(w); }
    if (c.fog || !c.props) return;
    for (const p of c.props) {
      const o = this.prop(p, c, size);
      if (!o) continue;
      o.position.add(new THREE.Vector3(c.x, h, c.z));
      o.userData.pick = c.label || c.hit ? { hit: c.hit, label: c.label, sub: c.sub } : null;
      o.traverse((m) => { (m as THREE.Mesh).castShadow = true; m.userData.pick ??= o.userData.pick; });
      this.world.add(o);
      if (p === "fire" || p === "sconce" || p === "hearth" || p === "lantern") fires.push(new THREE.Vector3(c.x, h + (p === "sconce" ? 1.2 : 0.3), c.z));
    }
  }

  private flame(g: THREE.Object3D, x: number, y: number, z: number, s = 1) {
    const f = new THREE.Mesh(geo("flame", () => new THREE.ConeGeometry(0.16, 0.42, 5)), new THREE.MeshBasicMaterial({ color: 0xff9a3c }));
    f.position.set(x, y, z); f.scale.setScalar(s); g.add(f); this.flames.push(f);
    const f2 = new THREE.Mesh(geo("flame2", () => new THREE.ConeGeometry(0.08, 0.24, 5)), new THREE.MeshBasicMaterial({ color: 0xfbf236 }));
    f2.position.set(x, y - 0.04 * s, z); f2.scale.setScalar(s); g.add(f2);
  }

  /** One prop, built around (0,0,0) at ground level. */
  private prop(p: Prop, c: Cell3D, size: number): THREE.Object3D | null {
    const g = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, color: string | number, x = 0, y = 0, z = 0, o: Partial<THREE.MeshLambertMaterialParameters> = {}) => { const m = new THREE.Mesh(geometry, mat(color, o)); m.position.set(x, y, z); g.add(m); return m; };
    const stone = c.tint ?? "#5d5a68";
    const seed = Math.abs(Math.sin(c.x * 12.9898 + c.z * 78.233)) % 1;
    switch (p) {
      case "wall": add(B(size, 2.2, size), stone, 0, 1.1, 0); add(B(size + 0.02, 0.08, size + 0.02), new THREE.Color(stone).multiplyScalar(0.7).getHex(), 0, 2.24, 0); break;
      case "pillar": add(B(0.45, 2.4, 0.45), stone, 0, 1.2, 0); break;
      case "tree": add(geo("trunk", () => new THREE.CylinderGeometry(0.1, 0.14, 0.9, 5)), "#663931", 0, 0.45, 0); add(geo("crown", () => new THREE.IcosahedronGeometry(0.62, 0)), "#37946e", 0, 1.3, 0).rotation.y = seed * 6; break;
      case "pine": add(geo("trunk", () => new THREE.CylinderGeometry(0.1, 0.14, 0.9, 5)), "#663931", 0, 0.45, 0); add(geo("pinec", () => new THREE.ConeGeometry(0.55, 1.6, 6)), "#2a7a58", 0, 1.5, 0); break;
      case "trees": for (const [dx, dz, pine] of [[-0.35, -0.2, 0], [0.3, 0.15, 1], [0, 0.45, seed > 0.5 ? 1 : 0]] as const) { const t = this.prop(pine ? "pine" : "tree", c, size)!; t.scale.setScalar(0.65); t.position.set(dx, 0, dz); g.add(t); } break;
      case "rock": add(geo("rock", () => new THREE.DodecahedronGeometry(0.4, 0)), "#9a958a", 0, 0.25, 0).rotation.set(seed * 3, seed * 5, 0); break;
      case "rubble": for (let i = 0; i < 4; i++) add(geo("rub", () => new THREE.DodecahedronGeometry(0.14, 0)), "#847e87", (i % 2 - 0.5) * 0.4, 0.08, (Math.floor(i / 2) - 0.5) * 0.4); break;
      case "peak": add(geo("peak", () => new THREE.ConeGeometry(0.75, 1.8, 6)), "#847e87", 0, 0.9, 0); add(geo("snow", () => new THREE.ConeGeometry(0.3, 0.6, 6)), "#e8eef2", 0, 1.55, 0); break;
      case "reeds": for (let i = 0; i < 5; i++) add(B(0.04, 0.5, 0.04), "#2a7a58", (i - 2) * 0.12, 0.25, (i % 2) * 0.15); break;
      case "dune": add(geo("dune", () => new THREE.SphereGeometry(0.6, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)), "#d4b06a", 0, 0, 0).scale.set(1, 0.4, 0.7); break;
      case "crops": for (let i = 0; i < 6; i++) add(B(0.1, 0.3, 0.1), "#9acd32", (i % 3 - 1) * 0.28, 0.15, (Math.floor(i / 3) - 0.5) * 0.4); break;
      case "door": case "door_locked": case "door_secret": {
        add(B(0.7, 1.6, 0.1), p === "door_locked" ? "#6a2a1a" : p === "door_secret" ? stone : "#8f563b", 0, 0.8, 0);
        if (p === "door_locked") add(B(0.12, 0.12, 0.12), "#fbf236", 0.22, 0.8, 0.06);
        break;
      }
      case "stairs_up": case "stairs_down": for (let i = 0; i < 3; i++) add(B(0.8, 0.18, 0.3), p === "stairs_up" ? "#9a958a" : "#45444f", 0, p === "stairs_up" ? 0.09 + i * 0.18 : -0.09 - i * 0.12, -0.3 + i * 0.3); break;
      case "chest": case "chest_open": add(B(0.7, 0.42, 0.45), "#a86a45", 0, 0.21, 0); { const lid = add(B(0.72, 0.12, 0.47), "#8f563b", 0, 0.48, 0); if (p === "chest_open") { lid.rotation.x = -1.1; lid.position.set(0, 0.6, -0.25); } } add(B(0.1, 0.1, 0.04), "#fbf236", 0, 0.3, 0.24); break;
      case "trap": add(B(0.7, 0.04, 0.7), "#ac3232", 0, 0.02, 0); break;
      case "plate": add(B(0.7, 0.04, 0.7), "#55535f", 0, 0.02, 0); break;
      case "runes": add(B(0.8, 0.03, 0.8), "#3f7fe0", 0, 0.02, 0, { emissive: 0x1a3a80 }); break;
      case "well": add(geo("well", () => new THREE.CylinderGeometry(0.4, 0.45, 0.6, 8)), "#9badb7", 0, 0.3, 0); add(geo("wellr", () => new THREE.ConeGeometry(0.6, 0.5, 4)), "#5b6ee1", 0, 1.35, 0).rotation.y = Math.PI / 4; add(B(0.08, 1.1, 0.08), "#663931", -0.4, 0.75, 0); add(B(0.08, 1.1, 0.08), "#663931", 0.4, 0.75, 0); break;
      case "house": case "temple": case "keep": case "tower": case "town": case "gate": {
        const wall = p === "temple" ? "#efe6d0" : p === "keep" || p === "tower" || p === "gate" ? "#9badb7" : "#c9a27a";
        const roof = c.tint ?? (p === "temple" ? "#5b6ee1" : "#ac3232");
        if (p === "town") { for (const [dx, dz, s, r] of [[-0.3, -0.2, 0.5, "#ac3232"], [0.3, 0.1, 0.45, "#5b6ee1"], [-0.05, 0.4, 0.4, "#8f563b"]] as const) { const hh = this.prop("house", { ...c, tint: r }, s)!; hh.position.set(dx, 0, dz); g.add(hh); } break; }
        if (p === "gate") { add(B(0.35, 1.6, 0.35), wall, -0.4, 0.8, 0); add(B(0.35, 1.6, 0.35), wall, 0.4, 0.8, 0); add(B(1.1, 0.3, 0.35), wall, 0, 1.45, 0); break; }
        const w = size * 0.8, hh = p === "tower" ? 2.4 : p === "keep" ? 1.6 : 1.1;
        add(B(w, hh, w), wall, 0, hh / 2, 0);
        if (p === "keep") for (let i = 0; i < 4; i++) add(B(0.18, 0.22, 0.18), wall, (i % 2 ? 1 : -1) * w * 0.4, hh + 0.11, (i < 2 ? 1 : -1) * w * 0.4);
        else { const r = add(geo(`roof${w}`, () => new THREE.ConeGeometry(w * 0.78, p === "tower" ? 1 : 0.8, 4)), roof, 0, hh + (p === "tower" ? 0.5 : 0.4), 0); r.rotation.y = Math.PI / 4; }
        if (p === "temple") add(B(0.06, 0.5, 0.06), "#fbf236", 0, hh + 1.05, 0);
        add(B(0.22, 0.42, 0.04), "#663931", 0, 0.21, w / 2 + 0.01);
        add(B(0.16, 0.16, 0.04), "#fbd060", w * 0.28, hh * 0.62, w / 2 + 0.01, { emissive: 0x3a2a00 });
        break;
      }
      case "mine": add(geo("rock2", () => new THREE.DodecahedronGeometry(0.6, 0)), "#847e87", 0, 0.4, 0); add(B(0.4, 0.5, 0.1), "#05040a", 0, 0.25, 0.5); break;
      case "fence": for (let i = 0; i < 3; i++) add(B(0.08, 0.5, 0.08), "#8f563b", (i - 1) * 0.4, 0.25, 0); add(B(1, 0.06, 0.05), "#a86a45", 0, 0.38, 0); break;
      case "fire": for (const r of [0, 1.6]) add(B(0.6, 0.08, 0.1), "#663931", 0, 0.05, 0).rotation.y = r; this.flame(g, 0, 0.25, 0, 1.3); break;
      case "lantern": add(B(0.2, 0.04, 0.2), "#3a2a20", 0, 0.02, 0); add(B(0.16, 0.24, 0.16), "#fbd060", 0, 0.16, 0, { emissive: 0x6a4a00 }); add(B(0.2, 0.04, 0.2), "#3a2a20", 0, 0.3, 0); this.flame(g, 0, 0.17, 0, 0.35); break;
      case "sconce": add(B(0.08, 0.3, 0.08), "#663931", 0, 1.05, 0); this.flame(g, 0, 1.3, 0, 0.7); break;
      case "hearth": add(B(0.9, 1.4, 0.6), "#847e87", 0, 0.7, -0.2); add(B(0.5, 0.45, 0.1), "#1b1a2a", 0, 0.25, 0.1); this.flame(g, 0, 0.2, 0.12, 1); break;
      case "altar": add(B(0.9, 0.6, 0.5), "#e8dcc0", 0, 0.3, 0); add(B(0.06, 0.3, 0.06), "#fbf236", 0, 0.75, 0); break;
      case "tomb": add(B(0.9, 0.55, 0.5), stone, 0, 0.27, 0); add(B(0.92, 0.08, 0.52), "#7c7888", 0, 0.58, 0); break;
      case "table": add(geo("tbl", () => new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10)), "#a86a45", 0, 0.72, 0); add(B(0.1, 0.7, 0.1), "#663931", 0, 0.35, 0); add(B(0.1, 0.16, 0.1), "#e6c06a", 0.15, 0.84, 0.1); break;
      case "bar": add(B(size, 0.9, 0.6), "#a86a45", 0, 0.45, 0); add(B(0.1, 0.16, 0.1), "#eeeeee", 0.2, 0.98, 0); break;
      case "barrel": add(geo("barrel", () => new THREE.CylinderGeometry(0.28, 0.28, 0.7, 8)), "#8f563b", 0, 0.35, 0); break;
      case "tent": { const t = add(geo("tent", () => new THREE.ConeGeometry(0.7, 1.1, 4)), c.tint ?? "#c8925a", 0, 0.55, 0); t.rotation.y = Math.PI / 4; break; }
      case "stall": add(B(0.8, 0.5, 0.5), "#a86a45", 0, 0.25, 0); add(B(1, 0.06, 0.7), c.tint ?? "#d95763", 0, 1.1, 0).rotation.x = 0.15; add(B(0.06, 1.1, 0.06), "#663931", -0.45, 0.55, 0.3); add(B(0.06, 1.1, 0.06), "#663931", 0.45, 0.55, 0.3); break;
      case "pier": add(B(size, 0.1, 0.5), "#a86a45", 0, 0.12, 0); break;
      case "boat": add(B(0.9, 0.25, 0.4), "#8f563b", 0, 0.15, 0); add(B(0.04, 1, 0.04), "#663931", 0, 0.75, 0); add(B(0.02, 0.6, 0.4), "#f4ebd6", 0.02, 0.85, 0.15); break;
      case "bones": add(B(0.4, 0.06, 0.06), "#e6dcc4", 0, 0.04, 0).rotation.y = seed * 3; add(B(0.14, 0.14, 0.14), "#e6dcc4", 0.2, 0.07, 0.12); break;
      case "sign": add(B(0.08, 1.1, 0.08), "#663931", 0, 0.55, 0); add(B(0.6, 0.3, 0.06), "#f4ebd6", 0.1, 0.95, 0); break;
      case "lectern": add(B(0.4, 0.8, 0.3), "#8f563b", 0, 0.4, 0); add(B(0.45, 0.06, 0.35), "#f4ebd6", 0, 0.83, 0).rotation.x = -0.3; break;
      default: return null;
    }
    return g;
  }

  private addTint(t: { x: number; z: number; color: string; op: number; shape?: "square" | "hex"; size?: number; h?: number; outline?: boolean }) {
    const size = t.size ?? 1, hex = t.shape === "hex";
    if (t.outline) {
      const n = hex ? 6 : 4, pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const a = hex ? (Math.PI / 3) * i + Math.PI / 6 : (Math.PI / 2) * i + Math.PI / 4;
        const r = hex ? size * 0.95 : size * 0.68;
        pts.push(new THREE.Vector3(t.x + r * Math.cos(a), (t.h ?? 0) + 0.06, t.z + r * Math.sin(a)));
      }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: t.color }));
      this.world.add(l); return;
    }
    const g = hex ? geo(`thx${size}`, () => { const c = new THREE.CircleGeometry(size * 0.94, 6); c.rotateZ(Math.PI / 6); c.rotateX(-Math.PI / 2); return c; })
      : geo(`tsq${size}`, () => { const p = new THREE.PlaneGeometry(size * 0.94, size * 0.94); p.rotateX(-Math.PI / 2); return p; });
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: t.op, depthWrite: false }));
    m.position.set(t.x, (t.h ?? 0) + 0.03, t.z); this.world.add(m);
  }

  private setFigures(list: Fig3D[], placeChanged: boolean) {
    const seen = new Set<string>();
    for (const f of list) {
      seen.add(f.id);
      const to = new THREE.Vector3(f.x, f.y ?? 0, f.z);
      let st = this.figs.get(f.id);
      if (st && st.look !== f.look) { this.scene.remove(st.group); st = undefined; }
      if (!st) {
        const group = makeFigure(f.look, f.scale ?? 1);
        this.scene.add(group);
        st = { group, look: f.look, from: to.clone(), to: to.clone(), t: 1, fig: f };
        group.position.copy(to);
        this.figs.set(f.id, st);
      } else if (!placeChanged && !st.to.equals(to)) {
        st.from.copy(st.group.position); st.to.copy(to); st.t = 0;
        st.group.rotation.y = Math.atan2(to.x - st.from.x, to.z - st.from.z);
      } else if (placeChanged) { st.group.position.copy(to); st.to.copy(to); st.t = 1; }
      st.fig = f;
      const ring = st.group.userData.ring as THREE.Mesh;
      ring.visible = !!f.ring && !f.out;
      (ring.material as THREE.MeshBasicMaterial).color.set(f.ring === "target" ? 0xfbf236 : f.side === "foe" ? 0xd9534a : 0xffffff);
      st.group.rotation.z = f.out ? Math.PI / 2 : 0;
      st.group.userData.pick = { hit: f.hit, label: f.name, sub: f.sub, figure: true };
      st.group.traverse((m) => (m.userData.pick = st!.group.userData.pick));
    }
    for (const [id, st] of Array.from(this.figs.entries())) if (!seen.has(id)) { this.scene.remove(st.group); this.figs.delete(id); }
  }

  private applyLight(s: Scene3D) {
    const sky = { day: "#8fd0ef", dawn: "#f2a65a", dusk: "#b8587a", night: "#10142a", dark: "#05040a", indoor: "#0d0b10" }[s.light];
    const grey = s.weather === "overcast" || s.weather === "rain" || s.weather === "storm";
    const bg = C(sky); if (grey && s.outdoor) bg.lerp(C("#707884"), 0.6);
    this.scene.background = bg;
    const fog = this.scene.fog as THREE.Fog; fog.color.copy(bg);
    const day = s.light === "day" ? 1 : s.light === "dawn" || s.light === "dusk" ? 0.55 : 0;
    if (s.outdoor) {
      this.hemi.intensity = 0.35 + 0.65 * day; this.hemi.color.set(day > 0.3 ? 0xcfe8ff : 0x5060a0); this.hemi.groundColor.set(0x3a5a2a);
      this.sun.intensity = (0.2 + 1.3 * day) * (grey ? 0.55 : 1); this.sun.color.set(s.light === "dawn" || s.light === "dusk" ? 0xffb080 : day ? 0xfff1d6 : 0x8090c0);
      fog.near = s.weather === "fog" ? 4 : 30; fog.far = s.weather === "fog" ? 22 : 90;
      this.torch.intensity = day < 0.3 ? 2.4 : 0; this.torch.distance = 12;
    } else {
      const dark = s.light === "dark";
      this.hemi.intensity = dark ? 0.55 : 0.7; this.hemi.color.set(dark ? 0x9aa8d0 : 0xffe0b0); this.hemi.groundColor.set(dark ? 0x2a2838 : 0x4a3a2a);
      this.sun.intensity = 0; fog.near = dark ? 9 : 16; fog.far = dark ? 30 : 50;
      this.torch.intensity = dark ? 3 + 3 * (s.torchReach ?? 1) : 0.8; this.torch.distance = dark ? 6 + 10 * (s.torchReach ?? 1) : 12;
    }
    // Rain and storms.
    this.baseHemi = this.hemi.intensity;
    if (this.rain) { this.scene.remove(this.rain); this.rain = null; }
    if (s.outdoor && (s.weather === "rain" || s.weather === "storm")) {
      const n = s.weather === "storm" ? 1400 : 800, pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 40, y = Math.random() * 14, z = (Math.random() - 0.5) * 40; pos.set([x, y, z, x - 0.1, y - 0.5, z], i * 6); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xcbdbfc, transparent: true, opacity: 0.5 }));
      this.scene.add(this.rain);
    }
  }

  /** What's under a point in normalized device coordinates. */
  pick(nx: number, ny: number): PickInfo | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const figs = Array.from(this.figs.values()).map((s) => s.group);
    for (const set of [figs, [this.world]]) {
      const hit = this.ray.intersectObjects(set, true).find((h) => h.object.userData.pick);
      if (hit) return hit.object.userData.pick as PickInfo;
    }
    return null;
  }

  /** Screen positions for name plates. */
  plates(w: number, h: number): PlatePos[] {
    const v = new THREE.Vector3();
    return Array.from(this.figs.entries()).map(([id, st]) => {
      v.copy(st.group.position).add(new THREE.Vector3(0, 1.55 * (st.fig.scale ?? 1), 0)).project(this.camera);
      return { id, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, name: st.fig.name, hpPct: st.fig.hpPct, side: st.fig.side, out: st.fig.out, visible: v.z < 1 };
    });
  }

  /** Where north points on screen, in degrees clockwise from up. */
  northAngle(): number {
    const a = this.target.clone().project(this.camera), b = this.target.clone().add(new THREE.Vector3(0, 0, -1)).project(this.camera);
    return (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
  }

  frame(dt: number) {
    this.t += dt;
    const s = this.current;
    for (const st of Array.from(this.figs.values())) {
      if (st.t < 1) { st.t = Math.min(1, st.t + dt / Math.max(0.25, 0.12 * st.from.distanceTo(st.to))); st.group.position.lerpVectors(st.from, st.to, st.t); }
      animateFigure(st.group, this.t, st.t < 1);
    }
    for (const f of this.flames) f.scale.y = 0.85 + Math.sin(this.t * 13 + f.id) * 0.15;
    if (s) {
      const focus = new THREE.Vector3(s.focus.x, 0.6, s.focus.z);
      this.target.lerp(focus, Math.min(1, dt * 4));
      const lead = s.figures.find((f) => f.ring === "me") ?? s.figures.find((f) => f.side === "party");
      const lp = lead ? this.figs.get(lead.id)?.group.position : null;
      this.torch.position.copy(lp ?? this.target).add(new THREE.Vector3(0.2, 1.6, 0.2));
      this.sun.position.copy(this.target).add(new THREE.Vector3(14, 26, 10)); this.sun.target.position.copy(this.target);
      if (this.rain) { const p = this.rain.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * 18; if (y < 0) y += 14; p.setY(i, y); } p.needsUpdate = true; this.rain.position.set(this.target.x, 0, this.target.z); }
      if (s.weather === "storm" && Math.random() < dt * 0.15) this.flash = 1;
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4);
      this.hemi.intensity = this.baseHemi + this.flash * 1.5;
    }
    const d = this.dist;
    this.camera.position.set(this.target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * d, this.target.y + Math.sin(this.pitch) * d, this.target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * d);
    this.camera.lookAt(this.target);
    this.renderer.render(this.scene, this.camera);
  }
}


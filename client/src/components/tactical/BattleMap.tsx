/**
 * The battle map for tactical mode: a hand-inked parchment grid, in the same
 * style as the Wander map. Party tokens are ringed in blue, foes in rust.
 *
 * Every rule it previews (where you can walk, who gets an opportunity attack,
 * whether you'll be in reach or have a clear shot, what an area covers) comes
 * from shared/rules/grid.ts, the same code the server resolves the turn with,
 * so the preview and the result always agree.
 *
 * Click an empty square to plan your move (click it again to clear it); click
 * a foe to target it.
 */
import { useEffect, useMemo, useState } from "react";
import { Box, Grid3x3 } from "lucide-react";
import { Figurine } from "./Figurine";
import {
  type Cell, type RangeBand, type TacticalGrid, type Template, SQUARE_FT, activeTokens, applyMove, attackGeometry, cloneGrid,
  key, movementBudget, planMove, reachableCells, templateCells, tokenById, withinReach,
} from "@shared/rules/grid";

const INK = "#3b2a17";

// ── the tabletop camera ──────────────────────────────────────────────────────
// Looking across the table from the party's side: the map is squashed in depth
// and sheared, a cheap oblique view that keeps every square a parallelogram,
// so the same click targets and overlays work through one SVG transform.

export type MapCamera = "top" | "table";
const DEPTH = 0.55;      // rows shrink to 55% height
const SHEAR = -0.35;     // farther rows shift right
const RISE = 84;         // room above the back row for figures to stand in
const WALL_H = 22;       // how tall a wall stands, in screen px

/** Grid pixels (the top-down drawing) to screen pixels in the tabletop view. */
export function tableProject(px: number, py: number, mapH: number): { x: number; y: number } {
  return { x: px + SHEAR * py - SHEAR * mapH, y: DEPTH * py + RISE };
}

const CAMERA_KEY = "everdice.mapCamera";
/** Each player's choice of camera, remembered per browser. */
export function useMapCamera(): [MapCamera, (c: MapCamera) => void] {
  const read = (): MapCamera => { try { return window.localStorage.getItem(CAMERA_KEY) === "top" ? "top" : "table"; } catch { return "table"; } };
  const [cam, setCam] = useState<MapCamera>(read);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === CAMERA_KEY) setCam(read()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  return [cam, (c) => { setCam(c); try { window.localStorage.setItem(CAMERA_KEY, c); } catch { /* keep for this page */ } }];
}
const PARTY = "#2f4f6b";
const FOE = "#8c2f1e";
const S = 40;

export interface BattleMapProps {
  grid: TacticalGrid;
  /** The viewer's own token. */
  meId: string;
  targetId?: string | null;
  onPickTarget?: (tokenId: string) => void;
  destination?: Cell | null;
  onPickDestination?: (c: Cell | null) => void;
  /** Your weapon or spell: null range = melee reach. Used for the in-reach / in-range preview. */
  attack?: { ranged: RangeBand | null; ignoreCover?: boolean } | null;
  /** An area spell's template, previewed from where you'll stand. */
  area?: ((from: Cell) => Template) | null;
  /** This turn's Dash (doubles what you can walk). */
  dashing?: boolean;
  /** This turn's Disengage (no opportunity attacks). */
  disengaging?: boolean;
  disabled?: boolean;
}

export interface MovePreview {
  ok: boolean;
  costFt: number;
  leftFt: number;
  error?: string;
  provokers: string[];
  /** Attack check from where you'll stand. */
  attack?: { ok: boolean; error?: string; disadvantage: string[]; coverAC: number; coverFrom?: string; distanceFt: number } | null;
}

/** What the planned move and attack would do, computed with the same rules as the server. */
export function previewTurn(p: Pick<BattleMapProps, "grid" | "meId" | "destination" | "targetId" | "attack" | "dashing" | "disengaging">): MovePreview {
  const g = cloneGrid(p.grid);
  const me = tokenById(g, p.meId);
  if (!me) return { ok: false, costFt: 0, leftFt: 0, provokers: [], error: "You're not on the map." };
  if (p.dashing) me.dashed = true;
  if (p.disengaging) me.disengaged = true;
  let costFt = 0;
  let provokers: string[] = [];
  if (p.destination) {
    const plan = planMove(g, p.meId, p.destination);
    if (!plan.ok) return { ok: false, costFt: plan.costFt, leftFt: movementBudget(me), provokers: [], error: plan.error };
    costFt = plan.costFt;
    provokers = plan.provokes.map((x) => x.attackerName);
    applyMove(g, p.meId, plan);
  }
  const attack = p.targetId && p.attack !== undefined
    ? attackGeometry(g, p.meId, p.targetId, { ranged: p.attack?.ranged ?? null, ignoreCover: p.attack?.ignoreCover })
    : null;
  return { ok: true, costFt, leftFt: movementBudget(me), provokers, attack };
}

/** The map's ground. In the tabletop view pillars and trees only leave a footprint here; they stand up separately. */
function Terrain({ g, flatOnly }: { g: TacticalGrid; flatOnly?: boolean }) {
  const out: JSX.Element[] = [];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const t = g.terrain[y][x];
      const cx = x * S + S / 2, cy = y * S + S / 2;
      if (flatOnly && (t === "o" || t === "T")) {
        out.push(<circle key={`f${x},${y}`} cx={cx} cy={cy} r={S * 0.38} fill={INK} opacity={0.18} />);
      } else if (t === "#") {
        out.push(<rect key={`w${x},${y}`} x={x * S} y={y * S} width={S} height={S} fill="#6b5236" />);
        out.push(<rect key={`h${x},${y}`} x={x * S} y={y * S} width={S} height={S} fill="url(#bm-hatch)" />);
      } else if (t === "o") {
        out.push(<circle key={`p${x},${y}`} cx={cx} cy={cy} r={S * 0.36} fill="#cdbb90" stroke={INK} strokeWidth={2.5} />);
        out.push(<circle key={`p2${x},${y}`} cx={cx} cy={cy} r={S * 0.22} fill="none" stroke={INK} strokeWidth={1} opacity={0.5} />);
      } else if (t === "T") {
        out.push(<circle key={`t${x},${y}`} cx={cx} cy={cy} r={S * 0.42} fill="#93ad72" stroke={INK} strokeWidth={1.6} />);
        out.push(<path key={`t2${x},${y}`} d={`M${cx - 8},${cy - 2} q4,-7 8,0 q4,-7 8,0 M${cx - 6},${cy + 6} q3,-5 6,0 q3,-5 6,0`} fill="none" stroke={INK} strokeWidth={1.1} opacity={0.7} />);
      } else if (t === "~") {
        out.push(<rect key={`d${x},${y}`} x={x * S} y={y * S} width={S} height={S} fill="url(#bm-rubble)" />);
      }
    }
  }
  return <>{out}</>;
}

/** Walls, pillars, trees and figurines standing up in the tabletop view, back to front. */
function Upright({ g, meId, targetId, onPickTarget, disabled }: { g: TacticalGrid; meId: string; targetId?: string | null; onPickTarget?: (id: string) => void; disabled?: boolean }) {
  const H = g.h * S;
  const P = (px: number, py: number) => tableProject(px, py, H);
  const items: Array<{ depth: number; order: number; el: JSX.Element }> = [];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const t = g.terrain[y][x];
      if (t === "#") {
        const a = P(x * S, y * S), b = P((x + 1) * S, y * S), c = P((x + 1) * S, (y + 1) * S), d = P(x * S, (y + 1) * S);
        // The nearest row is a low curb, so it doesn't hide the figures standing behind it.
        const hgt = y === g.h - 1 ? 6 : WALL_H;
        const up = (p: { x: number; y: number }) => `${p.x},${p.y - hgt}`;
        const frontOpen = y + 1 >= g.h || g.terrain[y + 1][x] !== "#";
        const sideOpen = x - 1 < 0 || g.terrain[y][x - 1] !== "#";
        items.push({
          depth: y, order: 0,
          el: (
            <g key={`W${x},${y}`} pointerEvents="none">
              {sideOpen && <polygon points={`${a.x},${a.y} ${d.x},${d.y} ${up(d)} ${up(a)}`} fill="#4f3c27" stroke={INK} strokeWidth={0.8} />}
              {frontOpen && <polygon points={`${d.x},${d.y} ${c.x},${c.y} ${up(c)} ${up(d)}`} fill="#5e472e" stroke={INK} strokeWidth={0.8} />}
              <polygon points={`${up(a)} ${up(b)} ${up(c)} ${up(d)}`} fill="#7a6040" stroke={INK} strokeWidth={0.8} />
            </g>
          ),
        });
      } else if (t === "o" || t === "T") {
        const p = P(x * S + S / 2, y * S + S / 2);
        items.push({
          depth: y + 0.5, order: 0,
          el: t === "o" ? (
            <g key={`O${x},${y}`} transform={`translate(${p.x},${p.y})`} pointerEvents="none">
              <ellipse cx={4} cy={2} rx={15} ry={6} fill="#000" opacity={0.25} />
              <rect x={-11} y={-50} width={22} height={50} fill="#cdbb90" stroke={INK} strokeWidth={1.5} />
              <path d="M-5 -48V-2M4 -48V-2" stroke={INK} strokeWidth={0.8} opacity={0.4} />
              <ellipse cy={0} rx={11} ry={5} fill="#cdbb90" stroke={INK} strokeWidth={1.5} />
              <ellipse cy={-50} rx={13} ry={5.5} fill="#ddd0a8" stroke={INK} strokeWidth={1.5} />
            </g>
          ) : (
            <g key={`T${x},${y}`} transform={`translate(${p.x},${p.y})`} pointerEvents="none">
              <ellipse cx={5} cy={2} rx={18} ry={7} fill="#000" opacity={0.25} />
              <path d="M-4 0L-3 -26L3 -26L4 0Z" fill="#6b4a32" stroke={INK} strokeWidth={1.2} />
              <circle cy={-40} r={20} fill="#7f9a5e" stroke={INK} strokeWidth={1.5} />
              <circle cx={-8} cy={-48} r={11} fill="#93ad72" stroke={INK} strokeWidth={1.2} />
              <circle cx={9} cy={-44} r={10} fill="#8aa468" stroke={INK} strokeWidth={1.2} />
            </g>
          ),
        });
      }
    }
  }
  for (const t of g.tokens) {
    const p = P(t.x * S + S / 2, t.y * S + S / 2 + S * 0.08);
    const clickable = !disabled && t.side === "foe" && !t.out && !!onPickTarget;
    items.push({
      depth: t.y + 0.5, order: t.out ? 0 : 1,
      el: (
        <g key={`F${t.id}`}>
          <Figurine token={t} x={p.x} y={p.y} scale={0.95} active={t.id === meId} targeted={t.id === targetId}
            onClick={clickable ? () => onPickTarget!(t.id) : undefined} />
        </g>
      ),
    });
  }
  items.sort((a, b) => a.depth - b.depth || a.order - b.order);
  // Name tags for you and your target go on top of everything, above the figure's head.
  const tags = g.tokens.filter((t) => (t.id === meId || t.id === targetId) && !t.out).map((t) => {
    const p = P(t.x * S + S / 2, t.y * S + S / 2);
    const w = t.name.length * 6.6 + 12;
    return (
      <g key={`L${t.id}`} pointerEvents="none">
        <rect x={p.x - w / 2} y={p.y - 92} width={w} height={17} rx={3} fill="#f4ebd6" stroke={t.side === "party" ? PARTY : FOE} strokeWidth={1} opacity={0.94} />
        <text x={p.x} y={p.y - 79.5} textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontSize={11.5} fill={INK}>{t.name}</text>
      </g>
    );
  });
  return <>{items.map((i) => i.el)}{tags}</>;
}

export function BattleMap(props: BattleMapProps) {
  const { grid: g, meId, targetId, destination, disabled } = props;
  const me = tokenById(g, meId);

  const sim = useMemo(() => {
    const c = cloneGrid(g);
    const m = tokenById(c, meId);
    if (m && props.dashing) m.dashed = true;
    if (m && props.disengaging) m.disengaged = true;
    return c;
  }, [g, meId, props.dashing, props.disengaging]);
  const reachable = useMemo(() => new Set(reachableCells(sim, meId).map(key)), [sim, meId]);
  const path = useMemo(() => (destination ? planMove(sim, meId, destination) : null), [sim, meId, destination]);
  const preview = useMemo(() => previewTurn(props), [props]);
  const threat = useMemo(() => {
    const cells = new Set<string>();
    if (!me) return cells;
    for (const t of activeTokens(g)) {
      if (t.side === me.side) continue;
      for (let y = t.y - 2; y <= t.y + 2; y++) for (let x = t.x - 2; x <= t.x + 2; x++) {
        if ((x !== t.x || y !== t.y) && withinReach(t, { x, y })) cells.add(`${x},${y}`);
      }
    }
    return cells;
  }, [g, me]);
  const standAt = destination ?? (me ? { x: me.x, y: me.y } : null);
  const areaCells = useMemo(() => (props.area && standAt ? new Set(templateCells(g, props.area(standAt)).map(key)) : null), [g, props.area, standAt]);

  const [camera, setCamera] = useMapCamera();
  const table = camera === "table";
  const W = g.w * S, H = g.h * S;
  // The tabletop view needs room for the shear and for figures standing on the back row.
  const VW = table ? W + Math.abs(SHEAR) * H : W;
  const VH = table ? DEPTH * H + RISE + 24 : H;
  const flat = table ? `matrix(1,0,${SHEAR},${DEPTH},${-SHEAR * H},${RISE})` : undefined;
  const clickCell = (c: Cell) => {
    if (disabled || !props.onPickDestination) return;
    if (destination && destination.x === c.x && destination.y === c.y) props.onPickDestination(null);
    else props.onPickDestination(c);
  };

  return (
    <div className="space-y-1.5" data-testid="battle-map">
      <div className="flex justify-end">
        <div role="group" aria-label="Map camera" className="inline-flex overflow-hidden rounded border border-stone-600 text-[11px]">
          <button type="button" aria-pressed={!table} onClick={() => setCamera("top")} data-testid="map-camera-top"
            className={`flex items-center gap-1 px-2 py-1 ${!table ? "bg-amber-200 text-stone-900" : "text-stone-300 hover:bg-stone-800"}`}>
            <Grid3x3 className="h-3.5 w-3.5" />Top-down
          </button>
          <button type="button" aria-pressed={table} onClick={() => setCamera("table")} data-testid="map-camera-table"
            className={`flex items-center gap-1 px-2 py-1 ${table ? "bg-amber-200 text-stone-900" : "text-stone-300 hover:bg-stone-800"}`}>
            <Box className="h-3.5 w-3.5" />Tabletop
          </button>
        </div>
      </div>
      <div className={`rounded-lg overflow-hidden border-[3px] border-[#5a3e22] shadow-[inset_0_0_30px_rgba(60,35,10,0.5)] ${table ? "bg-[#3a2a1a]" : "bg-[#e9dbb5]"}`}>
        <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full h-auto block select-none" role="img"
          aria-label={`Battle map, ${g.w} by ${g.h} squares of 5 feet. ${activeTokens(g).map((t) => `${t.name} ${t.side === "foe" ? "(foe)" : ""}`).join(", ")}.`}>
          <defs>
            <filter id="bm-paper" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={3} seed={4} result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.33  0 0 0 0 0.18  0 0 0 0.16 0" />
            </filter>
            <filter id="bm-wobble" x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves={2} seed={3} result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale={2.2} />
            </filter>
            <pattern id="bm-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke={INK} strokeOpacity={0.55} strokeWidth={2} />
            </pattern>
            <pattern id="bm-rubble" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="4" r="1.6" fill={INK} opacity={0.45} /><circle cx="10" cy="9" r="2" fill={INK} opacity={0.35} /><circle cx="6" cy="12" r="1.1" fill={INK} opacity={0.4} />
            </pattern>
          </defs>
          {table && (
            <>
              <radialGradient id="bm-table" cx="50%" cy="40%" r="75%"><stop offset="0" stopColor="#6e5237" /><stop offset="1" stopColor="#2e2116" /></radialGradient>
              <rect width={VW} height={VH} fill="url(#bm-table)" />
            </>
          )}
          <g transform={flat}>
          {table && <rect x={-10} y={-10} width={W + 20} height={H + 20} fill="#000" opacity={0.35} />}
          <rect width={W} height={H} fill={g.theme === "wilds" ? "#e4dbb0" : "#ecdfbd"} />
          <rect width={W} height={H} filter="url(#bm-paper)" />

          {/* reach of the foes, where you can walk, an area spell */}
          {Array.from(threat).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`th${k}`} x={x * S} y={y * S} width={S} height={S} fill={FOE} opacity={0.12} />; })}
          {!disabled && Array.from(reachable).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`r${k}`} x={x * S + 1} y={y * S + 1} width={S - 2} height={S - 2} fill={PARTY} opacity={0.2} />; })}
          {areaCells && Array.from(areaCells).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`a${k}`} x={x * S} y={y * S} width={S} height={S} fill="#d97a3a" opacity={0.28} stroke="#9a3f17" strokeWidth={1} strokeDasharray="4 3" />; })}

          <g filter="url(#bm-wobble)">
            <Terrain g={g} flatOnly={table} />
            {/* grid */}
            {Array.from({ length: g.w + 1 }, (_, x) => <line key={`gx${x}`} x1={x * S} y1={0} x2={x * S} y2={H} stroke={INK} strokeOpacity={0.16} />)}
            {Array.from({ length: g.h + 1 }, (_, y) => <line key={`gy${y}`} x1={0} y1={y * S} x2={W} y2={y * S} stroke={INK} strokeOpacity={0.16} />)}
          </g>

          {/* planned path */}
          {path?.path.length && me ? (
            <path d={`M${me.x * S + S / 2},${me.y * S + S / 2} ${path.path.map((c) => `L${c.x * S + S / 2},${c.y * S + S / 2}`).join(" ")}`}
              fill="none" stroke={path.ok ? INK : FOE} strokeWidth={3} strokeDasharray="2 8" strokeLinecap="round" />
          ) : null}
          {destination && (
            <circle cx={destination.x * S + S / 2} cy={destination.y * S + S / 2} r={S * 0.44} fill="none" stroke={path?.ok ? INK : FOE} strokeWidth={2} strokeDasharray="4 4" />
          )}

          {/* click targets for squares */}
          {!disabled && props.onPickDestination && Array.from({ length: g.h }, (_, y) => Array.from({ length: g.w }, (_, x) => (
            <rect key={`c${x},${y}`} x={x * S} y={y * S} width={S} height={S} fill="transparent" style={{ cursor: "pointer" }}
              onClick={() => clickCell({ x, y })} />
          )))}

          {/* tokens (top-down) */}
          {!table && g.tokens.map((t) => {
            const isMe = t.id === meId;
            const ring = t.side === "party" ? PARTY : FOE;
            const cx = t.x * S + S / 2, cy = t.y * S + S / 2;
            const initials = t.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
            const isTarget = t.id === targetId;
            const clickable = !disabled && t.side === "foe" && !t.out && !!props.onPickTarget;
            return (
              <g key={t.id} opacity={t.out ? 0.45 : 1} style={{ cursor: clickable ? "pointer" : "default" }}
                onClick={clickable ? () => props.onPickTarget!(t.id) : undefined}>
                <title>{`${t.name}${t.out ? " (out of the fight)" : ""}`}</title>
                {isTarget && <circle cx={cx} cy={cy} r={S * 0.48} fill="none" stroke={FOE} strokeWidth={2.5} strokeDasharray="5 3" />}
                <circle cx={cx} cy={cy} r={S * 0.36} fill="#f4ebd6" stroke={ring} strokeWidth={3} />
                {isMe && <circle cx={cx} cy={cy} r={S * 0.44} fill="none" stroke={INK} strokeWidth={1.6} />}
                <text x={cx} y={cy + 5} textAnchor="middle" fontFamily="Cinzel, serif" fontWeight={700} fontSize={14} fill={ring}>{initials}</text>
                {t.out && <path d={`M${cx - 9},${cy - 9} L${cx + 9},${cy + 9} M${cx + 9},${cy - 9} L${cx - 9},${cy + 9}`} stroke={INK} strokeWidth={2} />}
              </g>
            );
          })}
          </g>

          {/* standing scenery and figurines (tabletop) */}
          {table && <Upright g={g} meId={meId} targetId={targetId} onPickTarget={props.onPickTarget} disabled={disabled} />}
        </svg>
      </div>
      <MapLegend preview={preview} hasDestination={!!destination} targetName={targetId ? tokenById(g, targetId)?.name : undefined} />
    </div>
  );
}

export function MapLegend({ preview, hasDestination, targetName }: { preview: MovePreview; hasDestination: boolean; targetName?: string }) {
  const lines: { text: string; tone: "ok" | "warn" | "bad" | "plain" }[] = [];
  if (hasDestination) {
    if (!preview.ok) lines.push({ text: preview.error ?? "You can't move there.", tone: "bad" });
    else lines.push({ text: `Move ${preview.costFt} ft. ${preview.leftFt} ft left after.`, tone: "plain" });
  } else {
    lines.push({ text: `Click a square to move (you have ${preview.leftFt} ft). Click a foe to target it.`, tone: "plain" });
  }
  if (preview.provokers.length) {
    lines.push({ text: `Leaving ${preview.provokers.join(" and ")}'s reach provokes an opportunity attack. Disengage first to avoid it.`, tone: "warn" });
  }
  const a = preview.attack;
  if (a && targetName) {
    if (!a.ok) lines.push({ text: a.error ?? `You can't reach ${targetName} from there.`, tone: "bad" });
    else {
      const extra = [
        ...a.disadvantage.map((d) => `disadvantage: ${d}`),
        ...(a.coverAC ? [`${targetName} has half cover${a.coverFrom ? ` behind ${a.coverFrom}` : ""} (+${a.coverAC} AC)`] : []),
      ];
      lines.push({ text: `${targetName} is ${a.distanceFt} ft away: you can attack${extra.length ? `, ${extra.join("; ")}` : ""}.`, tone: extra.length ? "warn" : "ok" });
    }
  }
  const tone = { ok: "text-emerald-300", warn: "text-amber-300", bad: "text-red-300", plain: "text-slate-300" };
  return (
    <div className="text-[11px] leading-snug space-y-0.5" data-testid="battle-map-preview">
      {lines.map((l, i) => <p key={i} className={tone[l.tone]}>{l.text}</p>)}
      <p className="text-slate-500">Each square is {SQUARE_FT} ft. Shaded blue: where you can walk. Shaded rust: foes' reach. Walls block the way; pillars and trees give cover. Dotted: difficult terrain (double cost).</p>
    </div>
  );
}

export default BattleMap;

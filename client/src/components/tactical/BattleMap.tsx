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
import { useMemo } from "react";
import {
  type Cell, type RangeBand, type TacticalGrid, type Template, SQUARE_FT, activeTokens, applyMove, attackGeometry, cloneGrid,
  key, movementBudget, planMove, reachableCells, templateCells, tokenById, withinReach,
} from "@shared/rules/grid";

const INK = "#3b2a17";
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

function Terrain({ g }: { g: TacticalGrid }) {
  const out: JSX.Element[] = [];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const t = g.terrain[y][x];
      const cx = x * S + S / 2, cy = y * S + S / 2;
      if (t === "#") {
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

  const W = g.w * S, H = g.h * S;
  const clickCell = (c: Cell) => {
    if (disabled || !props.onPickDestination) return;
    if (destination && destination.x === c.x && destination.y === c.y) props.onPickDestination(null);
    else props.onPickDestination(c);
  };

  return (
    <div className="space-y-1.5" data-testid="battle-map">
      <div className="rounded-lg overflow-hidden border-[3px] border-[#5a3e22] shadow-[inset_0_0_30px_rgba(60,35,10,0.5)] bg-[#e9dbb5]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img"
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
          <rect width={W} height={H} fill={g.theme === "wilds" ? "#e4dbb0" : "#ecdfbd"} />
          <rect width={W} height={H} filter="url(#bm-paper)" />

          {/* reach of the foes, where you can walk, an area spell */}
          {Array.from(threat).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`th${k}`} x={x * S} y={y * S} width={S} height={S} fill={FOE} opacity={0.12} />; })}
          {!disabled && Array.from(reachable).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`r${k}`} x={x * S + 1} y={y * S + 1} width={S - 2} height={S - 2} fill={PARTY} opacity={0.2} />; })}
          {areaCells && Array.from(areaCells).map((k) => { const [x, y] = k.split(",").map(Number); return <rect key={`a${k}`} x={x * S} y={y * S} width={S} height={S} fill="#d97a3a" opacity={0.28} stroke="#9a3f17" strokeWidth={1} strokeDasharray="4 3" />; })}

          <g filter="url(#bm-wobble)">
            <Terrain g={g} />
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

          {/* tokens */}
          {g.tokens.map((t) => {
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
        </svg>
      </div>
      <MapLegend preview={preview} hasDestination={!!destination} targetName={targetId ? tokenById(g, targetId)?.name : undefined} />
    </div>
  );
}

function MapLegend({ preview, hasDestination, targetName }: { preview: MovePreview; hasDestination: boolean; targetName?: string }) {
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
      <p className="text-slate-500">Each square is {SQUARE_FT} ft. Shaded blue: where you can walk. Shaded rust: foes' reach. Hatched: walls. Dotted: difficult terrain (double cost).</p>
    </div>
  );
}

export default BattleMap;

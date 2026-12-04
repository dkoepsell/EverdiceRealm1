/**
 * Draws a pixel Drawing (engine.ts) as one SVG: shapes, a darkness layer with
 * light pools cut out of it, warm glows, pixel-font text, a faint scanline,
 * and invisible click regions on top.
 */
import { useEffect, useId, useState } from "react";
import type { Drawing } from "./engine";

let fontAdded = false;
/** The pixel font, loaded only for players who use the expansion. */
export function usePixelFont() {
  useEffect(() => {
    if (fontAdded || typeof document === "undefined") return;
    fontAdded = true;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap";
    document.head.appendChild(l);
  }, []);
}

export const PIXEL_FONT = "'Press Start 2P', ui-monospace, monospace";

type Hover = { label: string; sub?: string; box: [number, number, number, number] };

function bounds(points: [number, number][]): [number, number, number, number] {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Click targets on the ground (squares, hexes, districts) sit under the hover labels; the rest sit above. */
const GROUND = /^(c|h|d):/;

export function PixelSvg({ d, onHit, hitLabel, className }: {
  d: Drawing;
  onHit?: (id: string) => void;
  /** Label for each click region, shown on hover and read by screen readers. */
  hitLabel?: (id: string) => string;
  className?: string;
}) {
  usePixelFont();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hover, setHover] = useState<Hover | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const hits = onHit ? d.hits : [];
  const hitIds = new Set(hits.map((h) => h.id));
  // A label that forwards to a figure's own click target stands in for it (so the card shows the label).
  const covered = new Set(d.tips.map((t) => t.forward).filter((f): f is string => !!f && !GROUND.test(f) && hitIds.has(f)));
  const fs = Math.max(11, Math.round(d.w / 75));

  const hitEl = (h: Drawing["hits"][number]) => {
    const label = hitLabel?.(h.id) ?? h.id;
    // Squares are everywhere on a battle map: no card for those, just the highlight.
    const show = () => { setHoverId(h.id); setHover(/^c:/.test(h.id) ? null : { label, box: bounds(h.points) }); };
    const hide = () => { setHoverId((x) => (x === h.id ? null : x)); setHover(null); };
    return (
      <polygon key={h.id} points={h.points.map((p) => p.join(",")).join(" ")}
        fill={hoverId === h.id ? "rgba(255,255,255,0.18)" : "transparent"} stroke={hoverId === h.id ? "#ffffff" : "none"} strokeWidth={2}
        style={{ cursor: "pointer" }} role="button" tabIndex={/^c:/.test(h.id) ? -1 : 0} aria-label={label}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
        onClick={() => onHit!(h.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onHit!(h.id); } }} />
    );
  };

  // The hover card, kept inside the picture.
  let card: JSX.Element | null = null;
  if (hover) {
    const lw = Math.max(hover.label.length * fs * 0.84, (hover.sub?.length ?? 0) * fs * 0.56) + fs * 1.6;
    const lh = hover.sub ? fs * 3.4 : fs * 2.2;
    const [x0, y0, x1] = hover.box;
    const cx = Math.min(Math.max((x0 + x1) / 2, lw / 2 + 4), d.w - lw / 2 - 4);
    const top = y0 - lh - 8 > 4 ? y0 - lh - 8 : hover.box[3] + 8;
    card = (
      <g pointerEvents="none" data-testid="pixel-hover">
        <rect x={cx - lw / 2 + 4} y={top + 4} width={lw} height={lh} fill="#000" />
        <rect x={cx - lw / 2} y={top} width={lw} height={lh} fill="#222034" stroke="#ffffff" strokeWidth={3} />
        <text x={cx} y={top + fs * 1.45} textAnchor="middle" fontFamily={PIXEL_FONT} fontSize={fs * 0.82} fill="#fbf236">{hover.label}</text>
        {hover.sub && <text x={cx} y={top + fs * 2.7} textAnchor="middle" fontFamily="Inter, ui-sans-serif, sans-serif" fontSize={fs * 0.95} fill="#ffffff">{hover.sub}</text>}
      </g>
    );
  }

  return (
    <svg viewBox={`0 0 ${d.w} ${d.h}`} className={className ?? "block h-auto w-full select-none"} role="img" aria-label={d.alt}
      shapeRendering="crispEdges" style={{ background: d.bg }}>
      <defs>
        <radialGradient id={`h${uid}`}><stop offset="0" stopColor="#000" /><stop offset="0.55" stopColor="#000" /><stop offset="1" stopColor="#fff" /></radialGradient>
        <radialGradient id={`w${uid}`}><stop offset="0" stopColor="#ffb84a" stopOpacity={0.5} /><stop offset="1" stopColor="#ffb84a" stopOpacity={0} /></radialGradient>
        <mask id={`m${uid}`} maskUnits="userSpaceOnUse" x={0} y={0} width={d.w} height={d.h}>
          <rect width={d.w} height={d.h} fill="#fff" />
          {d.lights.map((l, i) => <ellipse key={i} cx={l.x} cy={l.y} rx={l.rx} ry={l.ry} fill={`url(#h${uid})`} />)}
        </mask>
        <pattern id={`s${uid}`} width={4} height={4} patternUnits="userSpaceOnUse"><rect width={4} height={2} fill="#000" /></pattern>
      </defs>
      {d.shapes.map((s, i) => <path key={i} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} opacity={s.op} />)}
      {d.darkness > 0 && <rect width={d.w} height={d.h} fill={d.darkColor} opacity={d.darkness} mask={`url(#m${uid})`} pointerEvents="none" />}
      {d.lights.map((l, i) => <ellipse key={`g${i}`} cx={l.x} cy={l.y} rx={l.gx} ry={l.gy} fill={`url(#w${uid})`} pointerEvents="none" />)}
      {d.texts.map((t, i) => (
        <text key={`t${i}`} x={t.x} y={t.y} textAnchor="middle" fontFamily={PIXEL_FONT} fontSize={t.size} fill={t.fill}
          stroke="#1b1a2a" strokeWidth={4} paintOrder="stroke" pointerEvents="none">{t.t}</text>
      ))}
      <rect width={d.w} height={d.h} fill={`url(#s${uid})`} opacity={0.06} pointerEvents="none" />
      {hits.filter((h) => GROUND.test(h.id)).map(hitEl)}
      {d.tips.map((t, i) => {
        const fwd = t.forward && hitIds.has(t.forward) ? t.forward : null;
        const show = () => { setHover({ label: t.label, sub: t.sub, box: bounds(t.points) }); if (fwd) setHoverId(fwd); };
        const hide = () => { setHover(null); if (fwd) setHoverId((x) => (x === fwd ? null : x)); };
        return (
          <polygon key={`tip${i}`} points={t.points.map((p) => p.join(",")).join(" ")}
            fill={fwd && covered.has(fwd) && hoverId === fwd ? "rgba(255,255,255,0.18)" : "transparent"}
            style={{ cursor: fwd ? "pointer" : "help" }} aria-label={t.sub ? `${t.label}: ${t.sub}` : t.label}
            role={fwd && covered.has(fwd) ? "button" : undefined} tabIndex={fwd && covered.has(fwd) ? 0 : undefined}
            onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={fwd ? () => onHit!(fwd) : undefined}
            onKeyDown={fwd ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onHit!(fwd); } } : undefined}>
            <title>{t.sub ? `${t.label}: ${t.sub}` : t.label}</title>
          </polygon>
        );
      })}
      {hits.filter((h) => !GROUND.test(h.id) && !covered.has(h.id)).map(hitEl)}
      {card}
    </svg>
  );
}

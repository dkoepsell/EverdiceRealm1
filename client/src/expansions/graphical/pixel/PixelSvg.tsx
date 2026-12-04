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

export function PixelSvg({ d, onHit, hitLabel, className }: {
  d: Drawing;
  onHit?: (id: string) => void;
  /** Accessible name for each click region. */
  hitLabel?: (id: string) => string;
  className?: string;
}) {
  usePixelFont();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hover, setHover] = useState<string | null>(null);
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
      {onHit && d.hits.map((h) => (
        <polygon key={h.id} points={h.points.map((p) => p.join(",")).join(" ")}
          fill={hover === h.id ? "rgba(255,255,255,0.18)" : "transparent"} stroke={hover === h.id ? "#ffffff" : "none"} strokeWidth={2}
          style={{ cursor: "pointer" }} role="button" tabIndex={h.id.startsWith("c:") ? -1 : 0} aria-label={hitLabel?.(h.id) ?? h.id}
          onMouseEnter={() => setHover(h.id)} onMouseLeave={() => setHover((x) => (x === h.id ? null : x))}
          onClick={() => onHit(h.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onHit(h.id); } }} />
      ))}
    </svg>
  );
}

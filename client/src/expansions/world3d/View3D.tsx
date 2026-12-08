/**
 * Everdice 3D: a turnable 3D view of one Scene3D, with hover labels, a compass,
 * name plates in fights, and clicks passed back as the screen's own hit ids.
 * Drag to turn, ctrl/⌘ + scroll or the buttons to zoom (plain scrolling still
 * scrolls the page), arrow keys to turn when it has focus.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Renderer3D, type PickInfo } from "./renderer";
import type { Scene3D } from "./model";

export interface View3DProps {
  scene: Scene3D;
  onHit?: (id: string) => void;
  /** A label for a click target that has none of its own. */
  hitLabel?: (id: string) => string;
  height?: number;
}

export function View3D({ scene, onHit, hitLabel, height = 440 }: View3DProps) {
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), plates = useRef<HTMLDivElement>(null), compass = useRef<HTMLDivElement>(null);
  const r = useRef<Renderer3D | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; info: PickInfo } | null>(null);
  const onHitRef = useRef(onHit); onHitRef.current = onHit;
  const sceneRef = useRef(scene); sceneRef.current = scene;

  // Make the renderer once; draw while on screen.
  useEffect(() => {
    const c = canvas.current!, w = wrap.current!;
    const R = new Renderer3D(c); r.current = R;
    R.setScene(sceneRef.current);
    const size = () => R.resize(w.clientWidth, w.clientHeight);
    const ro = new ResizeObserver(size); ro.observe(w); size();
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting)); io.observe(w);
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!visible || document.hidden) return;
      R.frame(dt);
      if (compass.current) compass.current.style.transform = `rotate(${R.northAngle()}deg)`;
      if (plates.current) {
        const s = sceneRef.current;
        plates.current.innerHTML = s.plates ? R.plates(w.clientWidth, w.clientHeight).filter((p) => p.visible && !p.out).map((p) =>
          `<div style="position:absolute;left:${p.x}px;top:${p.y}px;transform:translate(-50%,-100%);font:600 11px Inter,sans-serif;color:${p.side === "foe" ? "#ffb0a8" : "#fff"};text-shadow:0 1px 2px #000,0 0 2px #000;white-space:nowrap;text-align:center">${esc(p.name)}${p.hpPct != null ? `<i style="display:block;width:38px;height:4px;margin:2px auto 0;background:#3a1a1a;border:1px solid #000"><b style="display:block;height:100%;width:${Math.max(0, Math.min(1, p.hpPct)) * 100}%;background:${p.side === "foe" ? "#d9534a" : "#6abe30"}"></b></i>` : ""}</div>`).join("") : "";
      }
    };
    raf = requestAnimationFrame(loop);
    // ctrl/⌘ + scroll zooms; plain scrolling still scrolls the page.
    const wheel = (e: WheelEvent) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); R.dist = Math.max(5, Math.min(30, R.dist * (e.deltaY > 0 ? 1.12 : 0.89))); };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); c.removeEventListener("wheel", wheel); R.dispose(); r.current = null; };
  }, []);

  useEffect(() => { r.current?.setScene(scene); }, [scene]);

  // Pointer: drag to turn, click to act, hover for labels.
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number; moved: boolean } | null>(null);
  const ndc = (e: { clientX: number; clientY: number }) => { const b = canvas.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1, e.clientX - b.left, e.clientY - b.top] as const; };
  const onDown = (e: React.PointerEvent) => { const R = r.current; if (!R) return; drag.current = { x: e.clientX, y: e.clientY, yaw: R.yaw, pitch: R.pitch, moved: false }; (e.target as Element).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => {
    const R = r.current; if (!R) return;
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
      if (d.moved) { R.yaw = d.yaw - dx * 0.008; R.pitch = Math.max(0.35, Math.min(1.4, d.pitch + dy * 0.006)); setTip(null); return; }
    }
    const [nx, ny, px, py] = ndc(e);
    const info = R.pick(nx, ny);
    if (info && (info.label || (info.hit && hitLabel))) setTip({ x: px, y: py, info }); else setTip(null);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved || !r.current) return;
    const [nx, ny] = ndc(e);
    const info = r.current.pick(nx, ny);
    if (info?.hit) onHitRef.current?.(info.hit);
  };
  const zoom = (k: number) => { const R = r.current; if (R) R.dist = Math.max(5, Math.min(30, R.dist * k)); };
  const turn = (a: number) => { const R = r.current; if (R) R.yaw += a; };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") { turn(0.2); e.preventDefault(); } else if (e.key === "ArrowRight") { turn(-0.2); e.preventDefault(); }
    else if (e.key === "+" || e.key === "=") zoom(0.89); else if (e.key === "-") zoom(1.12);
  };

  const label = tip ? (tip.info.label ?? (tip.info.hit ? hitLabel?.(tip.info.hit) : "")) : "";
  const sub = tip?.info.sub;
  // What a click would do, when the screen names it and the label doesn't already say it.
  const action = tip?.info.label && tip.info.hit && hitLabel && !/^Move to square/.test(hitLabel(tip.info.hit)) ? hitLabel(tip.info.hit) : null;
  return (
    <div ref={wrap} className="relative w-full select-none overflow-hidden" style={{ height }} data-testid="view3d">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full outline-none" style={{ cursor: tip?.info.hit ? "pointer" : "grab", touchAction: "none" }}
        tabIndex={0} role="img" aria-label={scene.alt}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => setTip(null)} onKeyDown={onKey} />
      <div ref={plates} className="pointer-events-none absolute inset-0" />
      {tip && label && (
        <div className="pointer-events-none absolute z-10 max-w-[260px] rounded border border-amber-400/80 bg-stone-950/95 px-2 py-1 text-xs text-stone-100 shadow-lg"
          style={{ left: Math.min(tip.x + 14, (wrap.current?.clientWidth ?? 400) - 200), top: tip.y + 14 }}>
          <b className="text-amber-300">{label}</b>{sub && sub !== label ? <div>{sub}</div> : null}{action && action !== sub ? <div className="text-amber-200/90">{action}</div> : null}
        </div>
      )}
      <div className="absolute right-2 top-2 flex flex-col items-center gap-1">
        <div className="grid h-11 w-11 place-items-center rounded-full border-2 border-amber-400 bg-stone-950/85" title="North" aria-label="Compass">
          <div ref={compass} className="flex flex-col items-center leading-none"><span className="text-[11px] font-bold text-amber-300">N</span><span className="h-3 w-1 bg-red-500" /><span className="h-3 w-1 bg-stone-300" /></div>
        </div>
        <Ctl onClick={() => zoom(0.89)} label="Zoom in">+</Ctl>
        <Ctl onClick={() => zoom(1.12)} label="Zoom out">−</Ctl>
        <Ctl onClick={() => turn(0.4)} label="Turn left">⟲</Ctl>
        <Ctl onClick={() => turn(-0.4)} label="Turn right">⟳</Ctl>
      </div>
    </div>
  );
}

function Ctl({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className="grid h-8 w-8 place-items-center rounded border border-amber-400/70 bg-stone-950/85 text-sm text-amber-200 hover:bg-stone-800">{children}</button>;
}

/** The frame every 3D view sits in. */
export function Frame3D({ title, right, children }: { title?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-md border-2 border-amber-500/70 bg-stone-950 shadow-lg">
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/40 bg-stone-900 px-3 py-1.5 text-sm text-stone-200">
          <span className="truncate font-semibold text-amber-200">{title}</span>
          <span className="shrink-0 text-xs text-stone-400">{right}</span>
        </div>
      )}
      {children}
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

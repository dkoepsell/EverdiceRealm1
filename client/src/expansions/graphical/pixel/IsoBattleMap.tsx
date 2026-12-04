/**
 * The Graphical expansion's battle map. Same props as the classic BattleMap
 * and the same rules underneath: where you can walk, the foes' reach, the
 * planned path and area templates all come from shared/rules/grid.ts, and a
 * click does exactly what a click on the classic map does.
 */
import { useMemo } from "react";
import { type Cell, activeTokens, cloneGrid, key, planMove, reachableCells, templateCells, tokenById, withinReach } from "@shared/rules/grid";
import { MapLegend, previewTurn, type BattleMapProps } from "@/components/tactical/BattleMap";
import { buildBattle } from "./battle";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";

export default function IsoBattleMap(props: BattleMapProps) {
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
  const plan = useMemo(() => (destination ? planMove(sim, meId, destination) : null), [sim, meId, destination]);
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
  const area = useMemo(() => (props.area && standAt ? new Set(templateCells(g, props.area(standAt)).map(key)) : null), [g, props.area, standAt]);

  const clickable = !disabled && (!!props.onPickDestination || !!props.onPickTarget);
  const drawing = useMemo(() => buildBattle(g, {
    meId, targetId, reachable: disabled ? undefined : reachable, threat, area, path: plan?.path ?? [], pathOk: plan?.ok, destination, clickable,
  }), [g, meId, targetId, reachable, threat, area, plan, destination, clickable, disabled]);

  const onHit = (id: string) => {
    if (disabled) return;
    if (id.startsWith("t:")) { props.onPickTarget?.(id.slice(2)); return; }
    if (id.startsWith("c:") && props.onPickDestination) {
      const [x, y] = id.slice(2).split(",").map(Number);
      const c: Cell = { x, y };
      // A foe standing there: target it rather than walk into it.
      const foe = g.tokens.find((t) => t.side === "foe" && !t.out && t.x === x && t.y === y);
      if (foe && props.onPickTarget) { props.onPickTarget(foe.id); return; }
      if (destination && destination.x === x && destination.y === y) props.onPickDestination(null);
      else props.onPickDestination(c);
    }
  };
  const label = (id: string) => {
    if (id.startsWith("t:")) return `Target ${tokenById(g, id.slice(2))?.name ?? "foe"}`;
    return `Move to square ${id.slice(2)}`;
  };

  return (
    <div className="space-y-1.5" data-testid="battle-map-pixel">
      <PixelFrame>
        <PixelSvg d={drawing} onHit={clickable ? onHit : undefined} hitLabel={label} />
      </PixelFrame>
      <MapLegend preview={preview} hasDestination={!!destination} targetName={targetId ? tokenById(g, targetId)?.name : undefined} />
    </div>
  );
}

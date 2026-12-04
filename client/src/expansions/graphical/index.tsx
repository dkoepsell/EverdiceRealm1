/**
 * Everdice Graphical: an expansion that redraws the game as isometric pixel
 * art. It is an overlay only. Core screens render these slots where the
 * classic view would go; each slot renders the classic view (or nothing) unless
 * the player has the expansion and has it switched on. The pixel code is
 * lazy-loaded, so players without it never download it, and if it ever throws
 * the slot falls back to the classic view.
 */
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from "react";
import { BattleMap, type BattleMapProps } from "@/components/tactical/BattleMap";
import { WanderHexMap } from "@/components/wander/WanderHexMap";
import { SettlementMap } from "@/components/wander/SettlementMap";
import type { CampaignSceneProps } from "./pixel/IsoCampaignScene";
import type { DelveRoomProps } from "./pixel/IsoDelveRoom";
import type { DelveRoomNode } from "./pixel/delve";
import type { WorldClock } from "./pixel/engine";

export { useExpansion } from "./access";
import { useExpansion } from "./access";

// ── safety: never let the overlay take a screen down ────────────────────────

class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error("[Everdice Graphical] fell back to the classic view:", e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function Overlay({ on, classic, children }: { on: boolean; classic: ReactNode; children: ReactNode }) {
  if (!on) return <>{classic}</>;
  return (
    <Fallback fallback={classic}>
      <Suspense fallback={classic}>{children}</Suspense>
    </Fallback>
  );
}

const IsoBattleMap = lazy(() => import("./pixel/IsoBattleMap"));
const IsoWanderMap = lazy(() => import("./pixel/IsoWanderMap"));
const IsoSettlementMap = lazy(() => import("./pixel/IsoSettlementMap"));
const IsoCampaignScene = lazy(() => import("./pixel/IsoCampaignScene"));
const IsoDelveRoom = lazy(() => import("./pixel/IsoDelveRoom"));

// ── slots used by core screens ──────────────────────────────────────────────

/** The battle map: pixel version when the expansion is on, else the classic map. */
export function GraphicalBattleMap(props: BattleMapProps) {
  const { on } = useExpansion();
  return <Overlay on={on} classic={<BattleMap {...props} />}><IsoBattleMap {...props} /></Overlay>;
}

/** The Wander map: pixel hexes when on, else the classic parchment map. */
export function GraphicalWanderMap(props: ComponentProps<typeof WanderHexMap> & { heroClass?: string | null; clock?: WorldClock | null }) {
  const { on } = useExpansion();
  const { heroClass: _h, clock: _c, ...classicProps } = props;
  return <Overlay on={on} classic={<WanderHexMap {...classicProps} />}><IsoWanderMap {...props} /></Overlay>;
}

/** A town's districts on a Wander journey: pixel districts when on, else the classic map. */
export function GraphicalSettlementMap(props: ComponentProps<typeof SettlementMap> & { heroClass?: string | null; clock?: WorldClock | null }) {
  const { on } = useExpansion();
  const { heroClass: _h, clock: _c, ...classicProps } = props;
  return <Overlay on={on} classic={<SettlementMap {...classicProps} />}><IsoSettlementMap {...props} /></Overlay>;
}

/** A pixel backdrop for the campaign scene. Nothing at all in the classic view. */
export function GraphicalCampaignScene(props: CampaignSceneProps) {
  const { on } = useExpansion();
  return <Overlay on={on} classic={null}><IsoCampaignScene {...props} /></Overlay>;
}

/** The Delve room you're in. Nothing at all in the classic view. */
export function GraphicalDelveRoom<N extends DelveRoomNode & { adjacentNodes: string[] }>(props: DelveRoomProps<N>) {
  const { on } = useExpansion();
  return <Overlay on={on} classic={null}><IsoDelveRoom {...(props as any)} /></Overlay>;
}

export { GraphicalSwitch, GraphicalMenuItem, ExpansionsCard } from "./controls";

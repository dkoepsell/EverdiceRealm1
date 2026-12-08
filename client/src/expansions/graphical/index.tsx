/**
 * Expansion slots. Core screens render these where the classic view would go.
 * Each slot picks one look for this player: Everdice 3D if they have it on and
 * their device can draw 3D, else Everdice Graphical (pixel art) if they have
 * that on, else the classic view. Every look reads the same game data and
 * calls the same handlers; none of them changes a rule. The expansion code is
 * lazy-loaded, so players without it never download it, and if a look ever
 * throws, the slot falls back to the next one down.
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
import { canUse3D } from "../world3d/support";

type Look = "3d" | "pixel" | "classic";
/** Which look this player gets, by the expansions they have switched on. */
export function useLook(): Look {
  const w = useExpansion("world3d"), g = useExpansion("graphical");
  if (w.on && canUse3D()) return "3d";
  return g.on ? "pixel" : "classic";
}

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

/** 3D, falling back to pixel, falling back to classic. */
function Layered({ look, three, pixel, classic }: { look: Look; three: ReactNode; pixel: ReactNode; classic: ReactNode }) {
  const pixelOn = useExpansion("graphical").on;
  if (look !== "3d") return <Overlay on={look === "pixel"} classic={classic}>{pixel}</Overlay>;
  // If 3D ever fails, show pixel art (if they have it on), else the classic view.
  return <Fallback fallback={<Overlay on={pixelOn} classic={classic}>{pixel}</Overlay>}><Suspense fallback={classic}>{three}</Suspense></Fallback>;
}

const IsoBattleMap = lazy(() => import("./pixel/IsoBattleMap"));
const IsoWanderMap = lazy(() => import("./pixel/IsoWanderMap"));
const IsoSettlementMap = lazy(() => import("./pixel/IsoSettlementMap"));
const IsoCampaignScene = lazy(() => import("./pixel/IsoCampaignScene"));
const IsoDelveRoom = lazy(() => import("./pixel/IsoDelveRoom"));
const Battle3D = lazy(() => import("../world3d/Battle3D"));
const Wander3D = lazy(() => import("../world3d/Wander3D"));
const Settlement3D = lazy(() => import("../world3d/Settlement3D"));
const Campaign3D = lazy(() => import("../world3d/Campaign3D"));
const Delve3D = lazy(() => import("../world3d/Delve3D"));

// ── slots used by core screens ──────────────────────────────────────────────

/** The battle map: pixel version when the expansion is on, else the classic map. */
export function GraphicalBattleMap(props: BattleMapProps) {
  return <Layered look={useLook()} three={<Battle3D {...props} />} pixel={<IsoBattleMap {...props} />} classic={<BattleMap {...props} />} />;
}

/** The Wander map: pixel hexes when on, else the classic parchment map. */
export function GraphicalWanderMap(props: ComponentProps<typeof WanderHexMap> & { heroClass?: string | null; clock?: WorldClock | null }) {
  const { heroClass: _h, clock: _c, ...classicProps } = props;
  return <Layered look={useLook()} three={<Wander3D {...props} />} pixel={<IsoWanderMap {...props} />} classic={<WanderHexMap {...classicProps} />} />;
}

/** A town's districts on a Wander journey: pixel districts when on, else the classic map. */
export function GraphicalSettlementMap(props: ComponentProps<typeof SettlementMap> & { heroClass?: string | null; clock?: WorldClock | null }) {
  const { heroClass: _h, clock: _c, ...classicProps } = props;
  return <Layered look={useLook()} three={<Settlement3D {...props} />} pixel={<IsoSettlementMap {...props} />} classic={<SettlementMap {...classicProps} />} />;
}

/** A pixel backdrop for the campaign scene. Nothing at all in the classic view. */
export function GraphicalCampaignScene(props: CampaignSceneProps) {
  return <Layered look={useLook()} three={<Campaign3D {...props} />} pixel={<IsoCampaignScene {...props} />} classic={null} />;
}

/** The Delve room you're in. Nothing at all in the classic view. */
export function GraphicalDelveRoom<N extends DelveRoomNode & { adjacentNodes: string[] }>(props: DelveRoomProps<N>) {
  return <Layered look={useLook()} three={<Delve3D {...(props as any)} />} pixel={<IsoDelveRoom {...(props as any)} />} classic={null} />;
}

export { GraphicalSwitch, GraphicalMenuItem, ExpansionsCard, ExpansionSwitch } from "./controls";

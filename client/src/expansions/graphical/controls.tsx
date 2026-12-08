/**
 * Each player's switches for the expansions they've been given (Everdice
 * Graphical, Everdice 3D), in the account menu and on the profile page.
 * If more than one is on, 3D is shown where the player's device can draw it.
 */
import { Box, Gamepad2, ScrollText } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { EXPANSIONS, EXPANSION_IDS, type ExpansionId } from "@shared/expansions";
import { useExpansion } from "./access";

const ICON: Record<ExpansionId, typeof Gamepad2> = { graphical: Gamepad2, world3d: Box };

export function ExpansionSwitch({ id = "graphical" as ExpansionId }: { id?: ExpansionId }) {
  const x = useExpansion(id);
  if (!x.granted) return null;
  const Icon = ICON[id];
  const btn = (v: boolean, label: string, I: typeof Gamepad2) => (
    <button type="button" aria-pressed={x.enabled === v} disabled={x.saving} onClick={() => x.setEnabled(v)}
      className={`flex items-center gap-1 px-2 py-1 text-xs ${x.enabled === v ? "bg-amber-200 text-stone-900" : "text-stone-300 hover:bg-stone-800"}`}
      data-testid={`${id}-${v ? "on" : "off"}`}>
      <I className="h-3.5 w-3.5" />{label}
    </button>
  );
  return (
    <div role="group" aria-label={`${EXPANSIONS[id].name}: on or off`} className="inline-flex overflow-hidden rounded border border-stone-600 bg-stone-900">
      {btn(false, "Off", ScrollText)}
      {btn(true, "On", Icon)}
    </div>
  );
}
/** Kept for the profile page and older callers. */
export const GraphicalSwitch = () => <ExpansionSwitch id="graphical" />;

function MenuItemFor({ id }: { id: ExpansionId }) {
  const x = useExpansion(id);
  if (!x.granted) return null;
  const Icon = ICON[id];
  return (
    <DropdownMenuItem onSelect={(e) => { e.preventDefault(); x.setEnabled(!x.enabled); }} className="flex cursor-pointer items-center" data-testid={`${id}-menu-toggle`}>
      <Icon className="mr-2 h-4 w-4" />
      {EXPANSIONS[id].name}: {x.enabled ? "on" : "off"}
    </DropdownMenuItem>
  );
}

/** One line per expansion the player has, in the account menu. */
export function GraphicalMenuItem() {
  return <>{EXPANSION_IDS.map((id) => <MenuItemFor key={id} id={id} />)}</>;
}

function Row({ id }: { id: ExpansionId }) {
  const x = useExpansion(id);
  if (!x.granted) return null;
  const info = EXPANSIONS[id];
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-md">
        <p className="font-semibold">{info.name}</p>
        <p className="text-sm text-muted-foreground">{info.blurb}</p>
      </div>
      <ExpansionSwitch id={id} />
    </div>
  );
}

export function ExpansionsCard() {
  const g = useExpansion("graphical"), w = useExpansion("world3d");
  if (!g.granted && !w.granted) return null;
  return (
    <Card data-testid="expansions-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Gamepad2 className="h-5 w-5" /> Expansions</CardTitle>
        <CardDescription>Optional packs you've been given. They change how the game looks, never how it plays. Only you see them; others at your table keep their own view.{g.granted && w.granted ? " With both on, you see 3D (pixel art if your device can't draw 3D)." : ""}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {EXPANSION_IDS.map((id) => <Row key={id} id={id} />)}
      </CardContent>
    </Card>
  );
}

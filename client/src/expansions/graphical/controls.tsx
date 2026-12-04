/**
 * The player's switch between the classic look and Everdice Graphical, in the
 * account menu and on the profile page. Shown only to players who have it.
 */
import { Gamepad2, ScrollText } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { EXPANSIONS } from "@shared/expansions";
import { useExpansion } from "./access";

export function GraphicalSwitch({ compact }: { compact?: boolean }) {
  const x = useExpansion();
  if (!x.granted) return null;
  const btn = (v: boolean, label: string, Icon: typeof Gamepad2) => (
    <button type="button" aria-pressed={x.enabled === v} disabled={x.saving} onClick={() => x.setEnabled(v)}
      className={`flex items-center gap-1 px-2 py-1 text-xs ${x.enabled === v ? "bg-amber-200 text-stone-900" : "text-stone-300 hover:bg-stone-800"}`}
      data-testid={`graphical-${v ? "on" : "off"}`}>
      <Icon className="h-3.5 w-3.5" />{label}
    </button>
  );
  return (
    <div role="group" aria-label="How the game looks" className={`inline-flex overflow-hidden rounded border border-stone-600 ${compact ? "" : "bg-stone-900"}`}>
      {btn(false, "Classic", ScrollText)}
      {btn(true, "Graphical", Gamepad2)}
    </div>
  );
}

/** One line in the account menu: flips the view without leaving the page. */
export function GraphicalMenuItem() {
  const x = useExpansion();
  if (!x.granted) return null;
  return (
    <DropdownMenuItem onSelect={(e) => { e.preventDefault(); x.setEnabled(!x.enabled); }} className="flex cursor-pointer items-center" data-testid="graphical-menu-toggle">
      <Gamepad2 className="mr-2 h-4 w-4" />
      {x.enabled ? "Graphical view: on" : "Graphical view: off"}
    </DropdownMenuItem>
  );
}

export function ExpansionsCard() {
  const x = useExpansion();
  if (!x.granted) return null;
  const info = EXPANSIONS.graphical;
  return (
    <Card data-testid="expansions-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Gamepad2 className="h-5 w-5" /> Expansions</CardTitle>
        <CardDescription>Optional packs you've been given. They change how the game looks, never how it plays.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-md">
            <p className="font-semibold">{info.name}</p>
            <p className="text-sm text-muted-foreground">{info.blurb}</p>
            <p className="mt-1 text-xs text-muted-foreground">Only you see it. Others at your table keep their own view.</p>
          </div>
          <GraphicalSwitch />
        </div>
      </CardContent>
    </Card>
  );
}

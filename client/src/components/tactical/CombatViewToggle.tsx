/**
 * Each player's own choice of how to see a tactical fight: the battle map, or
 * the text panel (theater of the mind, with the server stepping you into
 * reach automatically). The rules underneath are the same either way.
 * Remembered per browser.
 */
import { useEffect, useState } from "react";
import { Map as MapIcon, ScrollText } from "lucide-react";

export type CombatView = "map" | "text";
const KEY = "everdice.combatView";

function read(): CombatView {
  try {
    return window.localStorage.getItem(KEY) === "text" ? "text" : "map";
  } catch {
    return "map";
  }
}

export function useCombatView(): [CombatView, (v: CombatView) => void] {
  const [view, setView] = useState<CombatView>(read);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setView(read()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const set = (v: CombatView) => {
    setView(v);
    try { window.localStorage.setItem(KEY, v); } catch { /* private mode: keep it for this page */ }
  };
  return [view, set];
}

export function CombatViewToggle({ view, onChange }: { view: CombatView; onChange: (v: CombatView) => void }) {
  const btn = (v: CombatView, label: string, Icon: typeof MapIcon) => (
    <button type="button" aria-pressed={view === v} onClick={() => onChange(v)}
      className={`flex items-center gap-1 px-2 py-1 text-[11px] ${view === v ? "bg-amber-200 text-stone-900" : "text-stone-300 hover:bg-stone-800"}`}
      data-testid={`combat-view-${v}`}>
      <Icon className="h-3.5 w-3.5" />{label}
    </button>
  );
  return (
    <div role="group" aria-label="How to show this fight" className="inline-flex overflow-hidden rounded border border-stone-600">
      {btn("text", "Text", ScrollText)}
      {btn("map", "Battle map", MapIcon)}
    </div>
  );
}

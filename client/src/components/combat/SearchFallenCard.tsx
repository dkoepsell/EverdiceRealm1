/**
 * After a fight: "Search the fallen". Shows who's lying there (cut down or
 * surrendered), and one click has the character go through them. Their gear
 * is found outright; the Investigation roll (DC 12, rolled on the server)
 * decides whether hidden purses and trinkets turn up too.
 */
import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface Fallen { foes: Array<{ name: string; status?: string }>; searched: boolean; searchedBy?: string }
interface Result { roll: { description: string; success: boolean }; summary: string; items: string[]; gold: number; hidden: boolean }

export function SearchFallenCard({ campaignId, characterId, fallen, disabled, onSearched }: {
  campaignId: number;
  characterId?: number;
  fallen: Fallen | null | undefined;
  disabled?: boolean;
  onSearched?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!fallen?.foes?.length) return null;
  if (fallen.searched && !result) return null;

  const names = fallen.foes.map((f) => (f.status === "surrendered" ? `${f.name} (surrendered)` : f.name));

  async function search() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest("POST", `/api/campaigns/${campaignId}/search-fallen`, { characterId });
      const body = (await res.json()) as Result;
      setResult(body);
      queryClient.invalidateQueries({ queryKey: ["/api/characters"] });
      onSearched?.();
    } catch (e) {
      setError((e as Error)?.message?.replace(/^\d+:\s*/, "") || "Couldn't search them.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-3 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3 text-sm text-amber-100" data-testid="search-fallen">
      {!result ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold flex items-center gap-2"><Search className="h-4 w-4" aria-hidden="true" />Search the fallen</p>
            <p className="text-xs text-amber-200/80 mt-0.5">{names.join(", ")}. Gear is yours for the taking; an Investigation check (DC 12) finds what's hidden.</p>
          </div>
          <Button size="sm" className="bg-amber-600 hover:bg-amber-500 text-stone-950" disabled={busy || disabled} onClick={search} data-testid="search-fallen-button">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
          </Button>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-semibold flex items-center gap-2"><Search className="h-4 w-4" aria-hidden="true" />You search the fallen</p>
          <p className="text-xs text-amber-200/80">Investigation: {result.roll.description}. {result.roll.success ? "You find what they hid." : "You take what's in plain sight."}</p>
          <p>{result.summary}</p>
          {(result.items.length > 0 || result.gold > 0) && (
            <p className="text-xs text-emerald-300">Added to your pack: {[...result.items, ...(result.gold ? [`${result.gold} gp`] : [])].join(", ")}.</p>
          )}
        </div>
      )}
      {error && <p className="text-xs text-red-300 mt-1">{error}</p>}
    </div>
  );
}

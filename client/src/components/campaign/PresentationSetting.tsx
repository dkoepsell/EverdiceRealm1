/**
 * "How should fights be shown?" Text (theater of the mind) or Tactical (a
 * battle map with movement, reach, opportunity attacks, range, cover and area
 * spells resolved by position). Saves straight away to the campaign's
 * engagement_flags as `tacticalGrid`; the next fight uses it. Each player can
 * still switch their own view of a tactical fight between the map and text.
 */
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { resolveFlags } from "@shared/engagementFlags";

const MODES = [
  { id: "text", label: "Text", description: "Theater of the mind. Narration, dice and your imagination; enemies are engaged, near or far." },
  { id: "tactical", label: "Tactical", description: "Fights move onto an inked battle map: 5-ft squares, movement, reach, opportunity attacks, range, cover and spell areas." },
] as const;
type Mode = (typeof MODES)[number]["id"];

export function PresentationSetting({ campaign }: { campaign: { id: number; engagementFlags?: unknown } }) {
  const { toast } = useToast();
  const current = (): Mode => (resolveFlags(campaign as any).tacticalGrid ? "tactical" : "text");
  const [mode, setMode] = useState<Mode>(current);
  useEffect(() => setMode(current()), [campaign.id, (campaign as any).engagementFlags]);

  const save = useMutation({
    mutationFn: async (next: Mode) => {
      const res = await apiRequest("PATCH", `/api/campaigns/${campaign.id}/engagement-flags`, { tacticalGrid: next === "tactical" });
      return res.json();
    },
    onSuccess: (_data, next) => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaign.id}`] });
      toast({ title: `Fights: ${next === "tactical" ? "Tactical" : "Text"}`, description: "Takes effect from the next fight." });
    },
    onError: (err: any) => {
      setMode(current());
      toast({ title: "Couldn't change how fights are shown", description: String(err?.message ?? "Only the campaign's owner can change this."), variant: "destructive" });
    },
  });

  return (
    <fieldset className="space-y-2" data-testid="presentation-setting">
      <legend className="text-sm font-semibold" style={{ color: "#0f172a" }}>
        How should fights be shown?
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {MODES.map((m) => {
          const on = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              disabled={save.isPending}
              onClick={() => {
                if (on) return;
                setMode(m.id);
                save.mutate(m.id);
              }}
              className={`text-left rounded-lg border-2 p-3 min-h-[44px] transition-colors ${
                on
                  ? "border-amber-600 bg-amber-50 dark:bg-amber-900/30"
                  : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-amber-400"
              }`}
              data-testid={`presentation-${m.id}`}
            >
              <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                {m.label}
                {on && save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-300 mt-1">{m.description}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Campaign owner's switch for "It's your turn" alerts (engagement flag
 * `turnAlerts`). Only matters in turn-based campaigns with more than one
 * player. Each player picks email and/or Discord on their profile.
 */
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, BellRing } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { resolveFlags } from "@shared/engagementFlags";

export function TurnAlertsSetting({ campaign }: { campaign: { id: number; engagementFlags?: unknown; isTurnBased?: boolean | null } }) {
  const { toast } = useToast();
  const [on, setOn] = useState(resolveFlags(campaign as any).turnAlerts);
  useEffect(() => setOn(resolveFlags(campaign as any).turnAlerts), [campaign.id, (campaign as any).engagementFlags]);

  const save = useMutation({
    mutationFn: async (next: boolean) => (await apiRequest("PATCH", `/api/campaigns/${campaign.id}/engagement-flags`, { turnAlerts: next })).json(),
    onSuccess: (_d, next) => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaign.id}`] });
      toast({ title: next ? "Turn alerts on" : "Turn alerts off", description: next ? "Players who aren't online will hear when it's their turn." : "No more turn emails or Discord pings for this campaign." });
    },
    onError: (err: any) => {
      setOn(resolveFlags(campaign as any).turnAlerts);
      toast({ title: "Couldn't change turn alerts", description: String(err?.message ?? "Only the campaign's owner can change this."), variant: "destructive" });
    },
  });

  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-3" data-testid="turn-alerts-setting">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <BellRing className="h-4 w-4 text-amber-600" aria-hidden="true" />
          Tell players when it's their turn
          {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
          When the turn passes to someone who isn't online, they get an email and/or a mention in this campaign's Discord channel. Each player chooses which on their profile.
          {!campaign.isTurnBased && " Turn order is off right now, so nothing is sent until you turn it on."}
        </p>
      </div>
      <Switch
        checked={on}
        disabled={save.isPending}
        onCheckedChange={(v) => { setOn(v); save.mutate(v); }}
        aria-label="Tell players when it's their turn"
        data-testid="turn-alerts-switch"
      />
    </div>
  );
}

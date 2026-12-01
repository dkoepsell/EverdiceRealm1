/**
 * Each player's "It's your turn" channels: email, and a mention in the
 * campaign's Discord channel. They only fire in campaigns whose owner turned
 * turn alerts on, and never while you have the game open.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import { BellRing, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface Prefs { email: boolean; discord: boolean; hasEmail: boolean; emailConfigured: boolean; discordLinked: boolean }
const KEY = ["/api/user/turn-alerts"];

export function TurnAlertPrefsCard() {
  const { toast } = useToast();
  const { data } = useQuery<Prefs>({ queryKey: KEY });
  const save = useMutation({
    mutationFn: async (patch: Partial<Pick<Prefs, "email" | "discord">>) => (await apiRequest("PUT", "/api/user/turn-alerts", patch)).json(),
    onSuccess: (next: Prefs) => queryClient.setQueryData(KEY, next),
    onError: () => toast({ title: "Couldn't save", description: "Your turn alert settings didn't change.", variant: "destructive" }),
  });

  const row = (id: "email" | "discord", label: string, note: string | null) => (
    <div className="flex items-start justify-between gap-4 p-4 bg-muted/30 rounded-lg">
      <div>
        <Label htmlFor={`turn-alert-${id}`} className="font-medium">{label}</Label>
        {note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
      </div>
      <Switch id={`turn-alert-${id}`} checked={!!data?.[id]} disabled={!data || save.isPending}
        onCheckedChange={(v) => save.mutate({ [id]: v })} data-testid={`turn-alert-${id}`} />
    </div>
  );

  return (
    <Card data-testid="turn-alert-prefs">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="h-5 w-5" />
          Turn alerts
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        </CardTitle>
        <CardDescription>
          When it's your turn in a turn-based campaign and you aren't online. Only in campaigns whose owner turned these on.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {row("email", "Email me", !data ? null
          : !data.hasEmail ? "Add an email address to your account to get these."
          : !data.emailConfigured ? "Email isn't set up on this server yet, so none will be sent for now."
          : "At most one every half hour per campaign.")}
        {row("discord", "Mention me on Discord", !data ? null
          : !data.discordLinked ? "Sign in with Discord once to link your account. Only campaigns deployed to Discord can ping you."
          : "In the campaign's Discord channel, if it's deployed there.")}
      </CardContent>
    </Card>
  );
}

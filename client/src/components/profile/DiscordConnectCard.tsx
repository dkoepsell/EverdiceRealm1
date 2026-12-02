import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { SiDiscord } from "react-icons/si";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Redeems the code from `/everdice connect` so this account's character plays
 * when its owner taps a choice button in a linked Discord channel.
 */
export function DiscordConnectCard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const discordUsername = (user as any)?.discordUsername as string | null | undefined;

  const connect = useMutation({
    mutationFn: async (c: string) => {
      const res = await apiRequest("POST", "/api/user/discord/connect", { code: c });
      return res.json();
    },
    onSuccess: (data: { discordUsername: string }) => {
      setCode("");
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      toast({ title: "Discord connected", description: `Your taps as ${data.discordUsername} now play your character.` });
    },
    onError: (error: Error) => {
      toast({ title: "Couldn't connect Discord", description: error.message, variant: "destructive" });
    },
  });

  const disconnect = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/user/discord/disconnect");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      toast({ title: "Discord disconnected" });
    },
    onError: (error: Error) => {
      toast({ title: "Couldn't disconnect Discord", description: error.message, variant: "destructive" });
    },
  });

  return (
    <Card id="connect-discord">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SiDiscord className="h-5 w-5 text-[#5865F2]" />
          Connect Discord
        </CardTitle>
        <CardDescription>
          Connect your Discord account to play your character from a campaign's Discord channel.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {discordUsername ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">
              Connected as <span className="font-medium">{discordUsername}</span>.
            </p>
            <Button variant="outline" size="sm" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
              {disconnect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Disconnect"}
            </Button>
          </div>
        ) : (
          <>
            <ol className="text-sm text-muted-foreground list-decimal pl-5 space-y-1">
              <li>
                In Discord, type <code className="px-1 rounded bg-muted">/everdice connect</code>.
              </li>
              <li>The bot replies with a short code, valid for 10 minutes.</li>
              <li>Enter that code here.</li>
            </ol>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) connect.mutate(code.trim());
              }}
            >
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ABC123"
                maxLength={12}
                className="font-mono uppercase"
                aria-label="Discord connection code"
              />
              <Button type="submit" disabled={!code.trim() || connect.isPending}>
                {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Connect"}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}

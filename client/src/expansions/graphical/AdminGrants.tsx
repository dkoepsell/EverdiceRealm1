/** Admin page: give or take away Everdice Graphical, player by player. */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Gamepad2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { queryClient } from "@/lib/queryClient";
import type { ExpansionId, ExpansionInfo } from "@shared/expansions";

interface Holders { expansion: ExpansionInfo; holders: Array<{ userId: number; username: string; displayName?: string | null; grantedAt: string | null; enabled: boolean }> }
export function ExpansionGrantsPanel({ id = "graphical" }: { id?: ExpansionId }) {
  const KEY = [`/api/admin/expansions/${id}`];
  const { data, isLoading } = useQuery<Holders>({ queryKey: KEY });
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const grant = useMutation({
    mutationFn: async (body: { username?: string; userId?: number; granted: boolean }) => {
      const res = await fetch(`/api/admin/expansions/${id}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.message || "Couldn't save");
      return json;
    },
    onSuccess: () => { setName(""); setError(null); queryClient.invalidateQueries({ queryKey: KEY }); queryClient.invalidateQueries({ queryKey: ["/api/user/expansions"] }); },
    onError: (e: Error) => setError(e.message),
  });
  return (
    <Card data-testid={`expansion-grants-${id}`}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Gamepad2 className="h-5 w-5" /> {data?.expansion.name ?? id}</CardTitle>
        <CardDescription>{data?.expansion.blurb} Players you add here get an on/off switch for it in their account menu and on their profile. It starts switched on. Admins always have it, switched off until they turn it on.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) grant.mutate({ username: name.trim(), granted: true }); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Username, e.g. feando" className="max-w-xs" data-testid={`grant-username-${id}`} />
          <Button type="submit" disabled={!name.trim() || grant.isPending}>{grant.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Give it"}</Button>
        </form>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
          data?.holders.length ? (
            <ul className="divide-y divide-border rounded border border-border">
              {data.holders.map((h) => (
                <li key={h.userId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span><span className="font-medium">{h.username}</span>{h.displayName ? <span className="text-muted-foreground"> · {h.displayName}</span> : null}
                    <span className="ml-2 text-xs text-muted-foreground">{h.enabled ? "using it" : "switched off"}{h.grantedAt ? ` · since ${h.grantedAt.slice(0, 10)}` : ""}</span></span>
                  <Button size="sm" variant="ghost" onClick={() => grant.mutate({ userId: h.userId, granted: false })} disabled={grant.isPending} aria-label={`Take it away from ${h.username}`}>
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nobody has it yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

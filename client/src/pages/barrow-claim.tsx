/**
 * From The Barrow Mouth into Everdice (shared/barrow.ts). The mini-game leaves
 * its hand-off in this browser's storage; here the player makes an account if
 * they need one, confirms their hero's name, picks how the world looks (3D, as
 * in the barrow, or the classic text view), and lands in a starter campaign
 * that picks up in Millbrook with their companions.
 */
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Loader2, Swords, Box, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { BARROW_HEROES, barrowBackstory, cleanHeroName, heroMaxHp, parseHandoff, type BarrowHandoff } from "@shared/barrow";
import { canUse3D } from "@/expansions/world3d/support";

const HANDOFF = "everdice.barrowHandoff";

function readHandoff(): BarrowHandoff | null {
  try { return parseHandoff(JSON.parse(window.localStorage.getItem(HANDOFF) || "null")); } catch { return null; }
}

export default function BarrowClaimPage() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  const raw = useMemo(() => { try { return JSON.parse(window.localStorage.getItem(HANDOFF) || "null"); } catch { return null; } }, []);
  const handoff = useMemo(readHandoff, []);
  const [name, setName] = useState(handoff?.name ?? "");
  const has3d = useMemo(() => canUse3D(), []);
  const [look, setLook] = useState<"3d" | "classic">(has3d ? "3d" : "classic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { document.title = "Your hero goes on · Everdice"; }, []);

  if (!handoff) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="mb-3 font-fantasy text-3xl">No hero is waiting</h1>
        <p className="mb-6 text-muted-foreground">Play The Barrow Mouth first. When you're done, your hero can come into Everdice from there.</p>
        <Button asChild size="lg"><a href="/barrow/">Play The Barrow Mouth</a></Button>
      </div>
    );
  }

  const def = BARROW_HEROES[handoff.heroId];
  const companions = handoff.companions.map((c) => BARROW_HEROES[c].name);
  const next = encodeURIComponent("/barrow-claim");

  const begin = async () => {
    setBusy(true);
    setError(null);
    try {
      const finalName = cleanHeroName(name, def.name);
      const claimRes = await fetch("/api/barrow/claim", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handoff: raw, name: finalName, look }),
      });
      const claim = await claimRes.json().catch(() => ({}));
      if (!claimRes.ok) {
        if (claim?.code === "ALREADY_CLAIMED") {
          try { window.localStorage.removeItem(HANDOFF); } catch { /* fine */ }
          if (claim.claim?.campaignId) window.localStorage.setItem("activeCampaignId", String(claim.claim.campaignId));
          navigate("/dashboard");
          return;
        }
        throw new Error(claim?.message || "Couldn't bring your hero in.");
      }
      const campRes = await apiRequest("POST", "/api/campaigns", claim.campaign);
      const campaign = await campRes.json();
      try { await apiRequest("POST", "/api/barrow/claimed", { campaignId: campaign.id }); } catch { /* the campaign exists either way */ }
      // The barrow taught the basics: skip the first-run funnel.
      try {
        await apiRequest("PATCH", "/api/user/onboarding", {
          intent: "new_solo",
          funnel: { step: "playing", completedAt: new Date().toISOString(), campaignId: campaign.id, characterId: claim.characterId },
        });
      } catch { /* non-fatal */ }
      try {
        window.localStorage.setItem("activeCampaignId", String(campaign.id));
        window.localStorage.removeItem(HANDOFF);
      } catch { /* private mode: the dashboard still finds the newest campaign */ }
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["/api/characters"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user/expansions"] });
      navigate("/play"); // straight into the new campaign, not the Home screen
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="container mx-auto max-w-2xl px-4 py-10" data-testid="barrow-claim">
      <p className="text-sm uppercase tracking-widest text-amber-400/80">From The Barrow Mouth</p>
      <h1 className="mb-2 font-fantasy text-4xl">Your story goes on</h1>
      <p className="mb-6 text-muted-foreground">
        In Everdice the adventure continues as a full D&amp;D campaign, told by an AI Dungeon Master who remembers everything you do.
      </p>

      <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-950/20 p-5">
        <div className="flex items-start gap-3">
          <Swords className="mt-1 h-6 w-6 shrink-0 text-amber-400" />
          <div className="min-w-0">
            <div className="font-fantasy text-2xl">{handoff.name}</div>
            <div className="text-muted-foreground">{def.race} {def.cls} ({def.subclassName}), level 3 · {heroMaxHp(def)} HP · AC {def.armorClass + (handoff.ring ? 1 : 0)}</div>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              <li>{handoff.xp} XP, {handoff.gold} gold{handoff.potions ? `, ${handoff.potions} Potion${handoff.potions === 1 ? "" : "s"} of Healing` : ""}{handoff.ring ? ", the Ring of Protection" : ""}</li>
              {companions.length > 0 && <li>{companions.join(", ")} travel with you as companions</li>}
              <li className="text-muted-foreground">{barrowBackstory(handoff)}</li>
            </ul>
          </div>
        </div>
      </div>

      {isLoading ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin" />
      ) : !user ? (
        <div className="rounded-xl border border-stone-700 p-5 text-center">
          <p className="mb-4">Make a free account so {handoff.name} is kept. It takes a moment, and your hero will be waiting right here.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" data-testid="barrow-signup"><a href={`/auth?next=${next}&tab=register`}>Create a free account</a></Button>
            <Button asChild size="lg" variant="outline"><a href={`/auth?next=${next}`}>I have an account</a></Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <label htmlFor="hero-name" className="mb-1 block text-sm font-semibold">Your hero's name</label>
            <Input id="hero-name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} data-testid="barrow-name" />
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold">How should the world look?</div>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="How the world looks">
              <button type="button" role="radio" aria-checked={look === "3d"} disabled={!has3d} onClick={() => setLook("3d")} data-testid="barrow-look-3d"
                className={`rounded-xl border p-4 text-left ${look === "3d" ? "border-amber-500 bg-amber-950/30" : "border-stone-700"} disabled:opacity-50`}>
                <Box className="mb-2 h-5 w-5 text-amber-400" />
                <div className="font-semibold">In 3D, like the barrow</div>
                <div className="text-sm text-muted-foreground">{has3d ? "Scenes, maps and battles drawn as a world you can turn. You can switch it off any time." : "This device can't draw 3D."}</div>
              </button>
              <button type="button" role="radio" aria-checked={look === "classic"} onClick={() => setLook("classic")} data-testid="barrow-look-classic"
                className={`rounded-xl border p-4 text-left ${look === "classic" ? "border-amber-500 bg-amber-950/30" : "border-stone-700"}`}>
                <ScrollText className="mb-2 h-5 w-5 text-amber-400" />
                <div className="font-semibold">Classic</div>
                <div className="text-sm text-muted-foreground">The story as text with simple maps, like a tabletop session. You can switch 3D on later.</div>
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <Button size="lg" className="w-full" onClick={begin} disabled={busy} data-testid="barrow-begin">
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Opening your campaign…</> : `Begin ${cleanHeroName(name, def.name)}'s adventure`}
          </Button>
        </div>
      )}
    </div>
  );
}

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Loader2, Play, Scroll } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TaleView } from "@/pages/chronicles";
import { DEMO_PATH } from "@shared/seo";
import { characterLine, characterShareMeta, adventureShareMeta, type PublicAdventure, type PublicCharacter } from "@shared/share";

/**
 * Public pages for a hero or a finished adventure that its player chose to share
 * (shared/share.ts). No sign-in. The server already wrote the link-preview tags
 * (server/play/share/meta.ts); these pages draw the same data for people.
 */
async function fetchPublic<T>(url: string): Promise<T | null> {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

function Invite() {
  return (
    <Card className="mt-10 border-emerald-500/30 bg-emerald-500/5">
      <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="font-fantasy text-xl font-semibold">Make a hero of your own</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Realm of Everdice teaches Dungeons &amp; Dragons 5e by playing. Try a real scene in the free 2-minute demo, no account needed.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild><a href={DEMO_PATH}><Play className="mr-2 h-4 w-4" />Play the 2-minute demo</a></Button>
          <Button asChild variant="secondary"><Link href="/rules">The rules in plain words</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function NotShared({ noun }: { noun: string }) {
  return (
    <div className="container mx-auto max-w-2xl px-4 py-16 text-center">
      <Scroll className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
      <p className="font-medium">This {noun} isn't shared any more.</p>
      <p className="mt-1 text-sm text-muted-foreground">The player may have turned the link off.</p>
      <Invite />
    </div>
  );
}

function Loading() {
  return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
}

const ABILITIES: [keyof PublicCharacter["abilities"], string][] = [
  ["strength", "STR"], ["dexterity", "DEX"], ["constitution", "CON"], ["intelligence", "INT"], ["wisdom", "WIS"], ["charisma", "CHA"],
];

const mod = (score: number) => {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
};

export function SharedHeroPage() {
  const { token } = useParams<{ token: string }>();
  const { data: hero, isLoading, error } = useQuery({
    queryKey: ["public-hero", token],
    queryFn: () => fetchPublic<PublicCharacter>(`/api/public/hero/${encodeURIComponent(token ?? "")}`),
    retry: false,
  });
  useEffect(() => {
    if (hero) document.title = characterShareMeta(hero).title;
  }, [hero]);

  if (isLoading) return <Loading />;
  if (error || !hero) return <NotShared noun="hero" />;

  return (
    <div className="container mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
        {hero.portraitUrl && (
          <img src={hero.portraitUrl} alt={`Portrait of ${hero.name}`} className="h-48 w-48 flex-shrink-0 rounded-lg border border-border object-cover" />
        )}
        <div className="text-center sm:text-left">
          <h1 className="font-fantasy text-4xl font-bold">{hero.name}</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            {characterLine(hero)}{hero.subclass ? ` (${hero.subclass})` : ""}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{[hero.background, hero.alignment].filter(Boolean).join(" · ")}</p>
          <div className="mt-4 flex justify-center gap-6 text-sm sm:justify-start">
            <span><strong className="text-lg">{hero.armorClass}</strong> AC</span>
            <span><strong className="text-lg">{hero.maxHitPoints}</strong> max HP</span>
          </div>
        </div>
      </div>
      <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {ABILITIES.map(([key, label]) => (
          <div key={key} className="rounded-lg border border-border p-3 text-center">
            <div className="text-xs font-semibold text-muted-foreground">{label}</div>
            <div className="text-2xl font-bold">{hero.abilities[key]}</div>
            <div className="text-xs text-muted-foreground">{mod(hero.abilities[key])}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        The small number is the ability modifier, what you add to a d20 roll. <Link href="/rules/ability-check" className="underline">How ability checks work</Link>.
      </p>
      <Invite />
    </div>
  );
}

export function SharedTalePage() {
  const { token } = useParams<{ token: string }>();
  const { data: tale, isLoading, error } = useQuery({
    queryKey: ["public-tale", token],
    queryFn: () => fetchPublic<PublicAdventure>(`/api/public/tale/${encodeURIComponent(token ?? "")}`),
    retry: false,
  });
  useEffect(() => {
    if (tale) document.title = adventureShareMeta(tale).title;
  }, [tale]);

  if (isLoading) return <Loading />;
  if (error || !tale) return <NotShared noun="tale" />;

  return (
    <div>
      <TaleView story={{ ...tale, isCompleted: true }} top={<p className="mb-6 text-center text-xs uppercase tracking-widest text-muted-foreground">A tale from the Realm of Everdice</p>} />
      <div className="container mx-auto max-w-2xl px-4 pb-12"><Invite /></div>
    </div>
  );
}

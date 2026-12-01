/**
 * Between fights, when the character is hurt: how hurt, and the one-click
 * ways to heal (drink a potion, take a short rest spending a Hit Die, or buy a
 * potion), each with what it costs. New players otherwise walk into the next
 * fight at a few hit points without knowing healing was a click away.
 */
import { useMutation } from "@tanstack/react-query";
import { FlaskConical, HeartPulse, Loader2, Sun, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { potionsOnHand, woundState, averageOf, SHOP_PRICE } from "@shared/rules/healing";
import { hitDieFor } from "@shared/rules/leveling";

interface Char {
  id: number;
  name: string;
  class: string;
  level?: number | null;
  hitPoints: number;
  maxHitPoints: number;
  constitution?: number | null;
  status?: string | null;
  gold?: number | null;
  consumables?: unknown;
  hitDiceRemaining?: number | null;
}

export function HealthStrip({ character, campaignId }: { character: Char; campaignId: number }) {
  const { toast } = useToast();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/characters"] });
    queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}/participants`] });
  };
  const fail = (title: string) => (e: Error) =>
    toast({ title, description: e.message.replace(/^\d+:\s*/, "").replace(/^\{"message":"(.*)"\}$/, "$1"), variant: "destructive" });

  const drink = useMutation({
    mutationFn: async (name: string) => (await apiRequest("POST", `/api/characters/${character.id}/consumables/use`, { name })).json(),
    onSuccess: (d: any) => { refresh(); toast({ title: d.healedAmount > 0 ? `Healed ${d.healedAmount} HP` : "Potion used", description: d.message }); },
    onError: fail("Couldn't drink the potion"),
  });
  const rest = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/characters/${character.id}/short-rest`, { campaignId, hitDice: 1 })).json(),
    onSuccess: (d: any) => {
      refresh();
      const hd = d?.hitDice;
      toast({
        title: "Short rest",
        description: hd && hd.spent ? `Spent a Hit Die: d${hd.die} (${(hd.rolls ?? []).join(", ")}) ${hd.conMod >= 0 ? "+" : "-"} ${Math.abs(hd.conMod)} Con. ${hd.remaining} Hit Dice left; they come back on a long rest.` : (d?.message ?? "You rest for an hour."),
      });
    },
    onError: fail("Couldn't rest"),
  });
  const buy = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/characters/${character.id}/consumables/add`, { name: "Healing Potion", quantity: 1 })).json(),
    onSuccess: () => { refresh(); toast({ title: "Bought a Potion of Healing", description: `${SHOP_PRICE} gp. Drink it now, or save it for the next fight (drinking in a fight takes your action).` }); },
    onError: fail("Couldn't buy a potion"),
  });

  const hp = character.hitPoints ?? 0;
  const max = character.maxHitPoints ?? 1;
  if (hp >= max || hp <= 0 || character.status === "dead") return null;
  const state = woundState(hp, max);
  const potions = potionsOnHand(character.consumables);
  const count = potions.reduce((a, p) => a + p.quantity, 0);
  const p = potions[0];
  const die = hitDieFor(character.class);
  const conMod = Math.floor(((character.constitution ?? 10) - 10) / 2);
  const hdLeft = typeof character.hitDiceRemaining === "number" ? character.hitDiceRemaining : (character.level ?? 1);
  const gold = character.gold ?? 0;
  const serious = state === "bloodied" || state === "critical";
  const busy = drink.isPending || rest.isPending || buy.isPending;

  return (
    <div
      className={`mb-3 rounded-lg border p-2.5 text-sm ${serious ? "border-red-500/70 bg-red-950/30" : "border-[var(--ed-line)] bg-[var(--ed-card)]"}`}
      data-testid="health-strip"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`flex items-center gap-1.5 font-semibold ${serious ? "text-red-300" : ""}`}>
          <HeartPulse className="h-4 w-4" />
          {character.name}: {hp}/{max} HP{serious ? (state === "critical" ? ", nearly down" : ", bloodied") : ""}
        </span>
        <span className="ml-auto flex flex-wrap gap-1.5">
          {p && (
            <Button size="sm" variant={serious ? "default" : "outline"} className="h-8" disabled={busy} onClick={() => drink.mutate(p.itemName)} data-testid="strip-drink-potion">
              {drink.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="mr-1 h-3.5 w-3.5" />}
              Drink potion ({count}) · ~{averageOf(p.dice, p.bonus)} HP
            </Button>
          )}
          {hdLeft > 0 && (
            <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => rest.mutate()} data-testid="strip-short-rest">
              {rest.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sun className="mr-1 h-3.5 w-3.5" />}
              Short rest · d{die}{conMod >= 0 ? "+" : ""}{conMod} ({hdLeft} Hit {hdLeft === 1 ? "Die" : "Dice"})
            </Button>
          )}
          {!p && gold >= SHOP_PRICE && (
            <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => buy.mutate()} data-testid="strip-buy-potion">
              <Coins className="mr-1 h-3.5 w-3.5" />Buy a potion ({SHOP_PRICE} gp)
            </Button>
          )}
        </span>
      </div>
      {serious && (
        <p className="mt-1.5 text-xs text-[var(--ed-muted)]">
          Heal before the next fight. Out of combat a potion costs nothing but the potion; in combat it takes your action. A short rest (1 hour) spends Hit Dice: roll each and add your Constitution modifier. Hit Dice and all HP come back on a long rest.
          {!p && gold < SHOP_PRICE ? " You have no potions and not enough gold for one yet." : ""}
        </p>
      )}
    </div>
  );
}

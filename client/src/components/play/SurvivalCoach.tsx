/**
 * How not to die, taught at the moment it matters. The rules system explains
 * WHAT a rule is; this explains WHAT TO DO: stock potions before danger, how your
 * first fight works, drink or step back when bloodied, what happens at 0 HP, and
 * healing up before moving on. One tip at a time, each shown once per player.
 *
 * Shown for low-level heroes only. A 2026-12 audit found new players never
 * reached a fight; this is for when they do.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { LifeBuoy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { potionsOnHand, SHOP_PRICE } from "@shared/rules/healing";

const SEEN_KEY = "everdice.survivalTips.v1";

type TipId = "stock_up" | "first_fight" | "bloodied" | "down" | "after_fight";

interface Char {
  id: number;
  name: string;
  level?: number | null;
  hitPoints: number;
  maxHitPoints: number;
  armorClass?: number | null;
  gold?: number | null;
  consumables?: unknown;
  status?: string | null;
}

interface Props {
  character: Char;
  campaignId: number;
  inCombat: boolean;
  /** Fights started this chapter (storyState.fights.count). */
  fightsSoFar: number;
  companionName?: string | null;
}

function loadSeen(): Set<TipId> {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { return new Set(); }
}

export function SurvivalCoach({ character, campaignId, inCombat, fightsSoFar, companionName }: Props) {
  const { toast } = useToast();
  const [seen, setSeen] = useState<Set<TipId>>(loadSeen);
  // Remember the last combat state, to notice a fight that just ended.
  const [wasInCombat, setWasInCombat] = useState(inCombat);
  const [fightJustEnded, setFightJustEnded] = useState(false);
  useEffect(() => {
    if (wasInCombat && !inCombat) setFightJustEnded(true);
    setWasInCombat(inCombat);
  }, [inCombat]); // eslint-disable-line react-hooks/exhaustive-deps

  const hp = character.hitPoints ?? 0;
  const max = Math.max(1, character.maxHitPoints ?? 1);
  const potions = potionsOnHand(character.consumables).reduce((a, p) => a + p.quantity, 0);
  const gold = character.gold ?? 0;
  const ac = character.armorClass ?? 10;
  const ally = companionName || null;

  const buy = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/characters/${character.id}/consumables/add`, { name: "Healing Potion", quantity: 1 })).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/characters"] });
      queryClient.invalidateQueries({ queryKey: [`/api/campaigns/${campaignId}/participants`] });
      toast({ title: "Bought a Potion of Healing", description: `${SHOP_PRICE} gp. It heals 2d4 + 2 (about 7 HP).` });
    },
    onError: (e: Error) => toast({ title: "Couldn't buy a potion", description: e.message.replace(/^\d+:\s*/, ""), variant: "destructive" }),
  });

  // The most urgent tip that applies right now and hasn't been shown.
  const tip = useMemo((): { id: TipId; title: string; body: string } | null => {
    if (character.status === "dead" || (character.level ?? 1) > 3) return null;
    const want = (id: TipId) => !seen.has(id);
    if (hp <= 0 && want("down"))
      return { id: "down", title: "You've dropped to 0 hit points",
        body: `You're unconscious, not dead. On each of your turns you roll a death save: 10 or higher is a success, below 10 a failure. Three successes and you stabilize; three failures and you die. Any healing brings you straight back up${ally ? `, and ${ally} can help you` : ""}. Next time, drink a potion or step back before it gets this far.` };
    if (inCombat && hp <= max / 2 && want("bloodied"))
      return { id: "bloodied", title: "You're bloodied: act now",
        body: `You're at ${hp} of ${max} HP. One or two more hits could drop you. Your options: drink a potion (it uses your action, heals about 7)${potions ? `, you have ${potions}` : ", but you have none"}; step back behind ${ally ?? "cover"} and let ${ally ? "them" : "the enemy come to you"}; or retreat. Running away is a real choice in D&D: say "I fall back" or "I flee". Moving away from a foe next to you lets it make one free attack, so retreat before you're cornered.` };
    if (inCombat && fightsSoFar <= 1 && want("first_fight"))
      return { id: "first_fight", title: "Your first fight",
        body: `Everyone takes turns in initiative order. On your turn you can move and take one action, such as attacking, casting a spell, or drinking a potion. Your Armor Class is ${ac}: an enemy has to roll ${ac} or higher on a d20 (plus its bonus) to hit you.${ally ? ` ${ally} fights on their own turn; foes will often go after them too, which spreads the damage.` : ""} Watch your HP: if it falls to half, it's time to heal or back off.` };
    if (!inCombat && fightJustEnded && hp < max && want("after_fight"))
      return { id: "after_fight", title: "Heal before you move on",
        body: `You won, but you're at ${hp} of ${max} HP. Most heroes who die were already hurt when the next fight started. Heal now with the buttons below: a short rest (an hour) spends Hit Dice, and a potion works instantly. A long rest at an inn restores everything.` };
    if (!inCombat && fightsSoFar === 0 && potions < 2 && gold >= SHOP_PRICE && want("stock_up"))
      return { id: "stock_up", title: "Before you head into danger",
        body: `You have ${potions || "no"} healing potion${potions === 1 ? "" : "s"}. A Potion of Healing heals 2d4 + 2 (about 7 HP), most of a level-1 hero's hit points, and costs ${SHOP_PRICE} gp. You have ${gold} gp. Carrying two or three is the simplest way to survive your first fights.` };
    return null;
  }, [seen, hp, max, inCombat, fightsSoFar, fightJustEnded, potions, gold, ac, ally, character.status, character.level]);

  if (!tip) return null;
  const dismiss = () => {
    const next = new Set(seen); next.add(tip.id); setSeen(next);
    if (tip.id === "after_fight") setFightJustEnded(false);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(next))); } catch { /* private mode */ }
  };

  return (
    <div className="mb-3 rounded-lg border-2 border-sky-500/60 bg-sky-950/30 p-3 text-sm" data-testid={`survival-tip-${tip.id}`} role="status">
      <div className="flex items-start gap-2">
        <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
        <div className="flex-1">
          <div className="font-semibold text-sky-200">Staying alive: {tip.title}</div>
          <p className="mt-1 leading-relaxed">{tip.body}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {tip.id === "stock_up" && (
              <Button size="sm" disabled={buy.isPending || gold < SHOP_PRICE} onClick={() => buy.mutate()} data-testid="survival-buy-potion">
                Buy a potion ({SHOP_PRICE} gp)
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={dismiss}>Got it</Button>
          </div>
        </div>
        <button aria-label="Dismiss tip" onClick={dismiss} className="text-[var(--ed-muted)] hover:text-white"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

/**
 * "Round 2 · Your turn" (engagement spec 4.3; design PDF Combat screen): the
 * objective, enemies with AC and morale, the action economy (Action, Bonus,
 * Move, Reaction), the attack with its real numbers (+5 to hit vs AC 12,
 * 1d6 + 3 + Sneak Attack 2d6), class bonus actions with uses left, and why a
 * feature applies. Resolved on the server; the signed result submits the turn.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraphicalBattleMap } from "@/expansions/graphical";
import { CombatViewToggle, useCombatView } from "@/components/tactical/CombatViewToggle";
import { type Cell, type TacticalGrid, movementBudget, tokenById } from "@shared/rules/grid";
import { FlaskConical, Flag, HeartPulse, Shield, Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { audioEngine } from "@/lib/audio/engine";

export interface ClassTurnResult {
  ok: boolean;
  summary: string;
  breakdown: string[];
  targetName: string | null;
  hit: boolean;
  damageTotal: number;
  token: string;
  rulesFired: { id: string; name: string; body: string; count: number }[];
}

interface Options {
  weapon: { name: string; finesse: boolean; ranged: boolean; damageDice: string; damageType: string };
  attacksPerAction: number;
  bonusActions: { id: string; usesLeft: number | null }[];
  actionSurge: number | null;
  recklessAttack: boolean;
  smiteSlots: number[];
  sneakAttack: { dice: string; eligible: boolean; reason: string } | null;
  raging: { roundsLeft: number; damageBonus: number } | null;
  hidden: boolean;
  enemies: { name: string; ac?: number; currentHp?: number; maxHp?: number; status?: string; zone?: string }[];
  encounter: { objective: { kind: string; description: string; rounds?: number }; round: number } | null;
  /** Danger spec 4.2: cover and things to use. Absent on older servers. */
  battlefield?: { id: string; name: string; kind: "cover" | "push_hazard" | "interactable"; detail: string; cover?: number; spent?: boolean }[];
  cover?: number;
  /** Tactical mode: the battle map, your token on it, your weapon's reach and range. Absent or null in theater of the mind. */
  tactical?: { grid: TacticalGrid; me: string; reachFt: number; range: { normalFt: number; longFt: number } | null } | null;
  /** How hurt this character is and what they can heal with. */
  vitals?: {
    hp: number;
    maxHp: number;
    state: "healthy" | "hurt" | "bloodied" | "critical" | "down";
    potions: { item: string; name: string; quantity: number; dice: string }[];
    options: { id: string; label: string; cost: string; heals?: string; ref?: string }[];
  };
}

const BONUS_LABEL: Record<string, string> = {
  second_wind: "Second Wind", rage: "Rage", cunning_dash: "Dash", cunning_disengage: "Disengage", cunning_hide: "Hide",
  flurry_of_blows: "Flurry of Blows", patient_defense: "Patient Defense", step_of_the_wind: "Step of the Wind",
  bardic_inspiration: "Bardic Inspiration", offhand_attack: "Off-hand attack",
};

export function CombatTurnPanel({
  campaignId,
  characterId,
  disabled,
  attackBonus,
  abilityMod,
  onResolved,
}: {
  campaignId: number;
  characterId?: number | null;
  disabled?: boolean;
  attackBonus?: number;
  abilityMod?: number;
  onResolved: (actionText: string, r: ClassTurnResult) => void;
}) {
  const qs = characterId ? `?characterId=${characterId}` : "";
  const optionsKey = [`/api/campaigns/${campaignId}/combat-action/options${qs}`];
  const qc = useQueryClient();
  const { data: opt } = useQuery<Options>({ queryKey: optionsKey, staleTime: 0 });
  // Tactical mode: the square you'll walk to before your action, and whether you're previewing a Dash or Disengage.
  const [dest, setDest] = useState<Cell | null>(null);
  const [prep, setPrep] = useState<"dash" | "disengage" | null>(null);
  const [view, setView] = useCombatView();
  const [target, setTarget] = useState<string | null>(null);
  const [bonus, setBonus] = useState<string | null>(null);
  const [reckless, setReckless] = useState(false);
  const [surge, setSurge] = useState(false);
  const [smite, setSmite] = useState<number | null>(null);
  const [coverId, setCoverId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!opt) return null;

  const live = opt.enemies.filter((e) => !["defeated", "fled", "surrendered", "evaded"].includes(String(e.status)) && (e.currentHp ?? 1) > 0);
  const tgt = live.find((e) => e.name === target) ?? live[0];
  const roundsLeft = opt.encounter?.objective.rounds ? Math.max(0, opt.encounter.objective.rounds - opt.encounter.round) : null;
  const bonusSneakWithHide = bonus === "cunning_hide";

  const field = (opt.battlefield ?? []).filter((f) => !f.spent);
  const vit = opt.vitals;
  const potion = vit?.potions[0];
  const potionCount = vit?.potions.reduce((a, p) => a + p.quantity, 0) ?? 0;
  const hurt = !!vit && vit.hp < vit.maxHp;
  const danger = vit && (vit.state === "bloodied" || vit.state === "critical");
  const spellOption = vit?.options.find((o) => o.id === "spell");
  const coverFeature = field.find((f) => f.id === coverId && f.kind === "cover");
  const tac = opt.tactical ?? null;
  const onMap = !!tac && view === "map";
  const myToken = tac ? tokenById(tac.grid, tac.me) : undefined;
  const foeId = (name: string) => `foe:${name}`;

  async function act(action: string, featureId?: string, item?: string) {
    setBusy(true);
    setError(null);
    try {
      const feature = featureId ? field.find((f) => f.id === featureId) : undefined;
      const res = await apiRequest("POST", `/api/campaigns/${campaignId}/combat-action`, {
        action, bonus: feature ? null : bonus, targetName: tgt?.name, reckless, actionSurge: surge, smiteSlot: smite, characterId,
        featureId: feature?.id ?? coverFeature?.id ?? undefined,
        item,
        // The map sends its own move; the text view lets the server step you into reach.
        ...(onMap ? { move: dest, autoMove: false } : {}),
      });
      const body = (await res.json()) as ClassTurnResult;
      audioEngine.playSfx(body.hit ? "hit" : action === "attack" ? "miss" : "dice");
      const fromCover = coverFeature && !feature ? ` from behind the ${coverFeature.name.toLowerCase()}` : "";
      const text = feature
        ? feature.kind === "push_hazard"
          ? `Shove ${tgt?.name ?? "the enemy"} into the ${feature.name.toLowerCase()}`
          : `Use the ${feature.name.toLowerCase()} against ${tgt?.name ?? "the enemy"}`
        : action === "potion"
          ? `Drink a ${potion?.name ?? "healing potion"}${bonus === "second_wind" ? " (and Second Wind)" : ""}`
        : action === "attack"
          ? `Attack ${tgt?.name ?? "the enemy"} with ${opt!.weapon.name}${bonus ? ` (${BONUS_LABEL[bonus]})` : ""}${fromCover}`
          : `${action.charAt(0).toUpperCase()}${action.slice(1)}${bonus ? ` and ${BONUS_LABEL[bonus]}` : ""}${fromCover}`;
      onResolved(text, body);
      setBonus(null); setReckless(false); setSurge(false); setSmite(null); setCoverId(null); setDest(null); setPrep(null);
    } catch (e) {
      setError((e as Error)?.message?.replace(/^\d+:\s*/, "") || "Couldn't resolve your turn.");
    } finally {
      setBusy(false);
      if (tac) qc.invalidateQueries({ queryKey: optionsKey });
    }
  }

  return (
    <div className="mb-3 space-y-3 rounded-xl border border-stone-700 bg-stone-950/80 p-3 text-stone-100" data-testid="combat-turn-panel">
      {opt.encounter && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-600/60 bg-amber-950/30 p-2 text-sm">
          <Flag className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span><b>Objective:</b> {opt.encounter.objective.description}{roundsLeft != null && <span className="text-amber-300"> {roundsLeft} round{roundsLeft === 1 ? "" : "s"} left.</span>}</span>
        </div>
      )}

      {danger && vit && (
        <div className="rounded-lg border border-red-500 bg-red-950/50 p-2 text-sm" data-testid="bloodied-banner" role="alert">
          <p className="flex items-center gap-2 font-semibold text-red-200">
            <HeartPulse className="h-4 w-4" />
            {vit.state === "critical" ? "You're nearly down" : "You're bloodied"}: {vit.hp}/{vit.maxHp} HP.
            <span className="font-normal text-red-200/80">One or two more hits could drop you.</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {potion && (
              <Button size="sm" className="h-8 bg-red-700 hover:bg-red-600" disabled={disabled || busy} onClick={() => act("potion", undefined, potion.item)} data-testid="banner-drink-potion">
                <FlaskConical className="mr-1 h-4 w-4" />Drink a potion ({potionCount}) · {potion.dice} HP
              </Button>
            )}
            {vit.options.some((o) => o.id === "second_wind") && bonus !== "second_wind" && (
              <Button size="sm" variant="outline" className="h-8" onClick={() => setBonus("second_wind")}>Use Second Wind (bonus action)</Button>
            )}
            {spellOption && (
              <Button size="sm" variant="outline" className="h-8" onClick={() => document.querySelector("[data-testid=combat-spells]")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
                {spellOption.label} (in your spells)
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-8" disabled={disabled || busy} onClick={() => act("dodge")}>Dodge</Button>
            <Button size="sm" variant="outline" className="h-8" disabled={disabled || busy} onClick={() => act("disengage")}>Disengage</Button>
          </div>
          <p className="mt-1.5 text-xs text-red-200/80">
            {potion
              ? "Drinking a potion takes your action. Dodge makes attacks against you roll with disadvantage; Disengage lets you back away without opportunity attacks."
              : "No healing potions on you. Dodge makes attacks against you roll with disadvantage; Disengage lets you back away without opportunity attacks. Buy potions in town before the next fight."}
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        {live.map((e) => {
          const pct = e.maxHp ? Math.max(0, Math.min(100, Math.round(((e.currentHp ?? 0) / e.maxHp) * 100))) : 100;
          const selected = e.name === tgt?.name;
          return (
            <button key={e.name} type="button" onClick={() => setTarget(e.name)}
              className={`w-full rounded-lg border p-2 text-left ${selected ? "border-red-500" : "border-stone-700"} bg-stone-900`}>
              <div className="flex justify-between text-sm"><span className="font-semibold">{e.name}{e.zone ? ` · ${e.zone}` : ""}</span><span className="text-stone-400">AC {e.ac ?? "?"}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-stone-800"><div className="h-1.5 rounded-full bg-red-500" style={{ width: `${pct}%` }} /></div>
              {pct <= 50 && <p className="mt-1 text-xs text-stone-400">Bloodied · may flee or surrender if another falls</p>}
            </button>
          );
        })}
      </div>

      {tac && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-stone-400">Tactical mode</span>
          <CombatViewToggle view={view} onChange={setView} />
        </div>
      )}
      {onMap && tac && (
        <GraphicalBattleMap
          grid={tac.grid}
          meId={tac.me}
          targetId={tgt ? foeId(tgt.name) : null}
          onPickTarget={(id) => setTarget(id.replace(/^foe:/, ""))}
          destination={dest}
          onPickDestination={setDest}
          attack={{ ranged: tac.range }}
          dashing={prep === "dash" || bonus === "cunning_dash" || bonus === "step_of_the_wind"}
          disengaging={prep === "disengage" || bonus === "cunning_disengage" || bonus === "step_of_the_wind"}
          disabled={disabled || busy}
        />
      )}

      <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
        {[["Action", surge ? "2 (Surge)" : "ready"], ["Bonus", bonus ? BONUS_LABEL[bonus] : "ready"], ["Move", myToken ? `${movementBudget(myToken)} ft` : "30 ft"], ["Reaction", myToken?.reactionUsed ? "used" : "held"]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-stone-700 bg-stone-900 py-1.5"><div className="font-semibold">{k}</div><div className="text-stone-400">{v}</div></div>
        ))}
      </div>

      {opt.bonusActions.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-stone-400">Bonus action</p>
          <div className="flex flex-wrap gap-1.5">
            {opt.bonusActions.map((b) => (
              <Button key={b.id} size="sm" variant={bonus === b.id ? "default" : "outline"} disabled={b.usesLeft === 0}
                onClick={() => setBonus(bonus === b.id ? null : b.id)} className="h-8">
                {BONUS_LABEL[b.id] ?? b.id}{b.usesLeft != null ? ` (${b.usesLeft})` : ""}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-stone-400">Action</p>
        <button type="button" disabled={disabled || busy || !tgt} onClick={() => act("attack")} data-testid="combat-attack"
          className="w-full rounded-xl border-2 border-amber-500 bg-stone-900 p-3 text-left disabled:opacity-50">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold"><Swords className="mr-1 inline h-4 w-4" />Attack with {opt.weapon.name}{opt.attacksPerAction > 1 ? ` ×${opt.attacksPerAction * (surge ? 2 : 1)}` : surge ? " ×2" : ""}</span>
            {attackBonus != null && tgt && <span className="text-sm text-amber-300">{attackBonus >= 0 ? "+" : ""}{attackBonus} to hit vs AC {tgt.ac ?? "?"}</span>}
          </div>
          <p className="text-sm text-stone-300">
            {opt.weapon.damageDice}{abilityMod != null ? ` ${abilityMod >= 0 ? "+" : "−"} ${Math.abs(abilityMod)}` : ""} {opt.weapon.damageType}
            {opt.raging && <> <b className="text-amber-300">+ {opt.raging.damageBonus} rage</b></>}
            {opt.sneakAttack && (opt.sneakAttack.eligible || bonusSneakWithHide) && <> <b className="text-amber-300">+ Sneak Attack {opt.sneakAttack.dice}</b> {bonusSneakWithHide && !opt.sneakAttack.eligible ? "(if your Hide succeeds)" : `(${opt.sneakAttack.reason.toLowerCase()})`}</>}
          </p>
        </button>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {["dodge", "disengage", "dash", "help", "shove"].map((a) => (
            <Button key={a} size="sm" variant="outline" className="h-8 capitalize" disabled={disabled || busy} onClick={() => act(a)}
              onMouseEnter={() => onMap && (a === "dash" || a === "disengage") && setPrep(a)}
              onMouseLeave={() => onMap && setPrep(null)}
              onFocus={() => onMap && (a === "dash" || a === "disengage") && setPrep(a)}
              onBlur={() => onMap && setPrep(null)}>
              {a}{onMap && dest && (a === "dash" || a === "disengage") ? " there" : ""}
            </Button>
          ))}
          {vit && (
            <Button size="sm" variant="outline" className="h-8 border-red-700 text-red-200" disabled={disabled || busy || !potion || !hurt}
              title={!potion ? "No healing potions. Buy them in town." : !hurt ? "You're at full health." : `Uses your action: ${potion.dice} HP`}
              onClick={() => potion && act("potion", undefined, potion.item)} data-testid="combat-drink-potion">
              <FlaskConical className="mr-1 h-3.5 w-3.5" />Drink potion ({potionCount})
            </Button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-sm text-stone-300">
          {opt.recklessAttack && <label className="flex items-center gap-1"><input type="checkbox" checked={reckless} onChange={(e) => setReckless(e.target.checked)} />Reckless Attack</label>}
          {opt.actionSurge != null && <label className={`flex items-center gap-1 ${opt.actionSurge ? "" : "opacity-40"}`}><input type="checkbox" disabled={!opt.actionSurge} checked={surge} onChange={(e) => setSurge(e.target.checked)} />Action Surge ({opt.actionSurge})</label>}
          {opt.smiteSlots.length > 0 && (
            <label className="flex items-center gap-1">Divine Smite on a hit:
              <select className="rounded bg-stone-800 px-1" value={smite ?? ""} onChange={(e) => setSmite(e.target.value ? Number(e.target.value) : null)}>
                <option value="">no</option>
                {opt.smiteSlots.map((s) => <option key={s} value={s}>level {s} slot ({Math.min(5, s + 1)}d8)</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {field.length > 0 && (
        <div data-testid="combat-battlefield">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-stone-400">Use the scene</p>
          <div className="space-y-1.5">
            {field.map((f) =>
              f.kind === "cover" ? (
                <label key={f.id} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${coverId === f.id ? "border-sky-500 bg-sky-950/30" : "border-stone-700 bg-stone-900"}`}>
                  <input type="checkbox" className="mt-1" checked={coverId === f.id} onChange={(e) => setCoverId(e.target.checked ? f.id : null)} data-testid={`cover-${f.id}`} />
                  <span><Shield className="mr-1 inline h-4 w-4 text-sky-300" aria-hidden="true" /><b>{f.name}</b>. {f.detail}</span>
                </label>
              ) : (
                <button key={f.id} type="button" disabled={disabled || busy || !tgt} onClick={() => act("feature", f.id)} data-testid={`feature-${f.id}`}
                  className="w-full rounded-lg border border-emerald-700 bg-stone-900 p-2 text-left text-sm disabled:opacity-50">
                  <b className="text-emerald-300">{f.kind === "push_hazard" ? `Shove ${tgt?.name ?? "them"} into the ${f.name.toLowerCase()}` : `Use the ${f.name.toLowerCase()}`}</b>
                  <span className="block text-stone-300">{f.detail} Uses your action.</span>
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {opt.sneakAttack?.eligible && (
        <div className="rounded-lg border border-purple-800/60 bg-purple-950/40 p-2 text-sm text-purple-100">
          <b>Why Sneak Attack works here:</b> once per turn, a Rogue adds extra damage with a finesse or ranged weapon if they have advantage, or if an ally is within 5 feet of the target and they don't have disadvantage. {opt.sneakAttack.reason}
        </div>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

/** Pie dial for a threat clock (design PDF: "Guards stirring 4 of 6"). */
export function ClockDial({ name, filled, segments }: { name: string; filled: number; segments: number }) {
  const r = 14;
  const slices = Array.from({ length: segments }, (_, i) => {
    const a0 = (i / segments) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / segments) * 2 * Math.PI - Math.PI / 2;
    const d = `M16 16 L${16 + r * Math.cos(a0)} ${16 + r * Math.sin(a0)} A${r} ${r} 0 0 1 ${16 + r * Math.cos(a1)} ${16 + r * Math.sin(a1)} Z`;
    return <path key={i} d={d} className={i < filled ? "fill-orange-500" : "fill-stone-800"} stroke="currentColor" strokeWidth={0.75} />;
  });
  return (
    <div className="flex items-center gap-2 text-stone-300" data-testid="clock-dial" title={`${name}: ${filled} of ${segments}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7 text-stone-950">{slices}</svg>
      <div className="leading-tight"><div className="text-xs font-semibold text-stone-200">{name}</div><div className="text-xs text-stone-400">{filled} of {segments}</div></div>
    </div>
  );
}

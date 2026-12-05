/**
 * Threat clocks (engagement spec Phase 4.1). They replace the "3 scenes
 * without combat → nudge, 6 → force" timer: danger arrives because the player
 * made noise, lingered, travelled or rested somewhere unsafe, and the player
 * can SEE it coming on a pie dial, which makes avoiding or provoking a fight a
 * real decision.
 *
 * Stored on the session's storyState.clocks (no migration needed).
 */
export type ClockKind = "alarm" | "villain_plan" | "wilderness_danger";

export interface Clock {
  id: ClockKind;
  name: string;
  segments: 4 | 6 | 8;
  filled: number;
  /** What happens when it fills. */
  consequence: string;
  /** Times it has filled (the villain's plan alternates a world change and sending agents). */
  fires?: number;
}

export interface ClockTrigger {
  clock: Clock;
  /** combat for alarm/wilderness, pressure (a world change) for the villain's plan. */
  beat: "combat" | "pressure";
  directive: string;
  /** The villain's plan step that just happened offscreen (living-world spec), for the news log and the plan. */
  villainStep?: string;
}

/** Who the villain is and what they're doing now (from the campaign's villainModel). */
export interface VillainNow {
  name: string;
  /** The plan step they're working on. */
  step?: string | null;
  goal?: string | null;
}

/** The villain and their current plan step from a campaign's villainModel, if it has one. */
export function villainNow(model: any): VillainNow | null {
  if (!model || typeof model !== "object" || typeof model.name !== "string" || !model.name.trim()) return null;
  const steps: unknown[] = Array.isArray(model.planStructure) ? model.planStructure : [];
  const i = Math.max(0, Math.min(steps.length - 1, Number(model.currentStep) || 0));
  const raw = steps[i] as any;
  const step = typeof raw === "string" ? raw : typeof raw?.description === "string" ? raw.description : typeof raw?.step === "string" ? raw.step : null;
  // "Stage 2: Manipulate key NPC" reads better in a sentence without the label.
  const clean = step?.replace(/^\s*(stage|step|phase)\s*\d+\s*[:.\-]\s*/i, "").trim();
  return { name: model.name.trim(), step: clean || null, goal: typeof model.goal === "string" ? model.goal : null };
}

export function seedClocks(opts: { villainGoal?: string | null; pressureName?: string | null } = {}): Clock[] {
  return [
    { id: "alarm", name: "Alarm raised", segments: 6, filled: 0, consequence: "Whoever is watching comes looking: guards, sentries or the creatures that live here arrive." },
    {
      id: "villain_plan",
      name: opts.pressureName || (opts.villainGoal ? `The enemy's plan` : "The enemy's plan"),
      segments: 6,
      filled: 0,
      consequence: opts.villainGoal ? `The villain moves a step closer to ${opts.villainGoal}.` : "The villain's plan takes a visible step forward.",
    },
    { id: "wilderness_danger", name: "Wilderness danger", segments: 6, filled: 0, consequence: "Something in the wild finds the party." },
  ];
}

export function parseClocks(raw: unknown, seed: Parameters<typeof seedClocks>[0] = {}): Clock[] {
  if (!Array.isArray(raw) || !raw.length) return seedClocks(seed);
  const valid = raw.filter((c: any) => c && typeof c.id === "string" && typeof c.filled === "number" && [4, 6, 8].includes(c.segments));
  return valid.length ? (valid as Clock[]) : seedClocks(seed);
}

export interface TickSignals {
  /** sceneType of the scene just played. */
  sceneType?: string | null;
  /** The player's action text. */
  choice?: string | null;
  /** The roll this turn (server-resolved when available). */
  roll?: { skill?: string; purpose?: string; success?: boolean; total?: number; dc?: number } | null;
  /** A rest was taken: "safe" resets wilderness; "unsafe" ticks the villain and wilderness. */
  rest?: "safe" | "unsafe" | null;
  /** Scenes played in the chapter (the villain's plan advances every 3). */
  scenesInChapter?: number;
  inCombat?: boolean;
  /**
   * Danger spec 1.4 (dangerPacing). How dangerous the place is: every scene in a
   * hostile place ticks the alarm, every other scene in an uneasy one. Safe never ticks.
   */
  locationDanger?: "safe" | "uneasy" | "hostile" | null;
  /** The party moved to a different place this scene (ticks wilderness danger outside towns). */
  moved?: boolean;
  /** Alarm clock size for the campaign's pacing (story 8, balanced 6, action 4). */
  alarmSegments?: 4 | 6 | 8;
  /** The villain's clock size for the campaign's pacing (same scale as the alarm). */
  villainSegments?: 4 | 6 | 8;
  /** The player keeps circling the same thing (living-world spec): the enemy uses the time. */
  stalled?: boolean;
}

const LOUD = /\b(shout|yell|scream|smash|break down|kick (open|down)|explode|blast|fire(ball)?|bang|crash|ring the bell|blow the horn|attack|fight|charge)\b/i;
const LINGER = /\b(wait|linger|search (the|every)|take (our|my) time|rest here|camp here|loiter)\b/i;

/** One step of the clocks. Returns the new clocks and why each ticked (for the UI). */
export function tickClocks(clocks: Clock[], s: TickSignals): { clocks: Clock[]; ticks: { id: ClockKind; by: number; why: string }[] } {
  const ticks: { id: ClockKind; by: number; why: string }[] = [];
  const add = (id: ClockKind, by: number, why: string) => ticks.push({ id, by, why });
  const choice = s.choice ?? "";
  const failedRoll = s.roll && (s.roll.success === false || (typeof s.roll.total === "number" && typeof s.roll.dc === "number" && s.roll.total < s.roll.dc));
  const stealthy = /stealth|sleight/i.test(`${s.roll?.skill ?? ""} ${s.roll?.purpose ?? ""}`);
  if (!s.inCombat) {
    if (failedRoll && stealthy) add("alarm", 2, "A failed Stealth check");
    else if (LOUD.test(choice)) add("alarm", 1, "Making noise");
    if (LINGER.test(choice)) add("alarm", 1, "Lingering");
    if (/travel/i.test(s.sceneType ?? "")) add("wilderness_danger", 1, "Travelling");
    else if (s.moved && s.locationDanger !== "safe") add("wilderness_danger", 1, "On the move");
    if (s.locationDanger === "hostile" && !ticks.some((t) => t.id === "alarm")) add("alarm", 1, "Somewhere hostile");
    else if (s.locationDanger === "uneasy" && (s.scenesInChapter ?? 0) % 2 === 1 && !ticks.some((t) => t.id === "alarm")) add("alarm", 1, "Somewhere watchful");
  }
  // The enemy doesn't wait for the party (living-world spec): every other scene, and whenever the party stalls.
  if (s.scenesInChapter && s.scenesInChapter % 2 === 0) add("villain_plan", 1, "Time passes");
  if (s.stalled && !s.inCombat) add("villain_plan", 1, "The party lingers; the enemy doesn't");
  if (s.rest === "unsafe") {
    add("villain_plan", 1, "Resting gives the enemy time");
    add("wilderness_danger", 1, "Resting in the open");
  }
  const next = clocks.map((c) => {
    if (c.id === "alarm" && s.alarmSegments && s.alarmSegments !== c.segments) c = { ...c, segments: s.alarmSegments };
    if (c.id === "villain_plan" && s.villainSegments && s.villainSegments !== c.segments) c = { ...c, segments: s.villainSegments };
    let filled = c.filled + ticks.filter((t) => t.id === c.id).reduce((a, t) => a + t.by, 0);
    if (c.id === "wilderness_danger" && s.rest === "safe") filled = 0;
    return { ...c, filled: Math.max(0, Math.min(c.segments, filled)) };
  });
  return { clocks: next, ticks };
}

/** A full clock fires once, then resets (the villain's plan escalates its consequence). */
export function fireFullClock(clocks: Clock[], villain?: VillainNow | null): { clocks: Clock[]; trigger: ClockTrigger | null } {
  const full = clocks.find((c) => c.filled >= c.segments);
  if (!full) return { clocks, trigger: null };
  const fires = (full.fires ?? 0) + 1;
  // The villain's plan alternates: a visible step forward, then agents sent after the party.
  const beat: ClockTrigger["beat"] = full.id === "villain_plan" && fires % 2 === 1 ? "pressure" : "combat";
  const who = villain?.name;
  const consequence = full.id === "villain_plan" && beat === "combat"
    ? `${who ? `${who} sends agents` : "The enemy sends agents"} after the party.`
    : full.consequence;
  // The villain's step, named (living-world spec): something specific happened offscreen.
  const villainStep = full.id === "villain_plan" && beat === "pressure" && villain?.step ? villain.step : undefined;
  const directive =
    beat === "combat"
      ? `CLOCK FILLED: "${full.name}". ${consequence} Start the fight now: set storyState.inCombat = true with combatants that fit the place. Give it an objective other than killing everyone if the fiction allows.`
      : villainStep
        ? `CLOCK FILLED: "${full.name}". While the party was busy, ${who} carried out the next step of their plan: ${villainStep.replace(/[.\s]+$/, "")}. The party learns of it in THIS scene, early: news or a rumour, a changed place, a frightened or missing ally, or the evidence in front of them. Make it concrete, show what it costs and what it closes off, and offer at least one choice that answers it.`
        : `CLOCK FILLED: "${full.name}". ${full.consequence} Show the world changing because of it in this scene, early and concretely, and make the cost of delay felt. Offer at least one choice that answers it.`;
  return { clocks: clocks.map((c) => (c.id === full.id ? { ...c, filled: 0, fires } : c)), trigger: { clock: full, beat, directive, ...(villainStep ? { villainStep } : {}) } };
}

export function clockNearFull(clocks: Clock[]): boolean {
  return clocks.some((c) => c.segments - c.filled <= 1);
}

/** Prompt line so the DM can foreshadow what's coming. */
export function clocksPromptLine(clocks: Clock[], villain?: VillainNow | null): string {
  const live = clocks.filter((c) => c.filled > 0);
  if (!live.length) return "";
  const plan = clocks.find((c) => c.id === "villain_plan");
  // Past halfway, the narrator gets the villain's actual next move to hint at.
  const sign = plan && villain?.step && plan.filled * 2 >= plan.segments
    ? ` Signs of what ${villain.name} is doing next should show up now (a rumour, a stranger, a closed gate, people afraid): ${villain.step.replace(/[.\s]+$/, "")}.`
    : "";
  return `THREAT CLOCKS (foreshadow these; the game fires them, not you): ${live.map((c) => `${c.name} ${c.filled}/${c.segments}`).join(", ")}.${sign}`;
}

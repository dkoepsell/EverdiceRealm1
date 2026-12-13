import { useState, type ReactNode } from "react";
import { Dices, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DYING,
  type DeathSaveState,
  type PreparingClass,
  type RollMode,
  type TryItKind,
  EXHAUSTION_LEVELS,
  cantripDice,
  concentrationDc,
  deathSave,
  magicMissileDarts,
  passiveScore,
  preparedSpellCount,
  proficiencyBonus,
  resolveAttack,
  resolveCheck,
  rollDice,
  rollDie,
  sneakAttackDice,
  spellAttackBonus,
  spellSaveDc,
  squaresReachable,
} from "@shared/rules/tryIt";

/**
 * "Try it" on a rule's public page: the rule working with real numbers the
 * visitor can change. Math lives in shared/rules/tryIt.ts.
 */
type Preset = Record<string, number | string | boolean>;

const num = (p: Preset | undefined, key: string, fallback: number) =>
  typeof p?.[key] === "number" ? (p[key] as number) : fallback;
const str = (p: Preset | undefined, key: string, fallback: string) =>
  typeof p?.[key] === "string" ? (p[key] as string) : fallback;
const bool = (p: Preset | undefined, key: string, fallback: boolean) =>
  typeof p?.[key] === "boolean" ? (p[key] as boolean) : fallback;

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function NumberField({ label, value, onChange, min = -5, max = 30 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <input
        type="number"
        inputMode="numeric"
        className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
      />
    </label>
  );
}

function ModeField({ value, onChange }: { value: RollMode; onChange: (m: RollMode) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      Roll
      <select
        className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
        value={value}
        onChange={(e) => onChange(e.target.value as RollMode)}
      >
        <option value="normal">One d20</option>
        <option value="advantage">Advantage (keep higher)</option>
        <option value="disadvantage">Disadvantage (keep lower)</option>
      </select>
    </label>
  );
}

function Result({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 rounded-md bg-muted/60 px-3 py-2 text-sm" aria-live="polite">
      {children}
    </p>
  );
}

function RollButton({ onClick, label = "Roll" }: { onClick: () => void; label?: string }) {
  return (
    <Button type="button" size="sm" onClick={onClick} className="self-end">
      <Dices className="mr-1.5 h-4 w-4" />
      {label}
    </Button>
  );
}

function d20Text(rolls: number[], mode: RollMode, kept: number) {
  return mode === "normal" ? `${kept}` : `${rolls[0]} and ${rolls[1]}, keep ${kept}`;
}

function CheckTryIt({ preset }: { preset?: Preset }) {
  const [mod, setMod] = useState(num(preset, "mod", 2));
  const [prof, setProf] = useState(num(preset, "prof", 2));
  const [useProf, setUseProf] = useState(bool(preset, "useProf", true));
  const [dc, setDc] = useState(num(preset, "dc", 15));
  const [mode, setMode] = useState<RollMode>(str(preset, "mode", "normal") as RollMode);
  const [rolls, setRolls] = useState<number[] | null>(null);
  const p = useProf ? prof : 0;
  const result = rolls ? resolveCheck(rolls, mode, mod, p, dc) : null;
  return (
    <div>
      <p className="mb-3 text-sm font-medium">{str(preset, "label", "Make the check")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Ability modifier" value={mod} onChange={setMod} />
        <NumberField label={str(preset, "profLabel", "Proficiency")} value={prof} onChange={setProf} min={0} max={12} />
        <label className="flex items-center gap-1.5 pb-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={useProf} onChange={(e) => setUseProf(e.target.checked)} />
          Proficient
        </label>
        <NumberField label="DC" value={dc} onChange={setDc} min={1} max={30} />
        <ModeField value={mode} onChange={setMode} />
        <RollButton onClick={() => setRolls([rollDie(20), rollDie(20)])} />
      </div>
      {result && rolls && (
        <Result>
          d20: {d20Text(rolls, mode, result.kept)}, {signed(mod)} modifier{p ? `, ${signed(p)} proficiency` : ""} = <strong>{result.total}</strong> against DC {dc}:{" "}
          <strong className={result.success ? "text-emerald-500" : "text-red-500"}>{result.success ? "success" : "failure"}</strong>.
        </Result>
      )}
    </div>
  );
}

function PassiveTryIt({ preset }: { preset?: Preset }) {
  const [mod, setMod] = useState(num(preset, "mod", 2));
  const [prof, setProf] = useState(num(preset, "prof", 2));
  const [useProf, setUseProf] = useState(bool(preset, "useProf", true));
  const [dc, setDc] = useState(num(preset, "dc", 13));
  const [mode, setMode] = useState<RollMode>(str(preset, "mode", "normal") as RollMode);
  const score = passiveScore(mod, useProf ? prof : 0, mode);
  return (
    <div>
      <p className="mb-3 text-sm font-medium">Passive Perception against a hidden trap</p>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Wisdom modifier" value={mod} onChange={setMod} />
        <NumberField label="Proficiency" value={prof} onChange={setProf} min={0} max={12} />
        <label className="flex items-center gap-1.5 pb-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={useProf} onChange={(e) => setUseProf(e.target.checked)} />
          Proficient
        </label>
        <NumberField label="DC to notice" value={dc} onChange={setDc} min={1} max={30} />
        <ModeField value={mode} onChange={setMode} />
      </div>
      <Result>
        Passive score: 10 {signed(mod)}{useProf ? ` ${signed(prof)}` : ""}{mode === "advantage" ? " +5 (advantage)" : mode === "disadvantage" ? " -5 (disadvantage)" : ""} = <strong>{score}</strong>.{" "}
        {score >= dc ? "That meets the DC: you notice it, no roll needed." : "That's below the DC: you don't notice it unless you search."}
      </Result>
    </div>
  );
}

function AttackTryIt({ preset }: { preset?: Preset }) {
  const [bonus, setBonus] = useState(num(preset, "bonus", 5));
  const [ac, setAc] = useState(num(preset, "ac", 13));
  const [cover, setCover] = useState(num(preset, "cover", 0));
  const [mode, setMode] = useState<RollMode>(str(preset, "mode", "normal") as RollMode);
  const [rolls, setRolls] = useState<number[] | null>(null);
  const result = rolls ? resolveAttack(rolls, mode, bonus, ac, cover) : null;
  return (
    <div>
      <p className="mb-3 text-sm font-medium">{str(preset, "label", "Make an attack roll")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Attack bonus" value={bonus} onChange={setBonus} min={-5} max={20} />
        <NumberField label="Target AC" value={ac} onChange={setAc} min={5} max={30} />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Cover
          <select className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground" value={cover} onChange={(e) => setCover(parseInt(e.target.value, 10))}>
            <option value={0}>None</option>
            <option value={2}>Half (+2 AC)</option>
            <option value={5}>Three-quarters (+5 AC)</option>
          </select>
        </label>
        <ModeField value={mode} onChange={setMode} />
        <RollButton onClick={() => setRolls([rollDie(20), rollDie(20)])} />
      </div>
      {result && rolls && (
        <Result>
          d20: {d20Text(rolls, mode, result.kept)}, {signed(bonus)} = <strong>{result.total}</strong> against AC {result.effectiveAc}
          {cover ? ` (${ac} + ${cover} cover)` : ""}:{" "}
          <strong className={result.hit ? "text-emerald-500" : "text-red-500"}>
            {result.critical ? "critical hit! Roll the damage dice twice." : result.hit ? "hit" : result.kept === 1 ? "a natural 1 always misses" : "miss"}
          </strong>
        </Result>
      )}
    </div>
  );
}

function DiceTryIt({ dice, sides, bonus, label }: { dice: number; sides: number; bonus: number; label: string }) {
  const [rolls, setRolls] = useState<number[] | null>(null);
  const total = rolls ? rolls.reduce((a, b) => a + b, 0) + bonus : 0;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium">{label}</p>
        <RollButton onClick={() => setRolls(rollDice(dice, sides))} />
      </div>
      {rolls && (
        <Result>
          {dice}d{sides}: {rolls.join(" + ")}{bonus ? ` ${signed(bonus)}` : ""} = <strong>{total}</strong>
        </Result>
      )}
    </div>
  );
}

function LevelDiceTryIt({ preset, kind }: { preset?: Preset; kind: "sneakAttack" | "cantrip" | "proficiency" }) {
  const [level, setLevel] = useState(num(preset, "level", 1));
  if (kind === "proficiency") {
    return (
      <div>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="Character level" value={level} onChange={setLevel} min={1} max={20} />
        </div>
        <Result>
          At level {level} your proficiency bonus is <strong>{signed(proficiencyBonus(level))}</strong>.
        </Result>
      </div>
    );
  }
  const dice = kind === "sneakAttack" ? sneakAttackDice(level) : cantripDice(level);
  const sides = kind === "sneakAttack" ? 6 : 10;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <NumberField label={kind === "sneakAttack" ? "Rogue level" : "Character level"} value={level} onChange={setLevel} min={1} max={20} />
      </div>
      <DiceTryIt
        key={`${kind}-${level}`}
        dice={dice}
        sides={sides}
        bonus={0}
        label={kind === "sneakAttack" ? `Sneak Attack at level ${level}: ${dice}d6` : `Fire Bolt at level ${level}: ${dice}d10 fire damage`}
      />
    </div>
  );
}

function ConcentrationTryIt({ preset }: { preset?: Preset }) {
  const [damage, setDamage] = useState(num(preset, "damage", 13));
  const [mod, setMod] = useState(num(preset, "mod", 2));
  const [rolls, setRolls] = useState<number[] | null>(null);
  const dc = concentrationDc(damage);
  const result = rolls ? resolveCheck(rolls, "normal", mod, 0, dc) : null;
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Damage taken" value={damage} onChange={(n) => { setDamage(n); setRolls(null); }} min={0} max={200} />
        <NumberField label="Con save bonus" value={mod} onChange={setMod} min={-5} max={15} />
        <RollButton onClick={() => setRolls([rollDie(20), 0])} label="Roll the save" />
      </div>
      <Result>
        DC = the higher of 10 and half of {damage} ({Math.floor(damage / 2)}): <strong>DC {dc}</strong>.
        {result && (
          <>
            {" "}You roll {result.kept} {signed(mod)} = <strong>{result.total}</strong>:{" "}
            <strong className={result.success ? "text-emerald-500" : "text-red-500"}>{result.success ? "the spell holds" : "concentration breaks and the spell ends"}</strong>.
          </>
        )}
      </Result>
    </div>
  );
}

function SpellDcTryIt({ preset }: { preset?: Preset }) {
  const [level, setLevel] = useState(num(preset, "level", 1));
  const [mod, setMod] = useState(num(preset, "mod", 3));
  const prof = proficiencyBonus(level);
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Character level" value={level} onChange={setLevel} min={1} max={20} />
        <NumberField label="Spellcasting modifier" value={mod} onChange={setMod} min={-5} max={10} />
      </div>
      <Result>
        Spell save DC: 8 + {prof} proficiency {signed(mod)} = <strong>{spellSaveDc(prof, mod)}</strong>. Spell attack bonus:{" "}
        <strong>{signed(spellAttackBonus(prof, mod))}</strong>.
      </Result>
    </div>
  );
}

function UpcastTryIt({ preset }: { preset?: Preset }) {
  const [slot, setSlot] = useState(num(preset, "slot", 1));
  const darts = magicMissileDarts(slot);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <NumberField label="Slot level" value={slot} onChange={setSlot} min={1} max={9} />
      </div>
      <DiceTryIt key={darts} dice={darts} sides={4} bonus={darts} label={`Magic Missile with a level ${slot} slot: ${darts} darts of 1d4 + 1`} />
    </div>
  );
}

function PreparedTryIt({ preset }: { preset?: Preset }) {
  const [cls, setCls] = useState<PreparingClass>(str(preset, "cls", "wizard") as PreparingClass);
  const [level, setLevel] = useState(num(preset, "level", 1));
  const [mod, setMod] = useState(num(preset, "mod", 3));
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Class
          <select className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground" value={cls} onChange={(e) => setCls(e.target.value as PreparingClass)}>
            <option value="cleric">Cleric</option>
            <option value="druid">Druid</option>
            <option value="paladin">Paladin</option>
            <option value="wizard">Wizard</option>
          </select>
        </label>
        <NumberField label="Level" value={level} onChange={setLevel} min={1} max={20} />
        <NumberField label="Spellcasting modifier" value={mod} onChange={setMod} min={-5} max={10} />
      </div>
      <Result>
        {cls === "paladin" && level < 2
          ? "Paladins start casting spells at 2nd level."
          : <>You prepare <strong>{preparedSpellCount(cls, level, mod)}</strong> spells{cls === "wizard" ? " from your spellbook" : ""} after each long rest.</>}
      </Result>
    </div>
  );
}

function DeathSavesTryIt() {
  const [state, setState] = useState<DeathSaveState>(DYING);
  const [log, setLog] = useState<number[]>([]);
  const roll = () => {
    const r = rollDie(20);
    setLog((l) => [...l, r]);
    setState((s) => deathSave(s, r));
  };
  const reset = () => { setState(DYING); setLog([]); };
  const dots = (n: number, color: string) =>
    Array.from({ length: 3 }, (_, i) => (
      <span key={i} className={`inline-block h-3 w-3 rounded-full border ${i < n ? color : "border-muted-foreground/40"}`} />
    ));
  const outcome = {
    dying: "Still dying. Roll again at the start of your next turn.",
    stable: "Three successes: you're stable at 0 hit points, unconscious but no longer dying.",
    dead: "Three failures: your character dies.",
    conscious: "A natural 20: you regain 1 hit point and are back in the fight.",
  }[state.outcome];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">Successes {dots(state.successes, "border-emerald-500 bg-emerald-500")}</div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">Failures {dots(state.failures, "border-red-500 bg-red-500")}</div>
        {state.outcome === "dying" ? (
          <RollButton onClick={roll} label="Roll a death save" />
        ) : (
          <Button type="button" size="sm" variant="secondary" onClick={reset}><RotateCcw className="mr-1.5 h-4 w-4" />Start again</Button>
        )}
      </div>
      <Result>
        {log.length ? <>Rolls: {log.join(", ")}. </> : null}
        {log.length ? outcome : "You're at 0 hit points. Roll a d20: 10 or higher is a success."}
      </Result>
    </div>
  );
}

function ExhaustionTryIt({ preset }: { preset?: Preset }) {
  const [level, setLevel] = useState(num(preset, "level", 1));
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Exhaustion level" value={level} onChange={setLevel} min={0} max={6} />
      </div>
      <ol className="mt-3 space-y-1 text-sm">
        {EXHAUSTION_LEVELS.map((effect, i) => (
          <li key={i} className={i < level ? "font-medium" : "text-muted-foreground/60"}>
            {i + 1}. {effect}
          </li>
        ))}
      </ol>
    </div>
  );
}

function MovementTryIt({ preset }: { preset?: Preset }) {
  const [speed, setSpeed] = useState(num(preset, "speed", 30));
  const [difficult, setDifficult] = useState(num(preset, "difficult", 2));
  const r = squaresReachable(speed, difficult);
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField label="Speed (feet)" value={speed} onChange={setSpeed} min={0} max={120} />
        <NumberField label="Difficult squares on the way" value={difficult} onChange={setDifficult} min={0} max={24} />
      </div>
      <Result>
        {speed} feet is {Math.floor(speed / 5)} squares of clear ground. Crossing {r.difficult} difficult square{r.difficult === 1 ? "" : "s"} at 10 feet each leaves room for{" "}
        <strong>{r.clear}</strong> clear square{r.clear === 1 ? "" : "s"}.
      </Result>
    </div>
  );
}

export function RuleTryIt({ kind, preset }: { kind: TryItKind; preset?: Preset }) {
  let body: ReactNode;
  switch (kind) {
    case "check": body = <CheckTryIt preset={preset} />; break;
    case "passive": body = <PassiveTryIt preset={preset} />; break;
    case "attack": body = <AttackTryIt preset={preset} />; break;
    case "dice":
      body = <DiceTryIt dice={num(preset, "dice", 1)} sides={num(preset, "sides", 20)} bonus={num(preset, "bonus", 0)} label={str(preset, "label", "Roll")} />;
      break;
    case "proficiency":
    case "sneakAttack":
    case "cantrip":
      body = <LevelDiceTryIt preset={preset} kind={kind} />; break;
    case "concentration": body = <ConcentrationTryIt preset={preset} />; break;
    case "spellDc": body = <SpellDcTryIt preset={preset} />; break;
    case "upcast": body = <UpcastTryIt preset={preset} />; break;
    case "prepared": body = <PreparedTryIt preset={preset} />; break;
    case "deathSaves": body = <DeathSavesTryIt />; break;
    case "exhaustion": body = <ExhaustionTryIt preset={preset} />; break;
    case "movement": body = <MovementTryIt preset={preset} />; break;
    default: return null;
  }
  return (
    <section className="mt-8 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4" data-testid="rule-try-it">
      <h2 className="mb-3 font-fantasy text-xl font-semibold">Try it</h2>
      {body}
    </section>
  );
}

export default RuleTryIt;

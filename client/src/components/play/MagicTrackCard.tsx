/**
 * The magic track: short one-shots that teach how spellcasting works at a real
 * table (slots and cantrips, attack rolls vs saves, preparing, concentration,
 * upcasting, rituals), played with the player's own caster. Each lesson also
 * carries its rule in plain words, so it can be read before (or instead of)
 * playing. A lesson counts as learned once its rule has fired in play.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Check, ChevronDown, ChevronRight, Lock, Sparkles } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { RULE_EXPLAINERS } from "@shared/rules/ruleExplainers";
import { useStartLesson } from "./LearningPathCard";

interface MagicLesson {
  id: string;
  title: string;
  pitch: string;
  minutes: number;
  state: "learned" | "next" | "locked";
  skipped: boolean;
  classes: string[] | null;
  minLevel: number;
  rules: string[];
  campaign: Record<string, unknown>;
}

interface Hero { id: number; name: string; class: string; level: number | null }

const CASTERS = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];

function fits(l: MagicLesson, h: Hero | undefined) {
  if (!h) return { ok: false, why: "Pick a spellcaster" };
  if (l.classes && !l.classes.includes(h.class.toLowerCase())) return { ok: false, why: `Not for ${h.class}s` };
  if ((h.level ?? 1) < l.minLevel) return { ok: false, why: `Needs level ${l.minLevel}` };
  if (["paladin", "ranger"].includes(h.class.toLowerCase()) && (h.level ?? 1) < 2) return { ok: false, why: `${h.class}s cast from level 2` };
  return { ok: true, why: "" };
}

export function MagicTrackCard({ onStarted }: { onStarted: (campaignId: number) => void }) {
  const { data: chars = [] } = useQuery<Hero[]>({ queryKey: ["/api/characters"] });
  const casters = chars.filter((c) => CASTERS.includes((c.class ?? "").toLowerCase()));
  const [heroId, setHeroId] = useState<number | null>(null);
  useEffect(() => {
    if (heroId == null && casters.length) setHeroId(casters[0].id);
  }, [casters, heroId]);
  const hero = casters.find((c) => c.id === heroId);
  const [openRule, setOpenRule] = useState<string | null>(null);
  const { data } = useQuery<{ learned: number; total: number; lessons: MagicLesson[] }>({
    queryKey: ["/api/learning-path?track=magic"],
    enabled: casters.length > 0,
    staleTime: 0,
  });
  const start = useStartLesson(onStarted);
  const skip = useMutation({
    mutationFn: (id: string) => apiRequest("POST", `/api/learning-path/${id}/skip`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/learning-path?track=magic"] }),
  });

  if (!casters.length || !data) return null;

  return (
    <div className="mb-6 ed-panel p-4" data-testid="magic-track">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="ed-title text-xl flex items-center gap-2"><Sparkles className="h-5 w-5 text-purple-300" /> Learn spellcasting</h2>
        <span className="text-sm text-stone-400">{data.learned} of {data.total}</span>
      </div>
      <p className="mb-3 text-sm text-[var(--ed-muted)]">
        How magic works at a real table, one rule per short adventure, played with your own caster.
      </p>
      {casters.length > 1 && (
        <label className="mb-3 flex items-center gap-2 text-sm">
          <span className="text-[var(--ed-muted)]">Play as</span>
          <select
            className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-card)] px-2 py-1"
            value={heroId ?? ""}
            onChange={(e) => setHeroId(Number(e.target.value))}
            data-testid="magic-track-hero"
          >
            {casters.map((c) => <option key={c.id} value={c.id}>{c.name}, level {c.level ?? 1} {c.class}</option>)}
          </select>
        </label>
      )}
      <div className="space-y-2">
        {data.lessons.map((l) => {
          const f = fits(l, hero);
          const ruleOpen = openRule === l.id;
          return (
            <div
              key={l.id}
              className={l.state === "next"
                ? "rounded-[0.875rem] border border-[var(--ed-gold)] bg-[var(--ed-card)] p-3"
                : "rounded-xl ed-card px-3 py-2.5"}
              data-testid={`magic-lesson-${l.id}`}
            >
              <div className="flex items-center gap-3">
                {l.state === "learned" ? <Check className="h-4 w-4 shrink-0 text-emerald-300" />
                  : l.state === "next" ? <Sparkles className="h-5 w-5 shrink-0 text-amber-300" />
                  : <Lock className="h-4 w-4 shrink-0 text-[var(--ed-muted)]" />}
                <span className="flex-1 min-w-0">
                  <span className={`block ${l.state === "next" ? "font-semibold" : ""}`}>
                    {l.state === "next" ? "Next: " : ""}{l.title}
                    {l.skipped && <span className="ml-1 text-xs text-stone-500">(skipped)</span>}
                  </span>
                  {l.state !== "learned" && <span className="block text-sm text-stone-400">A {l.minutes}-minute one-shot. {l.pitch}</span>}
                </span>
                {l.state !== "learned" && (
                  f.ok ? (
                    <button
                      type="button"
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-amber-300 hover:text-amber-200"
                      disabled={start.isPending}
                      onClick={() => start.mutate({ lesson: l, characterId: hero!.id })}
                      data-testid={`magic-lesson-start-${l.id}`}
                    >
                      Play <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="text-xs text-[var(--ed-muted)]">{f.why}</span>
                  )
                )}
              </div>
              <div className="mt-1 flex gap-3 pl-7">
                <button type="button" className="flex items-center gap-1 text-xs text-[var(--ed-muted)] hover:text-[var(--ed-ink)]" onClick={() => setOpenRule(ruleOpen ? null : l.id)}>
                  <BookOpen className="h-3 w-3" /> {ruleOpen ? "Hide the rule" : "Read the rule"} {ruleOpen ? <ChevronDown className="h-3 w-3" /> : null}
                </button>
                {l.state === "next" && (
                  <button type="button" className="text-xs text-stone-500 hover:text-stone-300" onClick={() => skip.mutate(l.id)}>I know this one, skip it</button>
                )}
              </div>
              {ruleOpen && (
                <div className="mt-2 space-y-2 pl-7 text-sm">
                  {l.rules.map((r) => RULE_EXPLAINERS[r] && (
                    <div key={r}>
                      <span className="font-semibold">{RULE_EXPLAINERS[r].name}.</span> {RULE_EXPLAINERS[r].body}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

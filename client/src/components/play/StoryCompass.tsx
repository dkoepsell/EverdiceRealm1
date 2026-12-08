/**
 * Where the story stands, at the top of the campaign: the chapter, its goal
 * (written when the chapter opened, server/play/story/chapterPlan.ts) and the
 * open threads, at most three, with any deadline. A real DM keeps this in
 * their head; the player shouldn't have to dig through the log for it.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Compass, ChevronDown, ChevronUp, Hourglass } from "lucide-react";
import { dueWords } from "@shared/ledger";

interface PlanLite { chapter: number; title: string; goal: string; place?: string }
interface ThreadLite { id: string; summary: string; dueTurn?: number | null; dueLabel?: string | null }
interface LedgerLite { turn: number; threads: ThreadLite[] }

const FOLD_KEY = "everdice.storyCompass.folded";

export function StoryCompass({ campaignId, chapter, totalChapters, plan }: { campaignId: number; chapter: number; totalChapters: number; plan?: PlanLite | null }) {
  const [folded, setFolded] = useState(() => { try { return window.localStorage.getItem(FOLD_KEY) === "1"; } catch { return false; } });
  const toggle = () => setFolded((f) => { try { window.localStorage.setItem(FOLD_KEY, f ? "0" : "1"); } catch { /* this page only */ } return !f; });
  const { data: ledger } = useQuery<LedgerLite>({ queryKey: [`/api/campaigns/${campaignId}/ledger`], enabled: !!campaignId, staleTime: 15_000 });
  const goal = plan && plan.chapter === chapter ? plan : null;
  const threads = (ledger?.threads ?? []).slice(0, 3);
  if (!goal && !threads.length) return null;
  const turn = (ledger?.turn ?? 0) + 1;
  return (
    <div className="ed-panel mb-4 px-4 py-3" data-testid="story-compass">
      <button type="button" onClick={toggle} className="flex w-full items-center gap-2 text-left" aria-expanded={!folded}>
        <Compass className="h-4 w-4 shrink-0 text-amber-400" />
        <span className="text-xs font-semibold uppercase tracking-widest ed-muted">Chapter {chapter} of {totalChapters}{goal?.title ? ` · ${goal.title}` : ""}</span>
        <span className="ml-auto ed-muted">{folded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}</span>
      </button>
      {!folded && (
        <div className="mt-2 space-y-2 text-sm">
          {goal && (
            <p data-testid="chapter-goal"><span className="font-semibold text-amber-200">Goal:</span> {goal.goal}</p>
          )}
          {threads.length > 0 && (
            <ul className="space-y-1" data-testid="open-threads">
              {threads.map((t) => {
                const due = dueWords(t, turn);
                return (
                  <li key={t.id} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500/70" />
                    <span className="flex-1">{t.summary}</span>
                    {due && (
                      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs ${due === "due now" ? "bg-red-900/60 text-red-200" : "bg-stone-800 text-amber-200"}`}>
                        <Hourglass className="h-3 w-3" />{t.dueLabel ? `${t.dueLabel}, ` : ""}{due}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

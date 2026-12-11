/**
 * Reading a finished adventure as a story (client/src/pages/chronicles.tsx). Fast combat rounds
 * are bookkeeping lines ("You hit the Scout. Brakk: "Again!""); a run of them is folded into one
 * "The fight" block the reader can open, and the companion cheers are left out of the telling.
 */

export interface ChronicleTurn {
  actorName: string | null;
  characterName: string | null;
  choice: string | null;
  narrative: string | null;
  at: string | null;
}

export type ChronicleItem =
  | { kind: "turn"; turn: ChronicleTurn }
  | { kind: "fight"; turns: ChronicleTurn[] };

/** A companion's one-line cheer from a fast round: `Name: "Short line!"` on its own paragraph. */
const BARK = /^\s*[A-Z][\w'’ -]{0,40}:\s*"[^"\n]{1,80}"\s*$/;

/** The narrative without companion cheer paragraphs. */
export function stripBarks(text: string | null): string | null {
  if (!text) return text;
  const kept = text.split(/\n\s*\n/).filter((p) => !BARK.test(p));
  const out = kept.join("\n\n").trim();
  return out || null;
}

/** A fast combat round: a short mechanical line, not a written scene. */
export function isFightRound(turn: ChronicleTurn): boolean {
  const text = stripBarks(turn.narrative) ?? "";
  if (!text || text.length > 280) return false;
  if (/\n\s*\n/.test(text)) return false;
  return true;
}

/** Fold runs of two or more fast rounds into one fight block; strip cheers everywhere. */
export function foldChronicle(turns: ChronicleTurn[]): ChronicleItem[] {
  const items: ChronicleItem[] = [];
  let run: ChronicleTurn[] = [];
  const flush = () => {
    if (run.length >= 2) items.push({ kind: "fight", turns: run });
    else for (const t of run) items.push({ kind: "turn", turn: t });
    run = [];
  };
  for (const raw of turns) {
    const turn = { ...raw, narrative: stripBarks(raw.narrative) };
    if (isFightRound(raw)) { run.push(turn); continue; }
    flush();
    if (turn.choice || turn.narrative) items.push({ kind: "turn", turn });
  }
  flush();
  return items;
}

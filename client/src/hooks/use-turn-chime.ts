/**
 * Play a sound when the turn moves around the table: a soft "next" cue when
 * it passes to another party member, and a brighter bell when it comes to
 * you. While the tab is in the background and it's your turn, the tab title
 * also flashes so a player who wandered off can see it.
 *
 * `turnKey` identifies whose turn it is (a user id, a combatant name); the
 * first value seen is only recorded, so opening the page is silent. Several
 * turn systems (turn order, combat initiative) can change at once, so chimes
 * within a moment of each other play only once, preferring "your turn".
 */
import { useEffect, useRef } from "react";
import { useAudio } from "@/hooks/use-audio";

const PREF_KEY = "everdice:turnChime";

/** Turn sounds are on unless the player switched them off (audio settings). */
export function turnChimeEnabled(): boolean {
  try { return window.localStorage.getItem(PREF_KEY) !== "off"; } catch { return true; }
}
export function setTurnChimeEnabled(on: boolean) {
  try { window.localStorage.setItem(PREF_KEY, on ? "on" : "off"); } catch { /* private mode */ }
}

let lastChime = 0;
let lastWasMine = false;

export function useTurnChime(turnKey: string | number | null | undefined, isMine: boolean, label?: string | null) {
  const { playSfx } = useAudio();
  const prev = useRef<string | number | null | undefined>(undefined);

  useEffect(() => {
    const before = prev.current;
    prev.current = turnKey;
    if (before === undefined || turnKey == null || turnKey === before) return;
    if (!turnChimeEnabled()) return;
    const now = Date.now();
    if (now - lastChime < 1500 && (lastWasMine || !isMine)) return;
    lastChime = now;
    lastWasMine = isMine;
    playSfx(isMine ? "yourTurn" : "turnPass");
    if (isMine) flashTitle("Your turn!");
    else if (label) flashTitle(`${label}'s turn`, 1);
  }, [turnKey, isMine, label, playSfx]);
}

let flashTimer: ReturnType<typeof setInterval> | null = null;

/** Alternate the tab title while the page is hidden; stop when it's seen. */
function flashTitle(text: string, times = Infinity) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (flashTimer) clearInterval(flashTimer);
  const original = document.title.replace(/^(★ .*? · )/, "");
  let on = false;
  let n = 0;
  const stop = () => {
    if (flashTimer) clearInterval(flashTimer);
    flashTimer = null;
    document.title = original;
    document.removeEventListener("visibilitychange", onVisible);
  };
  const onVisible = () => { if (!document.hidden) stop(); };
  document.addEventListener("visibilitychange", onVisible);
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? `★ ${text} · ${original}` : original;
    if (!on && ++n >= times) stop();
  }, 1000);
}

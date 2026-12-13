/**
 * Link-preview tags and crawler text for shared heroes and tales, looked up
 * before index.html is sent (server/static.ts, server/vite.ts). Returns null
 * for any other address, so the caller's normal page tags apply.
 */
import type { PageOverride } from "../../seo";
import { parseSharePath } from "@shared/share";
import { GONE, heroOverride, taleOverride } from "./preview";
import { loadSharedAdventure, loadSharedCharacter } from "./routes";

/** Tags for a shared page, or null when the address isn't one. Never throws. */
export async function shareOverride(url: string): Promise<PageOverride | null> {
  const share = parseSharePath(url);
  if (!share) return null;
  try {
    if (share.kind === "character") {
      const hero = await loadSharedCharacter(share.token);
      return hero ? heroOverride(hero) : GONE;
    }
    const tale = await loadSharedAdventure(share.token);
    return tale ? taleOverride(tale) : GONE;
  } catch (error) {
    // e.g. the share_links table isn't there yet: fall back to the default tags.
    console.error("[share] preview lookup failed:", error);
    return null;
  }
}

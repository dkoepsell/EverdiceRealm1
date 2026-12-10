// Which stored local map belongs to a place, and whether a room name is real.
//
// The campaign view keys each local map as "<location> - Level <chapter>". The old
// lookup matched by substring both ways, so "Everdawn City - Level 15" found the map
// named "Everdawn City - Level 1" and a late chapter showed (and the AI wrote into) a
// map from long ago.

const LEVEL = /\s*-\s*level\s+(\d+)\s*$/i;

function norm(s: string | null | undefined): string {
  return String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function split(s: string): { place: string; level: string | null } {
  const m = s.match(LEVEL);
  return m ? { place: s.slice(0, m.index).trim(), level: m[1] } : { place: s, level: null };
}

/** The map stored for this location key: an exact name first, then a loose match on the
 *  place that never crosses chapters (Level 1 is not Level 15). */
export function findMapForLocation<T extends { mapName?: string | null }>(maps: T[], key: string): T | undefined {
  const want = norm(key);
  if (!want) return undefined;
  const exact = maps.find((m) => norm(m.mapName) === want);
  if (exact) return exact;
  const w = split(want);
  return maps.find((m) => {
    const have = split(norm(m.mapName));
    if (!have.place || !w.place) return false;
    if (have.level !== null && w.level !== null && have.level !== w.level) return false;
    return have.place.includes(w.place) || w.place.includes(have.place);
  });
}

/** Names that only stand in for "no name yet" — the prompt's old fallback, which the AI
 *  then echoed back as the room's name — or that copy the schema's instructions. */
export function isPlaceholderRoomName(name: string | null | undefined): boolean {
  const n = norm(name);
  if (!n) return true;
  return /^(the )?unknown (chamber|room|area|location|place)$/.test(n)
    || n === "unknown"
    || n.startsWith("room or area name");
}

/** Is this place one a dungeon map describes — underground or walled-in rooms and
 *  passages? A city, a tavern, a hall, a forest is not: there the story says what the
 *  place is, and a generated dungeon map must neither be drawn nor bind the narration.
 *  Read from the place name (the story's location), not the narration. */
export function isDungeonPlace(location: string | null | undefined): boolean {
  const s = String(location ?? "").trim();
  if (!s) return false;
  return DUNGEON_WORDS.test(s.toLowerCase());
}
// Any of these anywhere in the name wins: "Vault beneath the Hall" is a vault, not a hall.
const DUNGEON_WORDS = /\b(dungeons?|crypts?|tombs?|catacombs?|ossuar(y|ies)|mausoleums?|barrows?|undercrofts?|sewers?|drains?|cisterns?|caves?|caverns?|grottos?|tunnels?|mines?|underdark|labyrinths?|chambers?|vaults?|cellars?|corridors?|passages?|prisons?|cells?|lairs?|oubliettes?|depths)\b/;

/**
 * Where and when a campaign scene is, taken from what the game records, in
 * this order:
 *
 *   1. The campaign map: the hex the party is on (campaign_exploration_state
 *      and _hexes), its terrain type and its lighting tags (sunlit, moonlit,
 *      torch-lit, dark).
 *   2. The world map: a world location whose name matches where the story says
 *      you are, and its type (city, town, village, dungeon, ruins...).
 *   3. The story text, only when neither map knows the place.
 *
 * Time of day: the hex's lighting tag if it has one, else an explicit time in
 * the current narration ("by moonlight", "at dawn"). The campaign keeps no
 * clock of its own, so when neither says, the scene says the time isn't
 * recorded and draws plain daylight.
 */
import { pickScene, type SceneKind } from "./scenes";

export type Light = "day" | "dawn" | "dusk" | "night" | "dark";
export type PlaceSource = "campaign map" | "world map" | "story";
export type TimeSource = "campaign map" | "story" | "not recorded";

export interface ExplorationData {
  state?: { currentHexQ?: number | null; currentHexR?: number | null } | null;
  hexes?: Array<{ q: number; r: number; terrainType?: string | null; locationName?: string | null; hexMeta?: { environmentTags?: string[] | null } | null }>;
}
export interface WorldLocationLite { name: string; locationType?: string | null }

export interface Place {
  kind: SceneKind;
  name: string;
  /** The map's own word for it ("Forest", "Tavern", "Village"). */
  terrain?: string;
  source: PlaceSource;
  light: Light;
  timeSource: TimeSource;
}

/** Every terrain the campaign map can hold (server/narrativeHexParser.ts), to a scene. */
const TERRAIN: Record<string, SceneKind> = {};
const put = (kind: SceneKind, names: string) => names.split(",").forEach((n) => { TERRAIN[n.trim().toLowerCase()] = kind; });
put("tavern", "Tavern, Inn");
put("town", "Village, Town, City, Street, Square, Plaza, Market, Shop, Alley, Courtyard, Gate, Gatehouse, Warehouse, Stable, House, Cottage, Hut, Cabin, Garden, Farmland, Orchard, Castle, Keep, Fortress, Battlements, Rampart, Wall, Tower");
put("shore", "Dock, Harbor, Pier, Beach, Coast, Shore, Lake, River, Stream, Brook, Creek, Pond, Pool, Waterfall, Island, Ford");
put("crypt", "Crypt, Tomb, Catacomb");
put("graveyard", "Cemetery, Graveyard");
put("cave", "Cave, Cavern, Mine, Shaft, Tunnel");
put("dungeon", "Dungeon, Corridor, Chamber, Passage, Cellar, Basement, Room, Hall, Throne Room, Library, Attic, Building");
put("ruins", "Ruins");
put("temple", "Temple, Shrine, Chapel, Cathedral, Sanctuary, Altar");
put("camp", "Camp, Campsite");
put("forest", "Forest, Grove, Thicket, Clearing");
put("swamp", "Swamp, Marsh, Bog");
put("desert", "Desert, Dunes");
put("snow", "Snowfield, Tundra, Glacier");
put("mountain", "Mountain, Peak, Cliff, Ridge, Slope, Canyon, Ravine, Hills, Hillside, Valley, Volcano, Lava Field");
put("road", "Road, Path, Trail, Track, Crossroads, Bridge, Plains, Grassland, Meadow, Field, Battlefield");

/** World-map location types (shared/schema.ts worldLocations.locationType). */
const WORLD: Record<string, SceneKind> = {
  city: "town", town: "town", village: "town", capital: "town", fortress: "town", castle: "town", port: "shore", harbor: "shore",
  dungeon: "dungeon", ruins: "ruins", shrine: "temple", temple: "temple", cave: "cave", tower: "town", landmark: "road",
  forest: "forest", swamp: "swamp", desert: "desert", mountain: "mountain", camp: "camp", tavern: "tavern", inn: "tavern",
};

export function sceneForTerrain(terrain: string | null | undefined): SceneKind | null {
  return terrain ? TERRAIN[terrain.trim().toLowerCase()] ?? null : null;
}

function lightFromTags(tags: string[] | null | undefined): Light | null {
  const t = new Set((tags ?? []).map((x) => String(x).toLowerCase()));
  if (t.has("moonlit")) return "night";
  if (t.has("dark")) return "dark";
  if (t.has("sunlit")) return "day";
  if (t.has("torch-lit")) return "night";
  return null;
}

/** An explicit time in the narration, or null. Only clear words count. */
export function lightFromText(text: string | null | undefined): Light | null {
  const s = String(text ?? "").toLowerCase();
  if (!s) return null;
  if (/\b(dawn|daybreak|sunrise|first light|cock'?s? crow)\b/.test(s)) return "dawn";
  if (/\b(dusk|sunset|twilight|nightfall|gloaming)\b/.test(s)) return "dusk";
  if (/\b(midnight|moonlight|moonlit|by the moon|under the stars|starlight|night sky|the night|tonight|at night)\b/.test(s)) return "night";
  if (/\b(noon|midday|morning sun|afternoon|broad daylight|in the sun)\b/.test(s)) return "day";
  return null;
}

const INSIDE = new Set<string>(["crypt", "dungeon", "temple", "tavern", "cave", "mine"]);

export function resolvePlace(opts: {
  location: string;
  narrative?: string | null;
  sceneType?: string | null;
  exploration?: ExplorationData | null;
  worldLocations?: WorldLocationLite[] | null;
}): Place {
  const loc = (opts.location || "").trim();
  const ex = opts.exploration;
  const q = ex?.state?.currentHexQ, r = ex?.state?.currentHexR;
  const hex = q != null && r != null ? ex?.hexes?.find((h) => h.q === q && h.r === r) : undefined;
  const fromText = lightFromText(opts.narrative);

  const time = (tags?: string[] | null): Pick<Place, "light" | "timeSource"> => {
    const fromTags = lightFromTags(tags);
    if (fromTags) return { light: fromTags, timeSource: "campaign map" };
    if (fromText) return { light: fromText, timeSource: "story" };
    return { light: "day", timeSource: "not recorded" };
  };

  // 0. The campaign hex doesn't name a place of its own, so the name shown is
  //    the story's. When that name is a room or a building's inside (a chamber,
  //    a crypt, a tavern), draw that room, not the hex's town or forest around
  //    it: the picture and its caption must describe the same place. (A hex
  //    that names its own place still beats stale story text, below.)
  const insideKind = loc && !hex?.locationName ? pickScene(loc, null, null) : null;
  if (insideKind && INSIDE.has(insideKind)) {
    return { kind: insideKind, name: loc, source: "story", ...time(hex?.hexMeta?.environmentTags) };
  }
  // 1. The campaign map.
  const hexKind = sceneForTerrain(hex?.terrainType);
  if (hex && hexKind) {
    return { kind: hexKind, name: hex.locationName || loc || hex.terrainType || "", terrain: hex.terrainType ?? undefined, source: "campaign map", ...time(hex.hexMeta?.environmentTags) };
  }
  // 2. The world map, by name.
  const lower = loc.toLowerCase();
  const world = lower ? opts.worldLocations?.find((w) => w.name && (w.name.toLowerCase() === lower || lower.includes(w.name.toLowerCase()))) : undefined;
  const worldKind = world?.locationType ? WORLD[world.locationType.toLowerCase()] : undefined;
  if (world && worldKind) {
    // Inside a town, the story can still put you in its tavern or temple.
    const inside = pickScene(loc, opts.narrative, opts.sceneType);
    const kind = worldKind === "town" && (inside === "tavern" || inside === "temple") ? inside : worldKind;
    return { kind, name: world.name, terrain: world.locationType ?? undefined, source: "world map", ...time(hex?.hexMeta?.environmentTags) };
  }
  // 3. The story.
  return { kind: pickScene(loc, opts.narrative, opts.sceneType), name: loc, source: "story", ...time(hex?.hexMeta?.environmentTags) };
}

export const LIGHT_LABEL: Record<Light, string> = { day: "Daylight", dawn: "Dawn", dusk: "Dusk", night: "Night", dark: "In darkness" };

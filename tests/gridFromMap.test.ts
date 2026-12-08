/**
 * The campaign battle map is cut from the campaign's own local map and carries
 * the place and light, so the battle map and the graphical scene agree.
 *   npx tsx tests/gridFromMap.test.ts
 */
import { buildCampaignBattle, carveFromLocalMap, envFor, lightFor, terrainForTile, type LocalMapLite } from "../shared/rules/gridFromMap";
import { syncCampaignGrid } from "../server/play/tactical/campaign";
import { isSolid, reachableCells } from "../shared/rules/grid";
import { settingLook } from "../client/src/expansions/graphical/pixel/battle";

let checks = 0, failures = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  if (!ok) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); }
  else console.log(`  ✓ ${name}`);
}

/** A 20x14 room: walls round the edge, a pillar, a pool, a locked door on the east wall. */
function room(): LocalMapLite {
  const tiles = Array.from({ length: 14 }, (_, y) => Array.from({ length: 20 }, (_, x) => ({
    type: x === 0 || y === 0 || x === 19 || y === 13 ? (x === 19 && y === 7 ? "door_locked" : "wall")
      : x === 10 && y === 5 ? "pillar" : (x >= 12 && x <= 13 && y >= 9 && y <= 10) ? "water" : "floor",
  })));
  return { tiles, playerPosition: { x: 4, y: 7 }, environment: "dungeon", lighting: "dark", name: "Unknown Chamber" };
}

const party = [{ id: "pc:1", name: "Thessaly" }, { id: "npc:Aldric", name: "Aldric" }];
const foes = [
  { id: "foe:Scout 1", name: "Scout 1", zone: "engaged" as const },
  { id: "foe:Scout 2", name: "Scout 2", zone: "near" as const },
  { id: "foe:Scout 3", name: "Scout 3", zone: "far" as const },
];

console.log("\nSetting");
{
  check("a chamber is indoors even if the narration mentions a street", envFor({ place: "Unknown Chamber", text: "Shouts carry in from the street outside." }) === "dungeon");
  check("the local map's own environment wins", envFor({ mapEnv: "Cave", place: "Unknown Chamber" }) === "cave");
  check("a street is a town", envFor({ place: "Lantern Street" }) === "town");
  check("narration of darkness makes it dark", lightFor({ text: "In darkness, blades whisper.", env: "town" }) === "dark");
  check("the map's lighting word wins over the narration", lightFor({ lighting: "moonlit", text: "broad daylight", env: "wilds" }) === "night");
  check("indoors defaults to dark, outdoors to day", lightFor({ env: "dungeon" }) === "dark" && lightFor({ env: "forest" }) === "day");
}

console.log("\nTerrain from tiles");
{
  check("walls are walls", terrainForTile("wall", "dungeon") === "#");
  check("forest walls are trees", terrainForTile("wall", "forest") === "T");
  check("a locked door blocks", terrainForTile("door_locked", "dungeon") === "#");
  check("an open door is passable", terrainForTile("door", "dungeon") === ".");
  check("water is difficult terrain", terrainForTile("water", "dungeon") === "~");
  check("pillars give cover", terrainForTile("pillar", "dungeon") === "o");
}

console.log("\nCut from the local map");
{
  const c = carveFromLocalMap(room(), "dungeon")!;
  check("a 16 x 11 window", c.w === 16 && c.h === 11, `${c.w}x${c.h}`);
  check("the party's square is where the map says, inside the window", c.start.x + c.origin.x === 4 && c.start.y + c.origin.y === 7);
  check("the room's west wall is on the map", c.terrain.every((row) => c.origin.x > 0 || row[0] === "#"));
  check("the pillar is where the map has it", c.terrain[5 - c.origin.y][10 - c.origin.x] === "o");
  check("no map, no carving", carveFromLocalMap(null, "dungeon") === null && carveFromLocalMap({ tiles: room().tiles }, "dungeon") === null);
  const cramped: LocalMapLite = { tiles: Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ({ type: x === 3 && y === 3 ? "floor" : "wall" }))), playerPosition: { x: 3, y: 3 } };
  check("too little ground to fight on falls back", carveFromLocalMap(cramped, "dungeon") === null);
}

console.log("\nThe battle");
{
  const g = buildCampaignBattle({ seed: 7, party, foes, map: room(), place: "Unknown Chamber", text: "Shouts from the street." });
  check("built from the campaign map, labelled with the place and light", g.setting?.source === "campaign map" && g.setting.place === "Unknown Chamber" && g.setting.light === "dark" && g.theme === "crypt", JSON.stringify(g.setting));
  const me = g.tokens.find((t) => t.id === "pc:1")!;
  check("you stand on your square from the local map", me.x + g.setting!.origin!.x === 4 && me.y + g.setting!.origin!.y === 7);
  check("nobody stands in a wall", g.tokens.every((t) => !isSolid(g, t)));
  check("no two tokens share a square", new Set(g.tokens.map((t) => `${t.x},${t.y}`)).size === g.tokens.length);
  const engaged = g.tokens.find((t) => t.id === "foe:Scout 1")!;
  check("an engaged foe is next to the party", g.tokens.some((t) => t.side === "party" && Math.max(Math.abs(t.x - engaged.x), Math.abs(t.y - engaged.y)) === 1));
  const d = (id: string) => { const t = g.tokens.find((x) => x.id === id)!; return Math.max(Math.abs(t.x - me.x), Math.abs(t.y - me.y)); };
  check("near is closer than far", d("foe:Scout 2") < d("foe:Scout 3"), `${d("foe:Scout 2")} vs ${d("foe:Scout 3")}`);
  check("you can walk somewhere", reachableCells(g, "pc:1").length > 0);

  const noMap = buildCampaignBattle({ seed: 7, party, foes, place: "Lantern Street", text: "By moonlight" });
  check("no local map: generated, but still the right setting", noMap.setting?.source === "story" && noMap.setting.env === "town" && noMap.setting.light === "night" && noMap.theme === "wilds");
}

console.log("\nOld maps and the views");
{
  const old = buildCampaignBattle({ seed: 1, party, foes, theme: "wilds" });
  delete (old as any).setting;
  const seats = party.map((p) => ({ ...p, speed: 30, reachFt: 5, down: false }));
  const re = syncCampaignGrid(old, { seed: 2, party: seats, foes: [{ name: "Scout 1", zone: "near" }], map: room(), place: "Unknown Chamber", rebuildUnset: true });
  check("a fight's map made before settings is rebuilt from the local map", re.setting?.source === "campaign map");
  const kept = syncCampaignGrid(re, { seed: 3, party: seats, foes: [{ name: "Scout 1", zone: "near" }], rebuildUnset: true });
  check("a map with a setting keeps its squares", JSON.stringify(kept.terrain) === JSON.stringify(re.terrain));
  const look = settingLook(re);
  check("the renderer draws it dark, with no daytime sky", look.dark >= 0.5 && look.sky === null && look.carryLight);
  const street = settingLook({ theme: "wilds", setting: { env: "town", light: "night", source: "story" } });
  check("a town at night: dark sky, stars, the party's light", street.sky !== null && street.stars && street.carryLight && street.dark > 0.3);
  check("maps without a setting look as before", settingLook({ theme: "wilds" }).dark === 0 && settingLook({ theme: "crypt" }).sconces);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

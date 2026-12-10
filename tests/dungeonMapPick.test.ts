import assert from "node:assert/strict";
import { findMapForLocation, isPlaceholderRoomName } from "../shared/dungeonMapPick";

const maps = [
  { id: 3, mapName: "Everdawn City - Level 1" },
  { id: 2, mapName: "Weavers' Hall - Level 15" },
  { id: 1, mapName: "Old Crypt" },
];
// The bug: Level 15 must not match Level 1.
assert.equal(findMapForLocation(maps, "Everdawn City - Level 15"), undefined);
assert.equal(findMapForLocation(maps, "Everdawn City - Level 1")?.id, 3);
assert.equal(findMapForLocation(maps, "everdawn city  - level 1")?.id, 3);
assert.equal(findMapForLocation(maps, "Weavers' Hall - Level 15")?.id, 2);
// Loose place match still works when the levels agree or one side has none.
assert.equal(findMapForLocation(maps, "The Old Crypt - Level 4")?.id, 1);
assert.equal(findMapForLocation(maps, ""), undefined);

assert.ok(isPlaceholderRoomName("Unknown Chamber"));
assert.ok(isPlaceholderRoomName("the unknown room"));
assert.ok(isPlaceholderRoomName(""));
assert.ok(isPlaceholderRoomName(undefined));
assert.ok(isPlaceholderRoomName("Room or area name matching the narrative location"));
assert.ok(!isPlaceholderRoomName("Archive beneath the Weavers' Hall"));
console.log("dungeonMapPick: all passed");

// Only real dungeons get a binding dungeon map.
import { isDungeonPlace } from "../shared/dungeonMapPick";
for (const p of ["Everdawn City, The Heartlands", "The Weavers' Hall", "The Gilded Flagon Inn", "Thornwood Forest", "Market Square", "", null])
  assert.ok(!isDungeonPlace(p as any), `not a dungeon: ${p}`);
for (const p of ["The Sunken Crypt", "Vault beneath the Hall", "Goblin Caves", "Old City Sewers", "Dungeon of Ash - Level 2", "The Hidden Chamber"])
  assert.ok(isDungeonPlace(p), `a dungeon: ${p}`);
console.log("isDungeonPlace: all passed");

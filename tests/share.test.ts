/**
 * Shareable hero and tale pages (shared/share.ts, server/play/share/preview.ts,
 * server/seo.ts): what a stranger with the link can see, and what a pasted
 * link previews as. Sharing is opt-in; these check that the public shape never
 * carries private fields.
 *
 * Run with: npx tsx tests/share.test.ts
 */
import {
  adventureShareMeta,
  characterShareMeta,
  isShareToken,
  parseSharePath,
  safeImagePath,
  sharePath,
  toPublicAdventure,
  toPublicCharacter,
} from "../shared/share";
import { metaForPath, sitemapPaths } from "../shared/seo";
import { GONE, heroOverride, taleOverride } from "../server/play/share/preview";
import { renderIndexHtml } from "../server/seo";

let failures = 0;
let checks = 0;
function ok(name: string, cond: boolean, detail = "") {
  checks++;
  if (!cond) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); } else console.log(`  ✓ ${name}`);
}

const characterRow = {
  id: 41, userId: 7, name: "Mira Ashvale", race: "Half-Elf", class: "Rogue", subclass: "thief", level: 3,
  background: "Criminal", alignment: "Chaotic Good",
  strength: 8, dexterity: 17, constitution: 12, intelligence: 13, wisdom: 10, charisma: 14,
  hitPoints: 4, maxHitPoints: 21, armorClass: 14,
  gold: 912, silver: 3, equipment: ["Thieves' tools"], consumables: [{ name: "Potion" }],
  backgroundStory: "My secret: I sold out my brother.", appearance: "A scar", engagementKind: "campaign", engagementId: 9,
  portraitUrl: "/objects/portraits/abc-123.png", email: "someone@example.com",
};

console.log("Links");
ok("token shape", isShareToken("AbCdEfGhIjKlMnOpQrStUv") && !isShareToken("short") && !isShareToken("has space in it here!!"));
ok("hero path", sharePath("character", "AbCdEfGhIjKlMnOpQrStUv") === "/hero/AbCdEfGhIjKlMnOpQrStUv");
ok("parse hero", parseSharePath("/hero/AbCdEfGhIjKlMnOpQrStUv?utm=x")?.kind === "character");
ok("parse tale", parseSharePath("/tale/AbCdEfGhIjKlMnOpQrStUv/")?.kind === "adventure");
ok("not a share path", parseSharePath("/hero/../../etc") === null && parseSharePath("/heroes/AbCdEfGhIjKlMnOpQrStUv") === null);
ok("share pages are noindex and out of the sitemap", !metaForPath("/hero/AbCdEfGhIjKlMnOpQrStUv").indexable && !sitemapPaths().some((p) => p.startsWith("/hero") || p.startsWith("/tale")));

console.log("Images");
ok("site images pass", safeImagePath("/objects/portraits/a-b_c.png") === "/objects/portraits/a-b_c.png");
ok("https passes", safeImagePath("https://cdn.example.com/x.png") === "https://cdn.example.com/x.png");
ok("http, javascript and quotes don't", [
  "http://x.com/a.png", "javascript:alert(1)", '/objects/a.png" onload="x', "/objects/../secret", "/api/me",
].every((u) => safeImagePath(u) === null));

console.log("A shared hero shows only the public fields");
const hero = toPublicCharacter(characterRow);
const json = JSON.stringify(hero);
for (const leak of ["912", "someone@example.com", "secret", "Thieves", "Potion", "scar", "userId", "\"id\"", "engagement", "hitPoints\":4"]) {
  ok(`no ${leak}`, !json.includes(leak), json);
}
ok("keeps what makes it a hero", hero.name === "Mira Ashvale" && hero.class === "Rogue" && hero.level === 3 && hero.abilities.dexterity === 17 && hero.maxHitPoints === 21);
ok("bad portrait dropped", toPublicCharacter({ ...characterRow, portraitUrl: "javascript:x" }).portraitUrl === null);
ok("level clamped", toPublicCharacter({ ...characterRow, level: 99 }).level === 20);

console.log("A shared tale leaves out player account names");
const campaign = {
  id: 9, userId: 7, title: "The Drowned Bell", description: "A bell rings under the lake.",
  isCompleted: true, completedAt: "2026-12-01T20:15:00.000Z", coverImageUrl: "/objects/covers/bell.png",
  mainHook: "private premise", worldState: { completion: { earnedTitle: "Bellbreaker", endingType: "bittersweet", epilogue: "The lake went still.", secretNote: "x" } },
};
const story = {
  beginsPartway: false,
  chapters: [{ key: "chapter-1-1", chapterNumber: 1, title: "Chapter 1", turns: [
    { actorName: "dkoepsell_real", characterName: "Mira Ashvale", choice: "Dive", narrative: "Cold water.", at: "2026-11-30T03:00:00Z" },
  ] }],
};
const tale = toPublicAdventure(campaign, [characterRow, null], story);
const taleJson = JSON.stringify(tale);
ok("no account name", !taleJson.includes("dkoepsell_real"));
ok("no turn times", !taleJson.includes("03:00"));
ok("no private premise or ids", !taleJson.includes("private premise") && !taleJson.includes("secretNote") && !taleJson.includes("userId"));
ok("party shows only name, race, class, level", JSON.stringify(tale.party) === JSON.stringify([{ name: "Mira Ashvale", race: "Half-Elf", class: "Rogue", level: 3 }]));
ok("turn told under the character", tale.chapters[0].turns[0].characterName === "Mira Ashvale" && tale.chapters[0].turns[0].choice === "Dive");
ok("completed date only", tale.completedAt === "2026-12-01");

console.log("Link previews");
const template = `<!DOCTYPE html><html><head><meta charset="UTF-8" /><title>x</title><meta property="og:image" content="old" /></head><body><div id="root"></div></body></html>`;
const heroHtml = renderIndexHtml(template, "/hero/AbCdEfGhIjKlMnOpQrStUv", heroOverride(hero));
ok("hero title", heroHtml.includes("<title>Mira Ashvale, Level 3 Half-Elf Rogue | Realm of Everdice</title>"));
ok("hero portrait is the preview, absolute", heroHtml.includes('property="og:image" content="https://realmofeverdice.com/objects/portraits/abc-123.png"'));
ok("square portrait previews small", heroHtml.includes('name="twitter:card" content="summary"'));
ok("hero page noindex", heroHtml.includes('content="noindex"') && !heroHtml.includes("canonical"));
ok("hero og type profile", heroHtml.includes('property="og:type" content="profile"'));
ok("hero text for crawlers", heroHtml.includes("<h1>Mira Ashvale</h1>") && heroHtml.includes("DEX 17"));
ok("old tags gone", !heroHtml.includes('content="old"'));
const noPortrait = renderIndexHtml(template, "/hero/AbCdEfGhIjKlMnOpQrStUv", heroOverride({ ...hero, portraitUrl: null }));
ok("no portrait: the large default card", noPortrait.includes("/og/realm-of-everdice.jpg") && noPortrait.includes("summary_large_image"));
const evil = heroOverride(toPublicCharacter({ ...characterRow, name: '<script>alert("x")</script>' }));
const evilHtml = renderIndexHtml(template, "/hero/AbCdEfGhIjKlMnOpQrStUv", evil);
ok("names are escaped", !evilHtml.includes("<script>alert") && evilHtml.includes("&lt;script&gt;"));
ok("description says what it is", characterShareMeta(hero).description.startsWith("Meet Mira Ashvale, a half-elf rogue of level 3"));

const taleHtml = renderIndexHtml(template, "/tale/AbCdEfGhIjKlMnOpQrStUv", taleOverride(tale));
ok("tale title", taleHtml.includes("<title>The Drowned Bell: a finished adventure | Realm of Everdice</title>"));
ok("cover art previews large", taleHtml.includes("https://realmofeverdice.com/objects/covers/bell.png") && taleHtml.includes("summary_large_image"));
ok("tale description", adventureShareMeta(tale).description.startsWith("A bell rings under the lake."));
const goneHtml = renderIndexHtml(template, "/hero/AbCdEfGhIjKlMnOpQrStUv", GONE);
ok("turned-off link says so, noindex", goneHtml.includes("shared any more") && goneHtml.includes("noindex"));

console.log(`\n${checks - failures}/${checks} passed`);
if (failures) process.exit(1);

/**
 * Backfill: starting skill proficiencies for characters that have none.
 * Run with: npx tsx scripts/backfill-skill-proficiencies.ts [--dry-run] [--user <username>]
 *
 * Until shared/rules/proficiencies.ts, no character-creation path assigned
 * skill proficiencies, so most player characters rolled every check with no
 * proficiency bonus (and Rogue Expertise did nothing). This gives each
 * character with an empty skills list the PHB starting set for its class,
 * background and race, the same set a new character now gets.
 *
 * - Only touches rows whose skills are null or empty: a list someone chose
 *   (a pregen, an edited sheet) is left alone. Safe to re-run.
 * - No schema change: characters.skills already exists.
 * - --dry-run prints what would change and writes nothing. --user limits it
 *   to one player's characters, by username.
 */

import "./loadEnv"; // must stay first: loads .env before server/db reads DATABASE_URL
import { db } from "../server/db";
import { characters, users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { defaultSkillProficiencies, hasNoSkills } from "@shared/rules/proficiencies";

const dryRun = process.argv.includes("--dry-run");
const userArg = (() => { const i = process.argv.indexOf("--user"); return i > 0 ? process.argv[i + 1] : null; })();

async function main() {
  let rows = await db.select().from(characters);
  if (userArg) {
    const [u] = await db.select().from(users).where(eq(users.username, userArg));
    if (!u) { console.error(`No user named ${userArg}`); process.exit(1); }
    rows = rows.filter((c) => c.userId === u.id);
  }
  let updated = 0;
  for (const c of rows) {
    if (!hasNoSkills(c.skills)) continue;
    const skills = defaultSkillProficiencies(c as any);
    console.log(`${dryRun ? "[dry run] " : ""}#${c.id} ${c.name} (${c.race} ${c.class} ${c.level}, ${c.background ?? "no background"}): ${skills.join(", ")}`);
    if (!dryRun) await db.update(characters).set({ skills }).where(eq(characters.id, c.id));
    updated++;
  }
  console.log(`${dryRun ? "[dry run] " : ""}${rows.length} characters checked, ${updated} given starting skill proficiencies`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Read-only: what's actually stored in characters' skills, and whether the
 * check code recognizes each entry as a proficiency. Writes nothing.
 *
 *   npx tsx scripts/inspect-skills.ts                 summary over every character
 *   npx tsx scripts/inspect-skills.ts --find justin   accounts whose username, display
 *                                                     name, Discord name or email match,
 *                                                     and each of their characters in full
 *
 * An entry counts as recognized when checkModifier() treats the character as
 * proficient in that skill, i.e. the same test a real roll uses.
 */
import "./loadEnv"; // must stay first: loads .env before server/db reads DATABASE_URL
import { db } from "../server/db";
import { characters, users } from "@shared/schema";
import { checkModifier, normalizeSkill } from "@shared/rules/checks";

const i = process.argv.indexOf("--find");
const find = i > 0 ? String(process.argv[i + 1] ?? "").toLowerCase() : null;

function recognized(c: any, entry: string): boolean {
  const key = normalizeSkill(entry);
  if (!key || key === "attack") return false;
  try { return checkModifier({ ...c, skills: [entry] }, key).proficient; } catch { return false; }
}

async function main() {
  const allUsers = await db.select().from(users);
  const chars = await db.select().from(characters);
  const byUser = new Map(allUsers.map((u) => [u.id, u]));

  if (find) {
    const hits = allUsers.filter((u) => [u.username, u.displayName, u.discordUsername, u.email].some((v) => String(v ?? "").toLowerCase().includes(find)));
    if (!hits.length) console.log(`No account matches "${find}" in username, display name, Discord name or email.`);
    for (const u of hits) {
      console.log(`\nUser #${u.id} username="${u.username}" display="${u.displayName ?? ""}" discord="${u.discordUsername ?? ""}"`);
      for (const c of chars.filter((c) => c.userId === u.id)) {
        const skills = Array.isArray(c.skills) ? c.skills : [];
        console.log(`  #${c.id} ${c.name} (${c.race} ${c.class} ${c.level}, ${c.background ?? "no background"})`);
        console.log(`    stored: ${JSON.stringify(c.skills)}`);
        for (const s of skills) console.log(`    ${recognized(c, String(s)) ? "OK " : "NO "} "${s}"`);
      }
    }
  }

  // Summary over everyone: which stored entries the check code can't match.
  let entries = 0, bad = 0, charsAllBad = 0;
  const unmatched = new Map<string, number>();
  for (const c of chars) {
    const skills = Array.isArray(c.skills) ? c.skills.map(String) : [];
    let ok = 0;
    for (const s of skills) {
      entries++;
      if (recognized(c, s)) ok++;
      else { bad++; unmatched.set(s, (unmatched.get(s) ?? 0) + 1); }
    }
    if (skills.length && !ok) charsAllBad++;
  }
  console.log(`\n${chars.length} characters, ${entries} stored skill entries, ${bad} not recognized as a proficiency.`);
  console.log(`${charsAllBad} characters have skills stored but none recognized (they roll with no proficiency).`);
  if (unmatched.size) {
    console.log("Most common unrecognized entries:");
    for (const [s, n] of Array.from(unmatched.entries()).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${n}x ${JSON.stringify(s)}`);
  }
  void byUser;
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });

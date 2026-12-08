/**
 * Read-only: how one campaign is actually pacing. Writes nothing.
 *
 *   npx tsx scripts/inspect-campaign.ts --find "unwanted succession"
 *
 * Prints the chapter state (current vs total, gates, the turn counter the
 * chapter gate and hard cap read, gate entries in the narrative log), the
 * director's recent beats, what the story state remembers (NPCs, quests), and
 * from the turn log: turns per chapter and scene type, and every ability check
 * with its skill, modifier, total, DC and result.
 */
import "./loadEnv"; // must stay first: loads .env before server/db reads DATABASE_URL
import { db } from "../server/db";
import { campaigns, campaignParticipants, campaignSessions, campaignTurnLog, characters } from "@shared/schema";
import { asc, eq } from "drizzle-orm";

const i = process.argv.indexOf("--find");
const find = i > 0 ? String(process.argv[i + 1] ?? "").toLowerCase() : "";

const short = (v: unknown, n = 140) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };

async function main() {
  if (!find) { console.log('Usage: npx tsx scripts/inspect-campaign.ts --find "campaign title"'); return; }
  const all = await db.select().from(campaigns);
  const hits = all.filter((c: any) => String(c.title ?? "").toLowerCase().includes(find) || String(c.id) === find);
  if (!hits.length) { console.log(`No campaign title matches "${find}".`); return; }
  for (const c of hits as any[]) {
    console.log(`\n=== Campaign #${c.id} "${c.title}" (owner user #${c.userId})`);
    console.log(`chapter ${c.currentSession} of ${c.totalChapters} · length=${c.campaignLength} · pacingMode=${c.pacingMode ?? c.storyPacing ?? "-"} · flags=${short(c.engagementFlags, 400)}`);
    console.log(`campaignQuestion: ${short(c.campaignQuestion, 200)}`);
    for (const g of Array.isArray(c.chapterGates) ? c.chapterGates : []) console.log(`  gate ch${g.chapter}: ${short(g, 220)}`);
    const log = Array.isArray(c.narrativeLog) ? c.narrativeLog : [];
    const gates = log.filter((e: any) => e.type === "chapter_gate");
    console.log(`narrativeLog: ${log.length} entries, ${gates.length} chapter_gate entries`);
    for (const e of gates) console.log(`  ${e.timestamp ?? ""} ch${e.chapter} turnsAtGate=${e.turnsAtGate ?? "-"} — ${short(e.stakeReason ?? e.xpReason, 120)}`);

    const parts = await db.select().from(campaignParticipants).where(eq(campaignParticipants.campaignId, c.id));
    for (const pt of parts as any[]) {
      if (!pt.characterId) continue;
      const [ch] = await db.select().from(characters).where(eq(characters.id, pt.characterId));
      if (ch) console.log(`party: #${ch.id} ${ch.name} (${ch.race} ${ch.class} ${ch.level}) exhaustionLevel=${(ch as any).exhaustionLevel ?? 0} hp=${ch.hitPoints}/${ch.maxHitPoints} conditions=${short((ch as any).conditions ?? null)}`);
    }

    const sessions = await db.select().from(campaignSessions).where(eq(campaignSessions.campaignId, c.id)).orderBy(asc(campaignSessions.sessionNumber));
    for (const s of sessions as any[]) {
      const st = s.storyState ?? {};
      console.log(`\n-- session #${s.id} number=${s.sessionNumber} completed=${s.isCompleted} location="${s.location ?? ""}" scene=${s.sceneType ?? "-"} updated=${s.updatedAt ?? s.createdAt}`);
      console.log(`   turnsInChapter=${st.turnsInChapter ?? "-"} sceneCount=${st.sceneCount ?? "-"} inCombat=${!!st.inCombat} movesSinceLastCombat=${st.movesSinceLastCombat ?? "-"}`);
      console.log(`   storyState keys: ${Object.keys(st).join(", ")}`);
      if (st.director) console.log(`   director: ${short(st.director, 600)}`);
      console.log(`   npcsEncountered: ${short(st.npcsEncountered ?? null, 300)}`);
      console.log(`   activeQuests: ${short(st.activeQuests ?? null, 600)}`);
      console.log(`   recentFeatures: ${short(st.recentFeatures ?? null)} battlefield: ${short((st.battlefield ?? []).map?.((f: any) => f.name) ?? null)}`);
      console.log(`   npcInteractions: ${short(s.npcInteractions ?? null, 300)}`);
    }

    const turns = await db.select().from(campaignTurnLog).where(eq(campaignTurnLog.campaignId, c.id)).orderBy(asc(campaignTurnLog.id));
    console.log(`\nturn log: ${turns.length} rows`);
    const byCh = new Map<string, Map<string, number>>();
    for (const t of turns as any[]) {
      const ch = String(t.chapterNumber ?? "?");
      const m = byCh.get(ch) ?? new Map(); m.set(t.sceneType ?? "-", (m.get(t.sceneType ?? "-") ?? 0) + 1); byCh.set(ch, m);
    }
    for (const [ch, m] of Array.from(byCh)) console.log(`  chapter ${ch}: ${Array.from(m).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    console.log(`\nability checks (die + modifier = total vs DC):`);
    let ok = 0, n = 0;
    for (const t of turns as any[]) {
      const r = t.rollResult;
      if (!r || typeof r !== "object" || r.type || r.attackRoll || typeof r.dc !== "number") continue;
      n++; const pass = (r.total ?? 0) >= r.dc; if (pass) ok++;
      // The server-rolled check's token carries the dice and the roll mode (advantage/disadvantage).
      let how = "";
      try { if (typeof r.token === "string") { const tk = JSON.parse(Buffer.from(r.token.split(".")[0], "base64url").toString()); how = ` [${tk.mode} ${JSON.stringify(tk.dice)}]`; } } catch { /* no token */ }
      console.log(`  ${String(t.createdAt).slice(0, 16)} ${pass ? "PASS" : "fail"} ${r.purpose ?? "?"}: ${r.result} ${r.modifier >= 0 ? "+" : ""}${r.modifier} = ${r.total} vs DC ${r.dc}${how} — "${short(t.choice, 70)}"`);
    }
    console.log(`  ${ok}/${n} passed`);
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });

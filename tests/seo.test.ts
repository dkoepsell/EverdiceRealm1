/**
 * Search basics (shared/seo.ts, server/seo.ts): per-page tags in index.html,
 * the rules pages' text before JavaScript, robots.txt and sitemap.xml.
 *
 * Run with: npx tsx tests/seo.test.ts
 */
import { metaForPath, sitemapPaths, ruleSlug } from "../shared/seo";
import { RULE_EXPLAINERS } from "../shared/rules/ruleExplainers";
import { renderIndexHtml, robotsTxt, sitemapXml } from "../server/seo";

let failures = 0;
let checks = 0;
function ok(name: string, cond: boolean) {
  checks++;
  if (!cond) { failures++; console.error(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`);
}

const template = `<!DOCTYPE html><html><head>
    <meta charset="UTF-8" />
    <title>Old title</title>
    <meta name="description" content="old" />
    <meta property="og:title" content="old" />
  </head><body><div id="root"></div></body></html>`;

console.log("Per-page tags");
const learn = renderIndexHtml(template, "/learn?x=1");
ok("one title", (learn.match(/<title>/g) || []).length === 1);
ok("learn title", learn.includes("<title>Learn to Play D&amp;D 5e: Learning Center | Realm of Everdice</title>"));
ok("old description removed", !learn.includes('content="old"'));
ok("canonical without query", learn.includes('<link rel="canonical" href="https://realmofeverdice.com/learn" />'));
ok("og and twitter tags", learn.includes('property="og:description"') && learn.includes('name="twitter:card"'));
ok("home leads with learning", metaForPath("/").title.includes("Learn to Play D&D 5e"));
const dash = renderIndexHtml(template, "/dashboard");
ok("signed-in pages are noindex", dash.includes('<meta name="robots" content="noindex" />') && !dash.includes("canonical"));

console.log("Rules pages are readable before JavaScript");
const rule = renderIndexHtml(template, "/rules/death-saves");
ok("rule title", rule.includes("<title>Death saving throws: D&amp;D 5e Rules Explained"));
ok("rule text in #root", rule.includes('<div id="root"><main><h1>Death saving throws</h1>'));
const index = renderIndexHtml(template, "/rules");
ok("index lists every rule", Object.values(RULE_EXPLAINERS).every((r) => index.includes(`/rules/${ruleSlug(r.id)}`)));
ok("table advice is marked", renderIndexHtml(template, "/rules/bloodied").includes("not a rule from the SRD"));
ok("unknown rule gets no body", renderIndexHtml(template, "/rules/nope").includes('<div id="root"></div>'));

console.log("robots.txt and sitemap.xml");
ok("robots points to sitemap", robotsTxt().includes("Sitemap: https://realmofeverdice.com/sitemap.xml"));
ok("robots keeps the API out", robotsTxt().includes("Disallow: /api/"));
const xml = sitemapXml();
for (const p of ["/", "/learn", "/dnd-guide", "/dice-roller", "/rules", "/rules/advantage", "/barrow/"]) {
  ok(`sitemap has ${p}`, xml.includes(`<loc>https://realmofeverdice.com${p}</loc>`));
}
ok("sitemap leaves out sign-in", !sitemapPaths().includes("/auth"));
ok("sitemap has one entry per rule", sitemapPaths().filter((p) => p.startsWith("/rules/")).length === Object.keys(RULE_EXPLAINERS).length);

console.log(`\n${checks - failures}/${checks} passed`);
if (failures) process.exit(1);

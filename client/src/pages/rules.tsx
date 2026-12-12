import { Link, useParams } from "wouter";
import { BookOpen, ChevronLeft, Dices, GraduationCap, Play } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RuleTryIt } from "@/components/rules/RuleTryIt";
import { DEMO_PATH, TABLE_ADVICE_RULE_IDS, ruleBySlug, ruleSlug, rulesByCategory } from "@shared/seo";
import { RULE_EXPLAINERS } from "@shared/rules/ruleExplainers";
import { rulePage } from "@shared/rules/rulePages";
import NotFound from "@/pages/not-found";

/**
 * The 5e rules new players meet first, in plain words (shared/rules/ruleExplainers.ts,
 * the same text the game shows when a rule fires in play). Open to everyone, one
 * address per rule so each can be found and linked. Each rule page adds a worked
 * example, a live "try it" where it helps, and the rules to read next
 * (shared/rules/rulePages.ts). The server writes the same text into the page's
 * HTML for search engines (server/seo.ts).
 */
function TableAdviceNote({ id }: { id: string }) {
  if (!TABLE_ADVICE_RULE_IDS.has(id)) return null;
  return <p className="text-xs text-muted-foreground italic mt-2">Table advice, not a rule from the SRD 5.1.</p>;
}

/** The way into play from any rules page: the free 2-minute demo, no account needed. */
export function DemoCallout({ ruleName }: { ruleName?: string }) {
  return (
    <div className="mt-8 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <p className="text-sm flex-1">
        {ruleName ? <>See {ruleName.toLowerCase()} and the other rules come up in a real scene.</> : <>See these rules come up in a real scene.</>}{" "}
        The 2-minute demo shows the dice math on every roll. Free, no account needed.
      </p>
      <Button asChild data-testid="rules-demo-cta">
        <a href={DEMO_PATH}><Play className="h-4 w-4 mr-2" />Play the 2-minute demo</a>
      </Button>
    </div>
  );
}

function NextSteps() {
  return (
    <div className="flex flex-wrap gap-3 mt-6">
      <Button asChild variant="secondary">
        <Link href="/learn"><GraduationCap className="h-4 w-4 mr-2" />Learning Center</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link href="/dnd-guide"><BookOpen className="h-4 w-4 mr-2" />Beginner's guide</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link href="/dice-roller"><Dices className="h-4 w-4 mr-2" />Dice roller</Link>
      </Button>
    </div>
  );
}

/** Every rule, by topic, as plain links. Used on /learn. */
export function RuleLinks() {
  return (
    <div className="grid gap-6 sm:grid-cols-2" data-testid="rule-links">
      {rulesByCategory().map(({ category, rules }) => (
        <div key={category.id}>
          <h3 className="font-semibold mb-2">{category.title}</h3>
          <ul className="space-y-1 text-sm">
            {rules.map((rule) => (
              <li key={rule.id}>
                <Link href={`/rules/${ruleSlug(rule.id)}`} className="text-emerald-400 hover:underline">{rule.name}</Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function RulesIndexPage() {
  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <h1 className="text-3xl md:text-4xl font-fantasy font-bold mb-3">D&amp;D 5e rules explained in plain words</h1>
      <p className="text-muted-foreground mb-8">
        The rules new players meet first, each in a short paragraph with an example at the table. These are the same
        explanations the game shows you the first times a rule comes up in play. Rules text follows the SRD 5.1.
      </p>
      {rulesByCategory().map(({ category, rules }) => (
        <section key={category.id} className="mb-10" id={category.id}>
          <h2 className="text-2xl font-fantasy font-semibold mb-1">{category.title}</h2>
          <p className="text-sm text-muted-foreground mb-4">{category.blurb}</p>
          <div className="grid gap-4 md:grid-cols-2">
            {rules.map((rule) => (
              <Card key={rule.id} id={ruleSlug(rule.id)}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg">
                    <Link href={`/rules/${ruleSlug(rule.id)}`} className="hover:underline">{rule.name}</Link>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{rule.body}</p>
                  <TableAdviceNote id={rule.id} />
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}
      <DemoCallout />
      <NextSteps />
    </div>
  );
}

export function RulePage() {
  const { slug } = useParams<{ slug: string }>();
  const rule = slug ? ruleBySlug(slug) : undefined;
  if (!rule) return <NotFound />;
  const page = rulePage(rule.id);
  const related = (page?.related ?? []).map((id) => RULE_EXPLAINERS[id]).filter(Boolean);
  return (
    <div className="container mx-auto py-8 px-4 max-w-3xl">
      <Link href="/rules" className="inline-flex items-center text-sm text-muted-foreground hover:underline mb-4">
        <ChevronLeft className="h-4 w-4 mr-1" />All rules explained
      </Link>
      <h1 className="text-3xl md:text-4xl font-fantasy font-bold mb-4">{rule.name}</h1>
      <p className="text-lg leading-relaxed">{rule.body}</p>
      <TableAdviceNote id={rule.id} />

      {page?.example && (
        <section className="mt-8">
          <h2 className="text-xl font-fantasy font-semibold mb-2">Example at the table</h2>
          <p className="leading-relaxed text-foreground/90">{page.example}</p>
        </section>
      )}

      {page?.tryIt && <RuleTryIt key={rule.id} kind={page.tryIt.kind} preset={page.tryIt.preset} />}

      <DemoCallout ruleName={rule.name} />

      {related.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-fantasy font-semibold mb-2">Read next</h2>
          <ul className="flex flex-wrap gap-2">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/rules/${ruleSlug(r.id)}`} className="inline-block rounded-full border border-border px-3 py-1 text-sm hover:border-amber-500/60">
                  {r.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <NextSteps />
    </div>
  );
}

export default RulesIndexPage;

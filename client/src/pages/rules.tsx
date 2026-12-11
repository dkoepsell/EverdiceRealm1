import { Link, useParams } from "wouter";
import { BookOpen, ChevronLeft, Dices, GraduationCap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TABLE_ADVICE_RULE_IDS, allRules, ruleBySlug, ruleSlug } from "@shared/seo";
import NotFound from "@/pages/not-found";

/**
 * The 5e rules new players meet first, in plain words (shared/rules/ruleExplainers.ts,
 * the same text the game shows when a rule fires in play). Open to everyone, one
 * address per rule so each can be found and linked.
 */
function TableAdviceNote({ id }: { id: string }) {
  if (!TABLE_ADVICE_RULE_IDS.has(id)) return null;
  return <p className="text-xs text-muted-foreground italic mt-2">Table advice, not a rule from the SRD 5.1.</p>;
}

function NextSteps() {
  return (
    <div className="flex flex-wrap gap-3 mt-8">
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

export function RulesIndexPage() {
  const rules = allRules();
  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <h1 className="text-3xl md:text-4xl font-fantasy font-bold mb-3">D&amp;D 5e rules explained in plain words</h1>
      <p className="text-muted-foreground mb-8">
        The rules new players meet first, each in a short paragraph. These are the same explanations the game shows
        you the first times a rule comes up in play. Rules text follows the SRD 5.1.
      </p>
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
      <NextSteps />
    </div>
  );
}

export function RulePage() {
  const { slug } = useParams<{ slug: string }>();
  const rule = slug ? ruleBySlug(slug) : undefined;
  if (!rule) return <NotFound />;
  return (
    <div className="container mx-auto py-8 px-4 max-w-3xl">
      <Link href="/rules" className="inline-flex items-center text-sm text-muted-foreground hover:underline mb-4">
        <ChevronLeft className="h-4 w-4 mr-1" />All rules explained
      </Link>
      <h1 className="text-3xl md:text-4xl font-fantasy font-bold mb-4">{rule.name}</h1>
      <p className="text-lg leading-relaxed">{rule.body}</p>
      <TableAdviceNote id={rule.id} />
      <NextSteps />
    </div>
  );
}

export default RulesIndexPage;

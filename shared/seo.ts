/**
 * Page titles, descriptions and the public page list, shared by the server
 * (which writes them into index.html before sending it, and builds
 * sitemap.xml) and the client (which keeps document.title right as players
 * move between pages).
 *
 * The site is a single-page app, so without this every address had the same
 * title and an "AI-enhanced companion" description, and the learning pages sat
 * behind sign-in. Search engines and link previews now see what each public
 * page is for, led by learning to play D&D 5e.
 */
import { RULE_EXPLAINERS, type RuleExplainer } from "./rules/ruleExplainers";
import { RULE_CATEGORIES, RULE_PAGES } from "./rules/rulePages";

export const SITE_NAME = "Realm of Everdice";

/** Opens the free 2-minute demo on the landing page (client/src/pages/landing.tsx). */
export const DEMO_PATH = "/?demo=1";

export interface PageMeta {
  title: string;
  description: string;
  /** Listed in sitemap.xml. Pages that need an account are not. */
  indexable: boolean;
}

export const DEFAULT_META: PageMeta = {
  title: "Realm of Everdice: Learn to Play D&D 5e by Playing",
  description:
    "Learn Dungeons & Dragons 5th edition rules by playing. Free 2-minute demo, beginner's guide, rules explained in plain words, and a dice roller. Built on the open SRD 5.1 rules.",
  indexable: true,
};

/** Public pages, by path. Pages not listed here get DEFAULT_META without being in the sitemap. */
export const PAGE_META: Record<string, PageMeta> = {
  "/": DEFAULT_META,
  "/learn": {
    title: "Learn to Play D&D 5e: Learning Center | Realm of Everdice",
    description:
      "Step-by-step learning paths for new D&D players: ability checks, combat, spells and character building, with practice exercises. Free, no account needed.",
    indexable: true,
  },
  "/dnd-guide": {
    title: "D&D Beginner's Guide: Rules, Characters and Combat | Realm of Everdice",
    description:
      "A plain-language beginner's guide to Dungeons & Dragons 5e: making a character, ability checks, combat, spellcasting, equipment, adventuring and running your first game.",
    indexable: true,
  },
  "/rules": {
    title: "D&D 5e Rules Explained in Plain Words | Realm of Everdice",
    description:
      "Short explanations of the D&D 5e rules new players meet first: ability checks, advantage, saving throws, opportunity attacks, concentration, death saves and more.",
    indexable: true,
  },
  "/dice-roller": {
    title: "Online D&D Dice Roller: d20, d12, d10, d8, d6, d4 | Realm of Everdice",
    description:
      "Roll any D&D dice online with modifiers: d20 checks and attacks, damage dice and percentile. Free, works on your phone, no account needed.",
    indexable: true,
  },
  "/how-it-works": {
    title: "How Realm of Everdice Works",
    description:
      "How Realm of Everdice teaches D&D 5e through play: real dice rules shown on every roll, a Dungeon Master that remembers your choices, and tools for your own table.",
    indexable: true,
  },
  "/dm-guide": {
    title: "Guide for New Dungeon Masters | Realm of Everdice",
    description: "Practical advice for running your first D&D game: preparing a session, pacing, encounters and improvising at the table.",
    indexable: true,
  },
  "/blog": {
    title: "The Everdice Journal | Realm of Everdice",
    description: "News, design notes and play tips from Realm of Everdice.",
    indexable: true,
  },
  "/whats-new": {
    title: "What's New | Realm of Everdice",
    description: "The latest changes and new features in Realm of Everdice.",
    indexable: true,
  },
  "/world-map": {
    title: "World Map of the Realm | Realm of Everdice",
    description: "Explore the map of the Realm of Everdice, the shared fantasy world players adventure in.",
    indexable: true,
  },
  "/trading-post": {
    title: "Trading Post | Realm of Everdice",
    description: "The Realm of Everdice marketplace, where adventurers trade gear and treasure.",
    indexable: true,
  },
  "/caml": {
    title: "CAML: Campaign Adventure Markup Language | Realm of Everdice",
    description: "CAML is an open format for writing branching tabletop adventures. Read the format and manage CAML adventures.",
    indexable: true,
  },
  "/legal": {
    title: "Legal Information and Licenses | Realm of Everdice",
    description: "Licenses and legal notices for Realm of Everdice, including the SRD 5.1 under Creative Commons Attribution 4.0.",
    indexable: true,
  },
  "/auth": {
    title: "Sign In or Create an Account | Realm of Everdice",
    description: DEFAULT_META.description,
    indexable: false,
  },
};

/**
 * Explainers that are table advice rather than a rule from the SRD. The rules
 * pages say so, because the site's promise is to teach the real rules.
 */
export const TABLE_ADVICE_RULE_IDS = new Set(["failure_cost", "bloodied"]);

export function ruleSlug(id: string): string {
  return id.replace(/_/g, "-");
}

export function ruleBySlug(slug: string): RuleExplainer | undefined {
  return RULE_EXPLAINERS[slug.replace(/-/g, "_")];
}

export function allRules(): RuleExplainer[] {
  return Object.values(RULE_EXPLAINERS);
}

/** Rules grouped as the rules index shows them; a rule with no page entry goes last, under "More rules". */
export function rulesByCategory(): { category: { id: string; title: string; blurb: string }; rules: RuleExplainer[] }[] {
  const groups: { category: { id: string; title: string; blurb: string }; rules: RuleExplainer[] }[] = RULE_CATEGORIES.map((category) => ({
    category,
    rules: allRules().filter((r) => RULE_PAGES[r.id]?.category === category.id),
  }));
  const loose = allRules().filter((r) => !RULE_PAGES[r.id]);
  if (loose.length) groups.push({ category: { id: "more", title: "More rules", blurb: "" }, rules: loose });
  return groups.filter((g) => g.rules.length > 0);
}

function trimDescription(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function ruleMeta(rule: RuleExplainer): PageMeta {
  return {
    title: `${rule.name}: D&D 5e Rules Explained | Realm of Everdice`,
    description: RULE_PAGES[rule.id]?.description ?? trimDescription(rule.body),
    indexable: true,
  };
}

/** Meta for any path the client router serves. Unknown paths get the default and stay out of the sitemap. */
export function metaForPath(rawPath: string): PageMeta {
  const path = normalizePath(rawPath);
  if (PAGE_META[path]) return PAGE_META[path];
  const m = path.match(/^\/rules\/([a-z0-9-]+)$/);
  if (m) {
    const rule = ruleBySlug(m[1]);
    if (rule) return ruleMeta(rule);
  }
  // Shared heroes and tales (shared/share.ts): the server fills in the real title
  // and preview before sending the page; these are what the browser tab shows.
  if (/^\/hero\/[A-Za-z0-9_-]+$/.test(path)) return { title: `A hero of the Realm | ${SITE_NAME}`, description: DEFAULT_META.description, indexable: false };
  if (/^\/tale\/[A-Za-z0-9_-]+$/.test(path)) return { title: `A tale from the Realm | ${SITE_NAME}`, description: DEFAULT_META.description, indexable: false };
  return { ...DEFAULT_META, indexable: false };
}

export function normalizePath(rawPath: string): string {
  const path = (rawPath || "/").split(/[?#]/)[0].replace(/\/+$/, "");
  return path === "" ? "/" : path;
}

/** Every address that belongs in sitemap.xml. */
export function sitemapPaths(): string[] {
  const pages = Object.entries(PAGE_META).filter(([, m]) => m.indexable).map(([p]) => p);
  // The Barrow Mouth is a static game page with its own HTML, outside the app router.
  return [...pages, "/barrow/", ...allRules().map((r) => `/rules/${ruleSlug(r.id)}`)];
}

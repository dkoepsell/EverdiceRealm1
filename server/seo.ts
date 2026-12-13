/**
 * Search basics for the single-page app (see shared/seo.ts for the page list):
 * - per-page <title>, description, canonical link, Open Graph and Twitter tags,
 *   written into index.html before it is sent;
 * - plain HTML of the rules pages inside #root, so a crawler that does not run
 *   JavaScript still reads them (React replaces it on load);
 * - /robots.txt and /sitemap.xml;
 * - for shared heroes and tales (/hero/:token, /tale/:token), the caller looks
 *   the page up first (server/play/share/meta.ts) and passes a PageOverride, so
 *   a pasted link shows that hero or tale in its preview.
 *
 * The public address comes from PUBLIC_SITE_URL (default https://realmofeverdice.com).
 */
import type { Express } from "express";
import {
  DEMO_PATH,
  SITE_NAME,
  TABLE_ADVICE_RULE_IDS,
  metaForPath,
  normalizePath,
  ruleBySlug,
  ruleSlug,
  rulesByCategory,
  sitemapPaths,
} from "@shared/seo";
import { RULE_EXPLAINERS } from "@shared/rules/ruleExplainers";
import { rulePage } from "@shared/rules/rulePages";

/** The 1200x630 card every page shows in link previews unless it has its own picture. */
export const DEFAULT_SHARE_IMAGE = "/og/realm-of-everdice.jpg";

/** What a looked-up page (a shared hero or tale) puts in place of the path's own tags. */
export interface PageOverride {
  title: string;
  description: string;
  /** Absolute https address or a path on this site. Defaults to DEFAULT_SHARE_IMAGE. */
  image?: string | null;
  /** A wide picture (cover art, the default card) previews large; a square portrait small. */
  largeImage?: boolean;
  ogType?: "website" | "profile" | "article";
  /** Plain HTML for #root, readable before JavaScript. Caller escapes it. */
  body?: string | null;
}

export function siteUrl(): string {
  return (process.env.PUBLIC_SITE_URL || "https://realmofeverdice.com").replace(/\/+$/, "");
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Tags this module owns; any copy already in the template is removed first. */
const OWNED_TAGS = [
  /<title>[\s\S]*?<\/title>\s*/i,
  /<meta\s+name="description"[^>]*>\s*/gi,
  /<meta\s+name="keywords"[^>]*>\s*/gi,
  /<meta\s+name="robots"[^>]*>\s*/gi,
  /<meta\s+property="og:[^"]*"[^>]*>\s*/gi,
  /<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi,
  /<link\s+rel="canonical"[^>]*>\s*/gi,
  /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi,
];

function absolute(urlOrPath: string): string {
  return /^https?:\/\//.test(urlOrPath) ? urlOrPath : `${siteUrl()}${urlOrPath.startsWith("/") ? "" : "/"}${urlOrPath}`;
}

/** JSON for a <script> tag: no "</script>" or "<!--" can close it early. */
function jsonLd(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function structuredData(path: string): string | null {
  const p = normalizePath(path);
  const crumbs = (items: [string, string][]) =>
    jsonLd({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: items.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${siteUrl()}${url}` })),
    });
  const m = p.match(/^\/rules\/([a-z0-9-]+)$/);
  if (m) {
    const rule = ruleBySlug(m[1]);
    if (rule) return crumbs([["Rules explained", "/rules"], [rule.name, p]]);
  }
  if (p === "/rules") return crumbs([["Rules explained", "/rules"]]);
  return null;
}

function headTags(path: string, override?: PageOverride): string {
  const meta = override ? { ...override, indexable: false } : metaForPath(path);
  const url = `${siteUrl()}${normalizePath(path)}`;
  const image = absolute(override?.image || DEFAULT_SHARE_IMAGE);
  const large = override ? override.largeImage ?? !override.image : true;
  const t = escapeHtml(meta.title);
  const d = escapeHtml(meta.description);
  const ld = override ? null : structuredData(path);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    meta.indexable ? `<link rel="canonical" href="${escapeHtml(url)}" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="${override?.ogType ?? "website"}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="${large ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    ...(ld ? [ld] : []),
  ].join("\n    ");
}

const ruleLink = (id: string) => {
  const r = RULE_EXPLAINERS[id];
  return r ? `<a href="/rules/${ruleSlug(r.id)}">${escapeHtml(r.name)}</a>` : "";
};

function ruleIndexHtml(): string {
  return rulesByCategory()
    .map(
      ({ category, rules }) =>
        `<h2>${escapeHtml(category.title)}</h2><ul>${rules
          .map((r) => `<li>${ruleLink(r.id)}: ${escapeHtml(r.body)}</li>`)
          .join("")}</ul>`,
    )
    .join("");
}

/** Plain HTML for pages whose text should be readable before JavaScript runs. */
function staticBody(path: string): string | null {
  const p = normalizePath(path);
  const note = (id: string) =>
    TABLE_ADVICE_RULE_IDS.has(id) ? `<p><em>Table advice, not a rule from the SRD 5.1.</em></p>` : "";
  const demo = `<p><a href="${DEMO_PATH}">Play the free 2-minute demo</a>: see the rules come up in a real scene, no account needed.</p>`;
  if (p === "/rules") {
    return `<main><h1>D&amp;D 5e rules explained in plain words</h1>${ruleIndexHtml()}${demo}</main>`;
  }
  if (p === "/learn") {
    return `<main><h1>D&amp;D Learning Center</h1><p>Step-by-step learning paths for new D&amp;D players, with every rule explained on its own page.</p>${ruleIndexHtml()}${demo}</main>`;
  }
  const m = p.match(/^\/rules\/([a-z0-9-]+)$/);
  if (m) {
    const rule = ruleBySlug(m[1]);
    if (!rule) return null;
    const page = rulePage(rule.id);
    const example = page?.example ? `<h2>Example at the table</h2><p>${escapeHtml(page.example)}</p>` : "";
    const related = page?.related?.length ? `<h2>Read next</h2><ul>${page.related.map((id) => `<li>${ruleLink(id)}</li>`).join("")}</ul>` : "";
    return `<main><h1>${escapeHtml(rule.name)}</h1><p>${escapeHtml(rule.body)}</p>${note(rule.id)}${example}${demo}${related}<p><a href="/rules">All rules explained</a> · <a href="/learn">Learn to play</a></p></main>`;
  }
  return null;
}

/**
 * index.html with this path's title, description and social tags (and, for
 * rules pages, their text). A looked-up page passes its own tags as `override`.
 */
export function renderIndexHtml(template: string, path: string, override?: PageOverride | null): string {
  let html = template;
  for (const re of OWNED_TAGS) html = html.replace(re, "");
  html = html.replace(/<meta charset="UTF-8"\s*\/?>/i, (m) => `${m}\n    ${headTags(path, override ?? undefined)}`);
  const body = override ? override.body ?? null : staticBody(path);
  if (body) html = html.replace(/<div id="root"><\/div>/, `<div id="root">${body}</div>`);
  return html;
}

export function robotsTxt(): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /admin",
    "Disallow: /dashboard",
    "Disallow: /play",
    "Disallow: /profile",
    "Disallow: /ai-settings",
    "",
    `Sitemap: ${siteUrl()}/sitemap.xml`,
    "",
  ].join("\n");
}

export function sitemapXml(): string {
  const urls = sitemapPaths()
    .map((p) => `  <url><loc>${escapeHtml(siteUrl() + p)}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function registerSeoRoutes(app: Express) {
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt());
  });
  app.get("/sitemap.xml", (_req, res) => {
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(sitemapXml());
  });
}

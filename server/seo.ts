/**
 * Search basics for the single-page app (see shared/seo.ts for the page list):
 * - per-page <title>, description, canonical link, Open Graph and Twitter tags,
 *   written into index.html before it is sent;
 * - plain HTML of the rules pages inside #root, so a crawler that does not run
 *   JavaScript still reads them (React replaces it on load);
 * - /robots.txt and /sitemap.xml.
 *
 * The public address comes from PUBLIC_SITE_URL (default https://realmofeverdice.com).
 */
import type { Express } from "express";
import {
  SITE_NAME,
  TABLE_ADVICE_RULE_IDS,
  allRules,
  metaForPath,
  normalizePath,
  ruleBySlug,
  ruleSlug,
  sitemapPaths,
} from "@shared/seo";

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
];

function headTags(path: string): string {
  const meta = metaForPath(path);
  const url = `${siteUrl()}${normalizePath(path)}`;
  const image = `${siteUrl()}/icon-512.png`;
  const t = escapeHtml(meta.title);
  const d = escapeHtml(meta.description);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    meta.indexable ? `<link rel="canonical" href="${escapeHtml(url)}" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
  ].join("\n    ");
}

/** Plain HTML for pages whose text should be readable before JavaScript runs. */
function staticBody(path: string): string | null {
  const p = normalizePath(path);
  const note = (id: string) =>
    TABLE_ADVICE_RULE_IDS.has(id) ? `<p><em>Table advice, not a rule from the SRD 5.1.</em></p>` : "";
  if (p === "/rules") {
    const items = allRules()
      .map((r) => `<li><a href="/rules/${ruleSlug(r.id)}">${escapeHtml(r.name)}</a>: ${escapeHtml(r.body)}</li>`)
      .join("");
    return `<main><h1>D&amp;D 5e rules explained in plain words</h1><ul>${items}</ul></main>`;
  }
  const m = p.match(/^\/rules\/([a-z0-9-]+)$/);
  if (m) {
    const rule = ruleBySlug(m[1]);
    if (!rule) return null;
    return `<main><h1>${escapeHtml(rule.name)}</h1><p>${escapeHtml(rule.body)}</p>${note(rule.id)}<p><a href="/rules">All rules explained</a> · <a href="/learn">Learn to play</a></p></main>`;
  }
  return null;
}

/** index.html with this path's title, description and social tags (and, for rules pages, their text). */
export function renderIndexHtml(template: string, path: string): string {
  let html = template;
  for (const re of OWNED_TAGS) html = html.replace(re, "");
  html = html.replace(/<meta charset="UTF-8"\s*\/?>/i, (m) => `${m}\n    ${headTags(path)}`);
  const body = staticBody(path);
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

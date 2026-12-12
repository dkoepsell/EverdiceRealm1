/**
 * Link-preview tags and crawler text for a shared hero or tale (no database
 * here, so tests can check exactly what a stranger's link shows).
 */
import { type PageOverride, escapeHtml } from "../../seo";
import {
  adventureShareMeta,
  characterLine,
  characterShareMeta,
  type PublicAdventure,
  type PublicCharacter,
} from "@shared/share";
import { DEMO_PATH, SITE_NAME } from "@shared/seo";

const demoLine = `<p><a href="${DEMO_PATH}">Learn D&amp;D 5e by playing: try the free 2-minute demo</a></p>`;

export function heroOverride(hero: PublicCharacter): PageOverride {
  const meta = characterShareMeta(hero);
  const a = hero.abilities;
  return {
    ...meta,
    image: hero.portraitUrl,
    largeImage: !hero.portraitUrl,
    ogType: "profile",
    body:
      `<main><h1>${escapeHtml(hero.name)}</h1><p>${escapeHtml(characterLine(hero))}` +
      `${hero.background ? `, ${escapeHtml(hero.background)}` : ""}</p>` +
      `<p>STR ${a.strength} · DEX ${a.dexterity} · CON ${a.constitution} · INT ${a.intelligence} · WIS ${a.wisdom} · CHA ${a.charisma}</p>` +
      `${demoLine}</main>`,
  };
}

export function taleOverride(tale: PublicAdventure): PageOverride {
  const meta = adventureShareMeta(tale);
  const party = tale.party.map((p) => `${escapeHtml(p.name)}, ${escapeHtml([p.race, p.class].filter(Boolean).join(" "))}`).join(" · ");
  const chapters = tale.chapters.filter((c) => c.turns.length).map((c) => `<li>${escapeHtml(c.title)}</li>`).join("");
  return {
    ...meta,
    image: tale.coverImageUrl,
    largeImage: true,
    ogType: "article",
    body:
      `<main><h1>${escapeHtml(tale.title)}</h1>${party ? `<p>${party}</p>` : ""}` +
      `${tale.description ? `<p>${escapeHtml(tale.description.slice(0, 600))}</p>` : ""}` +
      `${chapters ? `<ol>${chapters}</ol>` : ""}${demoLine}</main>`,
  };
}

export const GONE: PageOverride = {
  title: `This link isn't shared any more | ${SITE_NAME}`,
  description: "The player turned this link off. Learn D&D 5e by playing in the Realm of Everdice: try the free 2-minute demo.",
};


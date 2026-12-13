/**
 * Public, shareable pages for a hero and a finished adventure ("tale").
 *
 * Sharing is opt-in: nothing is public until the owner turns on a link, which
 * makes a random token (share_links table). Turning it off deletes the token,
 * so the old link stops working. These functions decide what a stranger with
 * the link may see: a fixed list of fields, never ids, account names, gold,
 * inventory, backstory or when anyone played.
 */
import { SITE_NAME } from "./seo";

export type ShareKind = "character" | "adventure";

export const SHARE_PREFIX: Record<ShareKind, string> = { character: "/hero", adventure: "/tale" };

export function sharePath(kind: ShareKind, token: string): string {
  return `${SHARE_PREFIX[kind]}/${token}`;
}

/** Tokens are 22 url-safe characters (16 random bytes); accept a little either side. */
export function isShareToken(s: unknown): s is string {
  return typeof s === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(s);
}

export function isShareKind(s: unknown): s is ShareKind {
  return s === "character" || s === "adventure";
}

/** Which share page an address is, if any. */
export function parseSharePath(rawPath: string): { kind: ShareKind; token: string } | null {
  const path = (rawPath || "").split(/[?#]/)[0].replace(/\/+$/, "");
  const m = path.match(/^\/(hero|tale)\/([^/]+)$/);
  if (!m || !isShareToken(m[2])) return null;
  return { kind: m[1] === "hero" ? "character" : "adventure", token: m[2] };
}

/**
 * Only images the site itself serves (/objects/..., where portraits and cover
 * art are stored) or https addresses. Anything else is dropped.
 */
export function safeImagePath(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const u = url.trim();
  if (/^\/objects\/[A-Za-z0-9/_.-]+$/.test(u) && !u.includes("..")) return u;
  if (/^https:\/\/[^\s"'<>]+$/.test(u)) return u;
  return null;
}

const str = (v: unknown, max = 80): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};
const int = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);

export interface PublicCharacter {
  name: string;
  race: string;
  class: string;
  subclass: string | null;
  level: number;
  background: string | null;
  alignment: string | null;
  abilities: { strength: number; dexterity: number; constitution: number; intelligence: number; wisdom: number; charisma: number };
  armorClass: number;
  maxHitPoints: number;
  portraitUrl: string | null;
}

export function toPublicCharacter(row: any): PublicCharacter {
  return {
    name: str(row?.name) ?? "A nameless hero",
    race: str(row?.race) ?? "",
    class: str(row?.class) ?? "",
    subclass: str(row?.subclass),
    level: Math.min(20, Math.max(1, int(row?.level, 1))),
    background: str(row?.background),
    alignment: str(row?.alignment),
    abilities: {
      strength: int(row?.strength, 10),
      dexterity: int(row?.dexterity, 10),
      constitution: int(row?.constitution, 10),
      intelligence: int(row?.intelligence, 10),
      wisdom: int(row?.wisdom, 10),
      charisma: int(row?.charisma, 10),
    },
    armorClass: int(row?.armorClass, 10),
    maxHitPoints: int(row?.maxHitPoints, 1),
    portraitUrl: safeImagePath(row?.portraitUrl),
  };
}

export interface PublicTurn {
  characterName: string | null;
  choice: string | null;
  narrative: string | null;
}

export interface PublicChapter {
  key: string;
  title: string;
  turns: PublicTurn[];
}

export interface PublicAdventure {
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  completedAt: string | null;
  party: { name: string; race: string; class: string; level: number }[];
  completion: { earnedTitle: string | null; earnedTrait: string | null; endingType: string | null; epilogue: string | null } | null;
  chapters: PublicChapter[];
  beginsPartway: boolean;
}

/**
 * The finished story for strangers. Player account names (actorName) and turn
 * times are left out; turns are told under the character's name only.
 */
export function toPublicAdventure(campaign: any, partyCharacters: any[], story: { chapters: any[]; beginsPartway: boolean }): PublicAdventure {
  const completion = campaign?.worldState?.completion || null;
  return {
    title: str(campaign?.title, 160) ?? "An untitled adventure",
    description: typeof campaign?.description === "string" ? campaign.description : null,
    coverImageUrl: safeImagePath(campaign?.coverImageUrl),
    completedAt: typeof campaign?.completedAt === "string" ? campaign.completedAt.slice(0, 10) : null,
    party: partyCharacters.filter(Boolean).map((c: any) => ({
      name: str(c.name) ?? "",
      race: str(c.race) ?? "",
      class: str(c.class) ?? "",
      level: int(c.level, 1),
    })),
    completion: completion && {
      earnedTitle: str(completion.earnedTitle, 120),
      earnedTrait: str(completion.earnedTrait, 160),
      endingType: str(completion.endingType, 40),
      epilogue: typeof completion.epilogue === "string" ? completion.epilogue : null,
    },
    chapters: (story?.chapters ?? []).map((ch: any) => ({
      key: String(ch.key),
      title: String(ch.title),
      turns: (ch.turns ?? []).map((t: any) => ({
        characterName: typeof t.characterName === "string" ? t.characterName : null,
        choice: typeof t.choice === "string" ? t.choice : null,
        narrative: typeof t.narrative === "string" ? t.narrative : null,
      })),
    })),
    beginsPartway: !!story?.beginsPartway,
  };
}

function articleFor(word: string): string {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

export function characterLine(c: Pick<PublicCharacter, "race" | "class" | "level">): string {
  const what = [c.race, c.class].filter(Boolean).join(" ");
  return what ? `Level ${c.level} ${what}` : `Level ${c.level} adventurer`;
}

function plain(text: string, max = 160): string {
  const t = text.replace(/[#*_>`]/g, "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(0, cut.lastIndexOf(" ")))}…`;
}

/** Title and description for the link preview of a shared hero. */
export function characterShareMeta(c: PublicCharacter): { title: string; description: string } {
  const line = characterLine(c);
  const what = [c.race, c.class].filter(Boolean).join(" ").toLowerCase() || "adventurer";
  return {
    title: `${c.name}, ${line} | ${SITE_NAME}`,
    description: plain(
      `Meet ${c.name}, ${articleFor(what)} ${what} of level ${c.level}${c.background ? ` with the ${c.background} background` : ""}, adventuring in the Realm of Everdice. Learn D&D 5e by playing: try the free 2-minute demo.`,
    ),
  };
}

/** Title and description for the link preview of a shared finished adventure. */
export function adventureShareMeta(a: PublicAdventure): { title: string; description: string } {
  const party = a.party.map((p) => p.name).filter(Boolean);
  const who = party.length ? `${party.slice(0, 3).join(", ")}${party.length > 3 ? " and friends" : ""}` : "A party of heroes";
  const lead = a.description ? plain(a.description, 110) : `${who} saw it through to the end.`;
  return {
    title: `${a.title}: a finished adventure | ${SITE_NAME}`,
    description: plain(`${lead} Read the whole tale from the Realm of Everdice.`),
  };
}

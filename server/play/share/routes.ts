/**
 * Opt-in public pages for a hero and a finished adventure (shared/share.ts).
 *
 *   GET    /api/share/:kind/:id   -> { shared, path }        owner only
 *   POST   /api/share/:kind/:id   -> { shared: true, path }  owner turns sharing on
 *   DELETE /api/share/:kind/:id   -> { shared: false }       owner turns it off; the old link dies
 *   GET    /api/public/hero/:token -> PublicCharacter
 *   GET    /api/public/tale/:token -> PublicAdventure
 *
 * kind is "character" or "adventure". A hero can be shared by the player who
 * owns it; an adventure by the player who created it, once it is finished
 * (a group tale holds the other players' turns too, under their characters'
 * names). Public answers carry only what toPublicCharacter/toPublicAdventure allow.
 */
import type { Express } from "express";
import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { isAuthenticated } from "../../auth";
import { campaignTurnLog, shareLinks } from "@shared/schema";
import {
  type PublicAdventure,
  type PublicCharacter,
  type ShareKind,
  isShareKind,
  isShareToken,
  sharePath,
  toPublicAdventure,
  toPublicCharacter,
} from "@shared/share";
import { buildAdventureStory } from "../../lib/adventureStory";

export function newShareToken(): string {
  return randomBytes(16).toString("base64url");
}

/** Why this player may not share this thing, or null if they may. */
async function shareRefusal(kind: ShareKind, targetId: number, userId: number): Promise<{ status: number; message: string } | null> {
  if (kind === "character") {
    const character: any = await storage.getCharacter(targetId);
    if (!character) return { status: 404, message: "Character not found" };
    if (character.userId !== userId) return { status: 403, message: "Only the hero's player can share it" };
    return null;
  }
  const campaign: any = await storage.getCampaign(targetId);
  if (!campaign) return { status: 404, message: "Adventure not found" };
  if (campaign.userId !== userId) return { status: 403, message: "Only the player who started this adventure can share it" };
  if (!campaign.isCompleted) return { status: 409, message: "An adventure can be shared once it's finished" };
  return null;
}

async function findLink(kind: ShareKind, targetId: number) {
  const [row] = await db.select().from(shareLinks).where(and(eq(shareLinks.kind, kind), eq(shareLinks.targetId, targetId)));
  return row ?? null;
}

async function linkByToken(kind: ShareKind, token: string) {
  if (!isShareToken(token)) return null;
  const [row] = await db.select().from(shareLinks).where(and(eq(shareLinks.token, token), eq(shareLinks.kind, kind)));
  return row ?? null;
}

/** The shared hero behind a token, or null if the link is off or the hero is gone. */
export async function loadSharedCharacter(token: string): Promise<PublicCharacter | null> {
  const link = await linkByToken("character", token);
  if (!link) return null;
  const character: any = await storage.getCharacter(link.targetId);
  // A hero that changed hands is no longer this player's to show.
  if (!character || character.userId !== link.userId) return null;
  return toPublicCharacter(character);
}

/** The shared finished adventure behind a token, or null. */
export async function loadSharedAdventure(token: string): Promise<PublicAdventure | null> {
  const link = await linkByToken("adventure", token);
  if (!link) return null;
  const campaign: any = await storage.getCampaign(link.targetId);
  if (!campaign || campaign.userId !== link.userId || !campaign.isCompleted) return null;
  const party = await storage.getCampaignParticipants(campaign.id);
  const [turnLog, sessions, characters] = await Promise.all([
    db.select().from(campaignTurnLog).where(eq(campaignTurnLog.campaignId, campaign.id)),
    storage.getCampaignSessions(campaign.id),
    Promise.all(party.map((p: any) => (p.characterId ? storage.getCharacter(p.characterId) : null))),
  ]);
  const story = buildAdventureStory(turnLog as any[], sessions as any[]);
  return toPublicAdventure(campaign, characters, story);
}

export function registerShareRoutes(app: Express) {
  const parse = (req: any) => {
    const kind = req.params.kind;
    const targetId = parseInt(req.params.id, 10);
    return isShareKind(kind) && Number.isFinite(targetId) ? { kind, targetId } : null;
  };

  app.get("/api/share/:kind/:id", isAuthenticated, async (req: any, res) => {
    try {
      const p = parse(req);
      if (!p) return res.status(400).json({ message: "Nothing to share there" });
      const refusal = await shareRefusal(p.kind, p.targetId, req.user.id);
      if (refusal) return res.status(refusal.status).json({ message: refusal.message, canShare: false });
      const link = await findLink(p.kind, p.targetId);
      res.json({ canShare: true, shared: !!link, path: link ? sharePath(p.kind, link.token) : null });
    } catch (error) {
      console.error("[share] status failed:", error);
      res.status(500).json({ message: "Couldn't check sharing" });
    }
  });

  app.post("/api/share/:kind/:id", isAuthenticated, async (req: any, res) => {
    try {
      const p = parse(req);
      if (!p) return res.status(400).json({ message: "Nothing to share there" });
      const refusal = await shareRefusal(p.kind, p.targetId, req.user.id);
      if (refusal) return res.status(refusal.status).json({ message: refusal.message });
      const existing = await findLink(p.kind, p.targetId);
      if (existing) return res.json({ shared: true, path: sharePath(p.kind, existing.token) });
      const token = newShareToken();
      await db
        .insert(shareLinks)
        .values({ token, kind: p.kind, targetId: p.targetId, userId: req.user.id })
        .onConflictDoNothing();
      // Two clicks at once: the unique (kind, target) index keeps one row; answer with it.
      const link = await findLink(p.kind, p.targetId);
      res.json({ shared: true, path: sharePath(p.kind, (link ?? { token }).token) });
    } catch (error) {
      console.error("[share] create failed:", error);
      res.status(500).json({ message: "Couldn't make a share link" });
    }
  });

  app.delete("/api/share/:kind/:id", isAuthenticated, async (req: any, res) => {
    try {
      const p = parse(req);
      if (!p) return res.status(400).json({ message: "Nothing to share there" });
      const link = await findLink(p.kind, p.targetId);
      if (link && link.userId !== req.user.id) return res.status(403).json({ message: "Only the player who shared it can stop sharing" });
      if (link) await db.delete(shareLinks).where(eq(shareLinks.id, link.id));
      res.json({ shared: false });
    } catch (error) {
      console.error("[share] delete failed:", error);
      res.status(500).json({ message: "Couldn't stop sharing" });
    }
  });

  app.get("/api/public/hero/:token", async (req, res) => {
    try {
      const hero = await loadSharedCharacter(req.params.token);
      if (!hero) return res.status(404).json({ message: "This hero isn't shared, or the link was turned off." });
      res.set("Cache-Control", "no-store").json(hero);
    } catch (error) {
      console.error("[share] public hero failed:", error);
      res.status(500).json({ message: "Couldn't load this hero" });
    }
  });

  app.get("/api/public/tale/:token", async (req, res) => {
    try {
      const tale = await loadSharedAdventure(req.params.token);
      if (!tale) return res.status(404).json({ message: "This tale isn't shared, or the link was turned off." });
      res.set("Cache-Control", "no-store").json(tale);
    } catch (error) {
      console.error("[share] public tale failed:", error);
      res.status(500).json({ message: "Couldn't load this tale" });
    }
  });
}

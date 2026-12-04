/**
 * Expansions (shared/expansions.ts): admin grants, and each granted player's
 * own on/off switch. Presentation only; nothing here touches game state.
 *
 *   GET  /api/user/expansions                      -> { graphical: { granted, enabled } }
 *   PUT  /api/user/expansions/:id   { enabled }    -> the player's switch (granted players only)
 *   GET  /api/admin/expansions/:id                 -> players who have it
 *   PUT  /api/admin/expansions/:id  { username | userId, granted }
 *
 * Stored in users.onboardingState.expansions, so no migration.
 */
import type { Express } from "express";
import { storage } from "../../storage";
import { isAuthenticated, requireAdmin } from "../../auth";
import { mergeOnboardingState, parseOnboardingState } from "@shared/onboarding";
import { EXPANSIONS, allExpansionAccess, expansionAccess, isExpansionId } from "@shared/expansions";

export function registerExpansionRoutes(app: Express) {
  app.get("/api/user/expansions", isAuthenticated, async (req: any, res) => {
    try {
      const user = await storage.getUser(req.user.id);
      res.json(allExpansionAccess(parseOnboardingState(user?.onboardingState).expansions, { isAdmin: !!user?.isAdmin }));
    } catch (error) {
      console.error("Expansions load error:", error);
      res.status(500).json({ message: "Failed to load expansions" });
    }
  });

  app.put("/api/user/expansions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const id = req.params.id;
      if (!isExpansionId(id)) return res.status(404).json({ message: "No such expansion" });
      if (typeof req.body?.enabled !== "boolean") return res.status(400).json({ message: "enabled must be true or false" });
      const user = await storage.getUser(req.user.id);
      if (!user) return res.status(404).json({ message: "User not found" });
      const state = parseOnboardingState(user.onboardingState);
      if (!expansionAccess(state.expansions, id, { isAdmin: user.isAdmin }).granted) {
        return res.status(403).json({ message: `You don't have ${EXPANSIONS[id].name}.` });
      }
      const next = mergeOnboardingState(state, { expansions: { [id]: { enabled: req.body.enabled } } });
      await storage.updateUser(user.id, { onboardingState: next as any });
      res.json(allExpansionAccess(next.expansions, { isAdmin: user.isAdmin }));
    } catch (error) {
      console.error("Expansion switch error:", error);
      res.status(500).json({ message: "Failed to save" });
    }
  });

  app.get("/api/admin/expansions/:id", isAuthenticated, requireAdmin, async (req: any, res) => {
    try {
      const id = req.params.id;
      if (!isExpansionId(id)) return res.status(404).json({ message: "No such expansion" });
      const users = await storage.getAllUsers();
      const holders = users
        .map((u) => ({ u, g: parseOnboardingState(u.onboardingState).expansions?.[id] }))
        .filter((x) => x.g?.granted)
        .map(({ u, g }) => ({ userId: u.id, username: u.username, displayName: u.displayName, grantedAt: g?.grantedAt ?? null, enabled: g?.enabled !== false }))
        .sort((a, b) => a.username.localeCompare(b.username));
      res.json({ expansion: EXPANSIONS[id], holders });
    } catch (error) {
      console.error("Expansion holders error:", error);
      res.status(500).json({ message: "Failed to load" });
    }
  });

  app.put("/api/admin/expansions/:id", isAuthenticated, requireAdmin, async (req: any, res) => {
    try {
      const id = req.params.id;
      if (!isExpansionId(id)) return res.status(404).json({ message: "No such expansion" });
      if (typeof req.body?.granted !== "boolean") return res.status(400).json({ message: "granted must be true or false" });
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      const target = req.body?.userId ? await storage.getUser(Number(req.body.userId)) : username ? await storage.getUserByUsername(username) : undefined;
      if (!target) return res.status(404).json({ message: username ? `No player called "${username}".` : "Player not found" });
      const state = parseOnboardingState(target.onboardingState);
      const grant = req.body.granted
        // A fresh grant starts switched on, so the player sees it straight away.
        ? { granted: true, grantedBy: req.user.id as number, grantedAt: new Date().toISOString(), enabled: true }
        : { granted: false, enabled: false };
      const next = mergeOnboardingState(state, { expansions: { [id]: grant } });
      await storage.updateUser(target.id, { onboardingState: next as any });
      res.json({ userId: target.id, username: target.username, granted: req.body.granted });
    } catch (error) {
      console.error("Expansion grant error:", error);
      res.status(500).json({ message: "Failed to save" });
    }
  });
}

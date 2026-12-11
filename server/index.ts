import dotenv from "dotenv";
dotenv.config({ override: true });
// Preserve NODE_ENV — dotenv must not override what PM2/shell set for production
if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import { registerRoutes } from "./routes";
import { serveStatic, log } from "./static";
import { registerSeoRoutes } from "./seo";
import { storage, DatabaseStorage } from "./storage";
import { initDiscord, shutdownDiscord, sendToChannel } from "./discord";
import { startDiscordChoiceProcessor, stopDiscordChoiceProcessor } from "./discordChoiceProcessor";
import { startReengagementScheduler, stopReengagementScheduler } from "./lib/reengagement";
import { startWorldEventScheduler, stopWorldEventScheduler } from "./lib/worldEventEngine";
import { startEngagementJobs, stopEngagementJobs } from "./lib/engagementJobs";
import { serverLogger } from "./lib/logger";

const app = express();
// Behind nginx on prod — trust the first proxy hop so req.ip / x-forwarded-for
// reflect the real client (needed for the demo-turn per-IP rate limit).
app.set('trust proxy', 1);
app.use(compression({
  filter: (req, res) => {
    // Disable compression for SSE endpoints — buffering breaks the stream.
    if (req.path.includes('advance-story-stream')) return false;
    if (req.path === '/api/demo/turn') return false;
    return compression.filter(req, res);
  }
}));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      serverLogger.info({
        method: req.method,
        path,
        statusCode: res.statusCode,
        duration,
      }, `${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  // Initialize database with sample data if needed
  if (storage instanceof DatabaseStorage) {
    try {
      await storage.initializeSampleData();
      log('Sample data initialization completed successfully');
      
      // Run migration to add narrative data to existing dungeon maps
      await storage.migrateDungeonMapsWithNarrative();

      // Seed the SRD spell list if the table is empty. Nothing ever called
      // POST /api/spells/seed, so the `spells` table stayed empty in every
      // environment — which made the "Learn Spell" button a silent no-op,
      // because the client looked spells up by name in an empty table.
      // Add any SRD spells the table is missing (by name; existing rows are left
      // alone), so spells added to spellData.ts reach databases seeded earlier.
      // Non-SRD spells shipped before are marked so they're never offered again;
      // characters who already know them keep them.
      const { SRD_SPELLS, RETIRED_SPELLS } = await import("./spellData");
      const seeded = await storage.seedSpells(SRD_SPELLS);
      if (seeded) log(`Seeded ${seeded} SRD spells`);
      await storage.retireSpells(RETIRED_SPELLS);
    } catch (error) {
      console.error('Error initializing sample data:', error);
    }
  }
  
  registerSeoRoutes(app);
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = parseInt(process.env.PORT || "3000", 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
    
    // Initialize Discord bot in background (non-blocking, graceful failure)
    // Pass storage to enable slash command handling
    initDiscord(storage)
      .then((success: boolean) => {
        if (success) {
          log('Discord bot connected successfully');
        } else {
          log('Discord bot not available - integration optional');
        }
      })
      .catch((err: Error) => {
        log(`Discord initialization skipped: ${err.message}`);
      });

    // Drain choices tapped in Discord into the real turn engine (inbound half
    // of the Discord play loop). No-op unless INTERNAL_TASK_SECRET is set.
    startDiscordChoiceProcessor({
      storage,
      notifyChannel: async (campaignId: number, message: string) => {
        const c = await storage.getCampaign(campaignId);
        if (c?.discordChannelId) await sendToChannel(c.discordChannelId, message);
      },
    });

    // Gentle email re-engagement scheduler (no-op unless SMTP is configured)
    try {
      startReengagementScheduler();
    } catch (err) {
      log(`Re-engagement scheduler skipped: ${(err as Error).message}`);
    }

    // Turn the crank on the living world. The engine that moves region pressure, writes
    // whispers and aggregates discoveries was only ever reachable from a manual button on
    // the world map, so the world last changed on 2026-08-06 and stood still after that.
    // A world that has moved while you were away is the strongest reason to come back.
    try {
      startWorldEventScheduler();
    } catch (err) {
      log(`World event scheduler skipped: ${(err as Error).message}`);
    }

    // Nightly engagement bookkeeping: flag campaigns idle 7+ days so the
    // engagement report can show where players stop.
    try {
      startEngagementJobs();
    } catch (err) {
      log(`Engagement jobs skipped: ${(err as Error).message}`);
    }
  });
  
  // Graceful shutdown handlers
  process.on('SIGTERM', async () => {
    log('Shutting down...');
    stopReengagementScheduler();
    stopWorldEventScheduler();
    stopEngagementJobs();
    stopDiscordChoiceProcessor();
    await shutdownDiscord();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    log('Shutting down...');
    stopReengagementScheduler();
    stopWorldEventScheduler();
    stopEngagementJobs();
    stopDiscordChoiceProcessor();
    await shutdownDiscord();
    process.exit(0);
  });
})();

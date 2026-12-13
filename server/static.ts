import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { renderIndexHtml } from "./seo";
import { shareOverride } from "./play/share/meta";

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}

export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  // Content-hashed assets (Vite emits e.g. index-a1b2c3.js) are safe to cache
  // forever. index.html must NOT be cached — it references the hashed files.
  // Read once; each page gets its own title and description written in (server/seo.ts).
  const indexTemplate = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");

  // "/" skips static and goes through the catch-all below so it gets its page tags
  // too. Don't use `index: false` for that: it also stops sub-directories with their
  // own index.html (the Barrow Mouth at /barrow/) from being served.
  const staticFiles = express.static(distPath, {
    maxAge: "1y",
    immutable: true,
    setHeaders: (res, filePath) => {
      // The Barrow Mouth (client/public/barrow) isn't content-hashed: never cache it as immutable.
      if (filePath.endsWith(".html") || /[\\/]barrow[\\/]/.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  });
  app.use((req, res, next) => (req.path === "/" ? next() : staticFiles(req, res, next)));

  app.use("*", async (req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    // Shared heroes and tales get their own preview tags (server/play/share/meta.ts).
    const override = await shareOverride(req.originalUrl);
    res.type("html").send(renderIndexHtml(indexTemplate, req.originalUrl, override));
  });
}

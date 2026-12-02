import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import { User as SelectUser } from "@shared/schema";
import { randomUUID } from "crypto";
import * as OTPAuth from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { pool } from "./db";

const authenticator = OTPAuth.authenticator;

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

const scryptAsync = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
  const [hashed, salt] = stored.split(".");
  const hashedBuf = Buffer.from(hashed, "hex");
  const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return timingSafeEqual(hashedBuf, suppliedBuf);
}

const PgStore = connectPgSimple(session);

let _sessionMiddleware: ReturnType<typeof session> | null = null;

/**
 * The one session middleware instance, shared by Express and by the WebSocket
 * upgrade handler in routes.ts, so the upgrade path reads the same cookie from
 * the same pg-backed store rather than trusting a userId the client sends over
 * the socket.
 *
 * Built on first call, never at module scope. index.ts calls dotenv.config()
 * in its body, which under ESM runs only after every import has been
 * evaluated -- so anything reading process.env while this module is being
 * imported sees nothing. Reading SESSION_SECRET there would silently fall back
 * to a fresh randomUUID() on every boot and sign out every user on restart.
 */
export function getSessionMiddleware() {
  if (!_sessionMiddleware) {
    _sessionMiddleware = session({
      store: new PgStore({
        pool,
        tableName: 'session',
        createTableIfMissing: true,
      }),
      secret: process.env.SESSION_SECRET || randomUUID(),
      resave: false,
      saveUninitialized: false,
      cookie: {
        // Set COOKIE_SECURE=true in .env only when the server is behind HTTPS.
        // Defaults to false so HTTP deployments work; HTTPS deployments must opt in.
        secure: process.env.COOKIE_SECURE === 'true',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      },
    });
  }
  return _sessionMiddleware;
}

export function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSessionMiddleware());
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        const user = await storage.getUserByUsername(username);
        if (!user || !(await comparePasswords(password, user.password))) {
          return done(null, false);
        } else {
          // Update last login time
          await storage.updateUserLastLogin(user.id);
          return done(null, user);
        }
      } catch (error) {
        return done(error);
      }
    }),
  );

  passport.serializeUser((user, done) => done(null, user.id));
  
  passport.deserializeUser(async (id: number, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user);
    } catch (error) {
      done(error);
    }
  });

  // Register endpoint
  app.post("/api/register", async (req, res, next) => {
    try {
      // Guest names are reserved for one-shot-night guests (shared/rules/pregens.ts).
      if (typeof req.body?.username === "string" && req.body.username.toLowerCase().startsWith("guest-")) {
        return res.status(400).json({ message: "Usernames starting with \"guest-\" are reserved. Please choose another." });
      }
      const existingUser = await storage.getUserByUsername(req.body.username);
      if (existingUser) {
        return res.status(400).json({ message: "Username already exists" });
      }

      // Optional email (used only for gentle, opt-out re-engagement reminders).
      const email = typeof req.body.email === "string" && req.body.email.trim()
        ? req.body.email.trim()
        : undefined;

      const user = await storage.createUser({
        username: req.body.username,
        password: await hashPassword(req.body.password),
        ...(email ? { email } : {}),
      });

      req.login(user, async (err) => {
        if (err) return next(err);
        try {
          // Seed the first-run funnel so the client can route new users to /begin.
          await storage.updateUser(user.id, {
            lastLogin: new Date().toISOString(),
            onboardingState: {
              funnel: { step: "character", startedAt: new Date().toISOString() },
            } as any,
          });
        } catch (e) {
          console.warn("Failed to initialize new user state:", e);
        }
        const { password, twoFactorSecret, ...userWithoutSensitive } = user;
        res.status(201).json(userWithoutSensitive);
      });
    } catch (error) {
      console.error("Registration error:", error);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  // Login endpoint
  app.post("/api/login", (req, res, next) => {
    passport.authenticate("local", (err, user, info) => {
      if (err) return next(err);
      if (!user) {
        return res.status(401).json({ message: "Invalid username or password" });
      }
      req.login(user, async (err) => {
        if (err) return next(err);
        try {
          await storage.updateUser(user.id, { lastLogin: new Date().toISOString() });
        } catch (e) {
          console.warn("Failed to update lastLogin:", e);
        }
        const { password, twoFactorSecret, ...userWithoutSensitive } = user;
        res.status(200).json(userWithoutSensitive);
      });
    })(req, res, next);
  });

  // Logout endpoint
  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      res.sendStatus(200);
    });
  });

  // Current user info endpoint
  app.get("/api/user", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    const currentUser = req.user as SelectUser;
    const lastLogin = currentUser.lastLogin ? new Date(currentUser.lastLogin).getTime() : 0;
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    if (lastLogin < oneHourAgo) {
      storage.updateUser(currentUser.id, { lastLogin: new Date().toISOString() }).catch(() => {});
    }
    const { password, twoFactorSecret, ...userWithoutSensitive } = currentUser;
    res.json({ ...userWithoutSensitive, twoFactorEnabled: currentUser.twoFactorEnabled });
  });

  // Update profile endpoint
  app.patch("/api/user/profile", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const userId = (req.user as SelectUser).id;
      
      const profileSchema = z.object({
        displayName: z.string().min(1).max(100).optional(),
        email: z.string().email().optional().nullable()
      });
      
      const parseResult = profileSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ message: "Invalid input", errors: parseResult.error.flatten() });
      }
      
      const { displayName, email } = parseResult.data;
      
      const updates: { displayName?: string; email?: string | null } = {};
      if (displayName !== undefined) updates.displayName = displayName;
      if (email !== undefined) updates.email = email;
      
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No valid fields to update" });
      }
      
      const updated = await storage.updateUserProfile(userId, updates);
      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, twoFactorSecret, ...userWithoutSensitive } = updated;
      res.json(userWithoutSensitive);
    } catch (error) {
      console.error("Failed to update profile:", error);
      res.status(500).json({ message: "Failed to update profile" });
    }
  });

  // Change password endpoint
  app.post("/api/user/change-password", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const userId = (req.user as SelectUser).id;
      const { currentPassword, newPassword } = req.body;
      
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current and new password are required" });
      }
      
      if (newPassword.length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters" });
      }
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const isValid = await comparePasswords(currentPassword, user.password);
      if (!isValid) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }
      
      const hashedPassword = await hashPassword(newPassword);
      await storage.updateUser(userId, { password: hashedPassword });
      
      res.json({ message: "Password changed successfully" });
    } catch (error) {
      console.error("Failed to change password:", error);
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  // 2FA Setup - Generate secret and QR code
  app.post("/api/user/2fa/setup", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const user = req.user as SelectUser;
      
      if (user.twoFactorEnabled) {
        return res.status(400).json({ message: "2FA is already enabled" });
      }
      
      const secret = authenticator.generateSecret();
      const otpauth = authenticator.keyuri(user.username, "Everdice", secret);
      
      // Store secret temporarily (not enabled yet)
      await storage.updateUser(user.id, { twoFactorSecret: secret });
      
      const qrCodeDataUrl = await QRCode.toDataURL(otpauth);
      
      res.json({
        qrCode: qrCodeDataUrl,
        message: "Scan QR code with your authenticator app, then verify with a code"
      });
    } catch (error) {
      console.error("Failed to setup 2FA:", error);
      res.status(500).json({ message: "Failed to setup 2FA" });
    }
  });

  // 2FA Enable - Verify code and enable
  app.post("/api/user/2fa/enable", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const user = req.user as SelectUser;
      const { code } = req.body;
      
      if (!code) {
        return res.status(400).json({ message: "Verification code is required" });
      }
      
      // Get the latest user data with secret
      const currentUser = await storage.getUser(user.id);
      if (!currentUser?.twoFactorSecret) {
        return res.status(400).json({ message: "Please setup 2FA first" });
      }
      
      const isValid = authenticator.verify({ token: code, secret: currentUser.twoFactorSecret });
      if (!isValid) {
        return res.status(400).json({ message: "Invalid verification code" });
      }
      
      await storage.updateUser(user.id, { twoFactorEnabled: true });
      
      res.json({ message: "2FA enabled successfully" });
    } catch (error) {
      console.error("Failed to enable 2FA:", error);
      res.status(500).json({ message: "Failed to enable 2FA" });
    }
  });

  // 2FA Disable
  app.post("/api/user/2fa/disable", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const user = req.user as SelectUser;
      const { password } = req.body;
      
      if (!password) {
        return res.status(400).json({ message: "Password is required to disable 2FA" });
      }
      
      const currentUser = await storage.getUser(user.id);
      if (!currentUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const isValid = await comparePasswords(password, currentUser.password);
      if (!isValid) {
        return res.status(400).json({ message: "Invalid password" });
      }
      
      await storage.updateUser(user.id, { twoFactorEnabled: false, twoFactorSecret: null });
      
      res.json({ message: "2FA disabled successfully" });
    } catch (error) {
      console.error("Failed to disable 2FA:", error);
      res.status(500).json({ message: "Failed to disable 2FA" });
    }
  });

  // Redeem a `/everdice connect` code: ties the Discord account that ran the
  // command to the signed-in Everdice account, so its taps play as this user.
  app.post("/api/user/discord/connect", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const user = req.user as SelectUser;
      const code = String(req.body?.code ?? "").trim().toUpperCase();
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        return res.status(400).json({ message: "Enter the code the Everdice bot gave you in Discord." });
      }

      const connection = await storage.getDiscordConnectionByCode(code);
      if (!connection) {
        return res.status(400).json({ message: "That code wasn't found. Run /everdice connect in Discord for a fresh one." });
      }
      if (new Date(connection.expiresAt).getTime() < Date.now()) {
        await storage.deleteDiscordConnection(connection.id);
        return res.status(400).json({ message: "That code has expired. Run /everdice connect in Discord for a fresh one." });
      }

      // One Discord account plays as one Everdice account.
      const existing = await storage.getUserByDiscordId(connection.discordUserId);
      if (existing && existing.id !== user.id) {
        return res.status(409).json({ message: "That Discord account is already connected to a different Everdice account." });
      }

      await storage.linkDiscordAccount(user.id, connection.discordUserId, connection.discordUsername);
      await storage.deleteDiscordConnection(connection.id);
      res.json({ discordUsername: connection.discordUsername });
    } catch (error) {
      console.error("Failed to connect Discord:", error);
      res.status(500).json({ message: "Failed to connect Discord" });
    }
  });

  app.post("/api/user/discord/disconnect", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    try {
      const user = req.user as SelectUser;
      await storage.updateUser(user.id, { discordUserId: null, discordUsername: null });
      res.json({ message: "Discord disconnected" });
    } catch (error) {
      console.error("Failed to disconnect Discord:", error);
      res.status(500).json({ message: "Failed to disconnect Discord" });
    }
  });
}

// Authentication middleware
export function isAuthenticated(req: any, res: any, next: any) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ message: "Authentication required" });
}

// Admin middleware - must be used after isAuthenticated.
// Full admin only: this is the gate for granting/revoking admin and co-admin,
// and for anything touching the user roster. Co-admins do NOT pass.
export function requireAdmin(req: any, res: any, next: any) {
  if (req.user?.isAdmin) {
    return next();
  }
  res.status(403).json({ message: "Admin access required" });
}

// "Staff" = full admin OR co-admin.
// Co-admins get analytics, the feedback inbox, and community moderation —
// but never the ability to grant or revoke admin/co-admin status.
export function isStaff(user: any): boolean {
  return !!(user?.isAdmin || user?.isCoAdmin);
}

// Staff middleware - must be used after isAuthenticated
export function requireStaff(req: any, res: any, next: any) {
  if (isStaff(req.user)) {
    return next();
  }
  res.status(403).json({ message: "Staff access required" });
}
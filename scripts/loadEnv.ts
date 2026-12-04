/**
 * Load .env before anything else. Import this FIRST in a script:
 *
 *   import "./loadEnv";
 *   import { db } from "../server/db";
 *
 * Imports are evaluated before the importing file's own code runs, so a
 * `dotenv.config()` call written below the imports comes too late: server/db
 * has already thrown "DATABASE_URL must be set". As a side-effect import listed
 * first, this module runs before server/db is evaluated.
 */
import dotenv from "dotenv";
dotenv.config({ override: true });

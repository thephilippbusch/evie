import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/**
 * evie's BetterAuth instance, persisted through Drizzle into the `auth` schema.
 * `schema` is the generated `authSchema.ts`. It is a parameter, not an import,
 * so the BetterAuth CLI can load this config to generate that file.
 */
export const makeAuth = (db: PgDatabase<PgQueryResultHKT>, schema: Record<string, unknown>) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schemaName: "auth", schema }),
    emailAndPassword: { enabled: true },
  });

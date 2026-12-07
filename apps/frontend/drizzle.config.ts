import { defineConfig } from "drizzle-kit";

// drizzle-kit reads this to generate the migrations of the `auth` schema from
// the BetterAuth schema. scripts/migrateAuth.ts applies them; never `push`
// outside local dev. DRIZZLE_OUT lets the check-codegen task generate into a
// temporary copy of drizzle/.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/platform/auth/authSchema.ts",
  schemaFilter: ["auth"],
  out: process.env.DRIZZLE_OUT ?? "./drizzle",
  migrations: { schema: "auth", table: "__drizzle_migrations" },
  dbCredentials: { url: process.env.AUTH_DATABASE_URL ?? "" },
});

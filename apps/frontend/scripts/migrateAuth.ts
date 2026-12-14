import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Applies the pending migrations in `migrationsFolder` to the `auth` schema and
 * records them in `auth.__drizzle_migrations`, as `drizzle.config.ts` sets.
 * Connect as `evie_auth`, the role that owns `auth`.
 */
export const migrateAuth = async (url: string, migrationsFolder = "drizzle"): Promise<void> => {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), {
      migrationsFolder,
      migrationsSchema: "auth",
      migrationsTable: "__drizzle_migrations",
    });
  } finally {
    await client.end();
  }
};

// Run by `moon run frontend:migrate` from apps/frontend, and as the
// `auth-migrations` binary in the `frontend-migrate` image, next to its drizzle/
// folder.
if (import.meta.main) {
  const url = process.env.AUTH_DATABASE_URL;
  if (!url) {
    console.error("AUTH_DATABASE_URL is not set.");
    process.exit(1);
  }
  await migrateAuth(url);
  console.log("Applied the pending auth migrations.");
}

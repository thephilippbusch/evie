import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import { migrateAuth } from "./migrateAuth";

// The same tag and roles as compose.yaml, so the test sees the privileges of
// the local stack.
const IMAGE = "postgres:19-alpine";
const INIT_ROLES = join(import.meta.dir, "../../../scripts/postgres-init-roles.sh");
const MIGRATIONS = join(import.meta.dir, "../drizzle");

let container: StartedPostgreSqlContainer;

const urlAs = (role: string) =>
  `postgres://${role}:${role}@${container.getHost()}:${container.getPort()}/evie`;

const queryAs = async <T>(role: string, run: (sql: postgres.Sql) => Promise<T>) => {
  const sql = postgres(urlAs(role), { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end();
  }
};

beforeAll(async () => {
  container = await new PostgreSqlContainer(IMAGE)
    .withDatabase("evie")
    .withUsername("postgres")
    .withPassword("postgres")
    .withCopyFilesToContainer([
      { source: INIT_ROLES, target: "/docker-entrypoint-initdb.d/init-roles.sh", mode: 0o755 },
    ])
    .start();
  await migrateAuth(urlAs("evie_auth"), MIGRATIONS);
}, 120_000);

afterAll(async () => {
  await container?.stop();
});

describe("migrateAuth", () => {
  test("creates the BetterAuth tables in the auth schema, owned by evie_auth", async () => {
    const tables = await queryAs(
      "evie_auth",
      (sql) =>
        sql<{ tablename: string; tableowner: string }[]>`
        select tablename, tableowner from pg_tables where schemaname = 'auth' order by tablename`,
    );

    expect(tables.map((t) => t.tablename)).toEqual([
      "__drizzle_migrations",
      "account",
      "jwks",
      "session",
      "user",
      "verification",
    ]);
    expect(new Set(tables.map((t) => t.tableowner))).toEqual(new Set(["evie_auth"]));
  });

  test("applies nothing on a second run", async () => {
    await migrateAuth(urlAs("evie_auth"), MIGRATIONS);

    const applied = await queryAs(
      "evie_auth",
      (sql) => sql`select id from auth.__drizzle_migrations`,
    );
    const migrations = readdirSync(MIGRATIONS).filter((file) => file.endsWith(".sql"));
    expect(applied).toHaveLength(migrations.length);
  });

  test("denies evie_backend access to the auth schema", async () => {
    const error = await queryAs("evie_backend", (sql) => sql`select * from auth."user"`).catch(
      (e: Error) => e,
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("permission denied for schema auth");
  });

  test("denies evie_auth tables in the public schema", async () => {
    const error = await queryAs(
      "evie_auth",
      (sql) => sql`create table public.probe (id int)`,
    ).catch((e: Error) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("permission denied for schema public");
  });
});

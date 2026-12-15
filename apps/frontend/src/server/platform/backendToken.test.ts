import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { ConfigProvider, type Effect, Layer, ManagedRuntime } from "effect";
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from "jose";
import postgres from "postgres";
import { UserId } from "~/server/kernel/session";
import { authDatabaseLive } from "./auth/authDatabase";
import { authHandler } from "./auth/authHandler";
import { type Auth, authLive } from "./auth/authLive";
import { BACKEND_AUDIENCE } from "./auth/betterAuth";
import { BackendToken, backendTokenLive } from "./backendToken";

// The same image, roles and migrations as sessionLive.test.ts, so the jwks table exists as in the
// local stack.
const IMAGE = "postgres:19-alpine";
const INIT_ROLES = join(import.meta.dir, "../../../../../scripts/postgres-init-roles.sh");
const MIGRATIONS = join(import.meta.dir, "../../../drizzle");
const BASE_URL = "http://127.0.0.1:3000";

let container: StartedPostgreSqlContainer;
let runtime: ManagedRuntime.ManagedRuntime<BackendToken | Auth, unknown>;

const run = <A, E>(effect: Effect.Effect<A, E, BackendToken | Auth>) => runtime.runPromise(effect);

const tokenFor = (userId: string) =>
  run(BackendToken.use((tokens) => tokens.forUser(UserId.make(userId))));

/** A GET to BetterAuth's endpoint at `path` under `/api/auth`, through the route's handler. */
const getAuth = (path: string) => run(authHandler(new Request(`${BASE_URL}/api/auth${path}`)));

const verifyWithJwks = async (token: string) => {
  const jwks = (await (await getAuth("/jwks")).json()) as JSONWebKeySet;
  return jwtVerify(token, createLocalJWKSet(jwks), {
    issuer: BASE_URL,
    audience: BACKEND_AUDIENCE,
    algorithms: ["EdDSA"],
  });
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
  const url = `postgres://evie_auth:evie_auth@${container.getHost()}:${container.getPort()}/evie`;

  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), {
    migrationsFolder: MIGRATIONS,
    migrationsSchema: "auth",
    migrationsTable: "__drizzle_migrations",
  });
  await client.end();

  runtime = ManagedRuntime.make(
    backendTokenLive.pipe(
      Layer.provideMerge(authLive),
      Layer.provide(authDatabaseLive),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromUnknown({
            AUTH_DATABASE_URL: url,
            BETTER_AUTH_SECRET: "test-only-secret-with-at-least-32-characters",
            BETTER_AUTH_URL: BASE_URL,
          }),
        ),
      ),
    ),
  );
}, 120_000);

afterAll(async () => {
  await runtime?.dispose();
  await container?.stop();
});

describe("backendTokenLive", () => {
  test("signs a token that verifies against /api/auth/jwks", async () => {
    const token = await tokenFor("user-1");

    const { payload, protectedHeader } = await verifyWithJwks(token);

    expect(protectedHeader.alg).toBe("EdDSA");
    expect(protectedHeader.kid).toBeString();
    expect(payload).toMatchObject({ sub: "user-1", iss: BASE_URL, aud: BACKEND_AUDIENCE });
  });

  test("lets the token expire after 5 minutes", async () => {
    const before = Math.floor(Date.now() / 1000);

    const { payload } = await verifyWithJwks(await tokenFor("user-1"));

    expect(payload.exp).toBeGreaterThanOrEqual(before + 300);
    expect(payload.exp).toBeLessThanOrEqual(before + 301);
  });

  test("serves an Ed25519 public key without the private part", async () => {
    await tokenFor("user-1");

    const { keys } = (await (await getAuth("/jwks")).json()) as JSONWebKeySet;

    expect(keys).not.toHaveLength(0);
    for (const key of keys) {
      expect(key).toMatchObject({ kty: "OKP", crv: "Ed25519", alg: "EdDSA" });
      expect(key).not.toHaveProperty("d");
    }
  });

  test("keeps GET /api/auth/token disabled, so browsers get no token", async () => {
    const response = await getAuth("/token");

    expect(response.status).toBe(404);
  });
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { ConfigProvider, Effect, Layer, Logger, ManagedRuntime, Option } from "effect";
import postgres from "postgres";
import { Session } from "~/server/kernel/session";
import { authDatabaseLive } from "./authDatabase";
import { authHandler } from "./authHandler";
import { Auth, authLive } from "./authLive";
import { sessionLive } from "./sessionLive";

// The same tag and roles as compose.yaml, and the migrations `moon run frontend:migrate` applies,
// so BetterAuth runs against the tables and privileges of the local stack.
const IMAGE = "postgres:19-alpine";
const INIT_ROLES = join(import.meta.dir, "../../../../../../scripts/postgres-init-roles.sh");
const MIGRATIONS = join(import.meta.dir, "../../../../drizzle");
const BASE_URL = "http://127.0.0.1:3000";

/** Session and Auth on the database at `url`, as runtime.ts wires them. */
const authLayerFor = (url: string) =>
  sessionLive.pipe(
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
  );

let container: StartedPostgreSqlContainer;
let runtime: ManagedRuntime.ManagedRuntime<Session | Auth, unknown>;

const run = <A, E>(effect: Effect.Effect<A, E, Session | Auth>) => runtime.runPromise(effect);

const auth = () => run(Auth.useSync((instance) => instance));

const currentUser = (headers: Headers) => run(Session.use((session) => session.current(headers)));

/** The request headers of a browser that got the response's cookies. */
const headersWithCookiesOf = (response: Response) =>
  new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  });

const signUp = async (email: string, password = "correct horse battery") =>
  (await auth()).api.signUpEmail({
    body: { name: "Ada Lovelace", email, password },
    asResponse: true,
  });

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

  runtime = ManagedRuntime.make(authLayerFor(url));
}, 120_000);

afterAll(async () => {
  await runtime?.dispose();
  await container?.stop();
});

describe("sessionLive", () => {
  test("returns the user behind the cookie that sign-up sets", async () => {
    const response = await signUp("ada@evie.test");

    const user = await currentUser(headersWithCookiesOf(response));

    expect(response.status).toBe(200);
    expect(Option.getOrThrow(user)).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@evie.test",
    });
  });

  test("keeps the session in an HTTP-only, SameSite=Lax cookie", async () => {
    const response = await signUp("grace@evie.test");

    const [sessionCookie] = response.headers.getSetCookie();

    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
  });

  test("signs up through authHandler with an HTTP-only cookie that then reads as signed in", async () => {
    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({
        name: "Ada Lovelace",
        email: "handler@evie.test",
        password: "correct horse battery",
      }),
    });

    const response = await run(authHandler(request));
    const [sessionCookie] = response.headers.getSetCookie();
    const user = await currentUser(headersWithCookiesOf(response));

    expect(response.status).toBe(200);
    expect(sessionCookie).toStartWith("better-auth.session_token=");
    expect(sessionCookie).toContain("HttpOnly");
    expect(Option.getOrThrow(user).email).toBe("handler@evie.test");
  });

  test("returns the user again for a later request with the same cookie", async () => {
    const headers = headersWithCookiesOf(await signUp("reload@evie.test"));

    await currentUser(headers);
    const user = await currentUser(headers);

    expect(Option.getOrThrow(user).email).toBe("reload@evie.test");
  });

  test("returns None without a cookie", async () => {
    const user = await currentUser(new Headers());

    expect(Option.isNone(user)).toBe(true);
  });

  test("returns None for a forged cookie", async () => {
    const user = await currentUser(
      new Headers({ cookie: "better-auth.session_token=forged.token" }),
    );

    expect(Option.isNone(user)).toBe(true);
  });

  test("fails with AuthUnavailable when the database is down, and keeps the token out of the log", async () => {
    const headers = headersWithCookiesOf(await signUp("down@evie.test"));
    const [token] = (headers.get("cookie") ?? "").replace(/^[^=]*=/, "").split(".");
    const messages: Array<unknown> = [];
    const captureLogs = Logger.layer([Logger.make(({ message }) => messages.push(message))]);

    // Nothing listens on port 1, so every query fails to connect.
    const error = await Effect.runPromise(
      Effect.flip(Session.use((session) => session.current(headers))).pipe(
        Effect.provide(authLayerFor("postgres://evie_auth:evie_auth@127.0.0.1:1/evie")),
        Effect.provide(captureLogs),
      ),
    );

    expect(error._tag).toBe("AuthUnavailable");
    expect(token).not.toBe("");
    expect(messages).not.toHaveLength(0);
    expect(JSON.stringify(messages)).not.toContain(token);
  });

  test("returns None after sign-out", async () => {
    const headers = headersWithCookiesOf(await signUp("signout@evie.test"));

    const signOut = await (await auth()).api.signOut({ headers, asResponse: true });
    const user = await currentUser(headers);

    expect(signOut.status).toBe(200);
    expect(Option.isNone(user)).toBe(true);
  });

  test("signs in with the right password and sets a new session cookie", async () => {
    await signUp("signin@evie.test", "the right password");

    const response = await (await auth()).api.signInEmail({
      body: { email: "signin@evie.test", password: "the right password" },
      asResponse: true,
    });
    const user = await currentUser(headersWithCookiesOf(response));

    expect(Option.getOrThrow(user).email).toBe("signin@evie.test");
  });

  test("rejects a wrong password with INVALID_EMAIL_OR_PASSWORD", async () => {
    await signUp("wrong@evie.test", "the right password");

    const response = await (await auth()).api.signInEmail({
      body: { email: "wrong@evie.test", password: "a wrong password" },
      asResponse: true,
    });

    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await response.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  });

  test("rejects a second sign-up with the same email with USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", async () => {
    await signUp("taken@evie.test");

    const response = await signUp("taken@evie.test");

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" });
  });

  test("rejects a password under 8 characters with PASSWORD_TOO_SHORT", async () => {
    const response = await signUp("short@evie.test", "short");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
  });
});

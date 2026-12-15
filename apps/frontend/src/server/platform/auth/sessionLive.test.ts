import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { ConfigProvider, Effect, Layer, Logger, ManagedRuntime, Option } from "effect";
import postgres from "postgres";
import { type EmailMessage, Mailer, MailUnavailable } from "~/server/kernel/mailer";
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
const CALLBACK_PATH = "/email-verified";

/** Every email sent during the run. Each test uses its own addresses. */
const sentEmails: Array<EmailMessage> = [];

/** Keeps each email, except to addresses that start with `undeliverable`, where the server fails. */
const capturingMailer = Layer.succeed(
  Mailer,
  Mailer.of({
    send: (message) =>
      message.to.startsWith("undeliverable")
        ? Effect.fail(new MailUnavailable())
        : Effect.sync(() => void sentEmails.push(message)),
  }),
);

/** Session and Auth on the database at `url`, as runtime.ts wires them. */
const authLayerFor = (url: string) =>
  sessionLive.pipe(
    Layer.provideMerge(authLive),
    Layer.provide(authDatabaseLive),
    Layer.provide(capturingMailer),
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

const emailsTo = (email: string) => sentEmails.filter((message) => message.to === email);

/** The verification link in the last email to `email`. */
const linkSentTo = (email: string) => {
  const link = emailsTo(email)
    .at(-1)
    ?.text.match(/https?:\/\/\S*\/verify-email\?\S+/)?.[0];
  if (link === undefined) {
    throw new Error(`No verification link was sent to ${email}`);
  }
  return link;
};

/** Opens a link in the browser: a GET through the `/api/auth/*` handler. */
const open = (link: string) => run(authHandler(new Request(link)));

const signUp = async (email: string, password = "correct horse battery") =>
  (await auth()).api.signUpEmail({
    body: { name: "Ada Lovelace", email, password, callbackURL: CALLBACK_PATH },
    asResponse: true,
  });

/** Signs up and opens the link from the email; the response sets the session cookie. */
const signUpConfirmed = async (email: string, password = "correct horse battery") => {
  await signUp(email, password);
  return open(linkSentTo(email));
};

const requestVerificationEmail = async (email: string) =>
  (await auth()).api.sendVerificationEmail({
    body: { email, callbackURL: CALLBACK_PATH },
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
  test("sends one verification email on sign-up and sets no session", async () => {
    const response = await signUp("verify@evie.test");

    const user = await currentUser(headersWithCookiesOf(response));

    expect(response.status).toBe(200);
    expect(Option.isNone(user)).toBe(true);
    expect(emailsTo("verify@evie.test")).toHaveLength(1);
  });

  test("rejects sign-in before the address is confirmed with EMAIL_NOT_VERIFIED, and sends no new link", async () => {
    await signUp("unconfirmed@evie.test", "the right password");

    const response = await (await auth()).api.signInEmail({
      body: { email: "unconfirmed@evie.test", password: "the right password" },
      asResponse: true,
    });

    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await response.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    expect(emailsTo("unconfirmed@evie.test")).toHaveLength(1);
  });

  test("confirms the address and signs in when the link is opened", async () => {
    await signUp("confirm@evie.test");

    const response = await open(linkSentTo("confirm@evie.test"));
    const user = await currentUser(headersWithCookiesOf(response));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(CALLBACK_PATH);
    expect(Option.getOrThrow(user)).toMatchObject({
      name: "Ada Lovelace",
      email: "confirm@evie.test",
    });
  });

  test("sends a forged link back to the page with INVALID_TOKEN and signs in nobody", async () => {
    const response = await open(
      `${BASE_URL}/api/auth/verify-email?token=forged&callbackURL=${encodeURIComponent(CALLBACK_PATH)}`,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${CALLBACK_PATH}?error=INVALID_TOKEN`);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  test("keeps the session in an HTTP-only, SameSite=Lax cookie", async () => {
    const response = await signUpConfirmed("grace@evie.test");

    const [sessionCookie] = response.headers.getSetCookie();

    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
  });

  test("signs up through authHandler with the email in the reader's language, and the link signs in", async () => {
    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, "accept-language": "de" },
      body: JSON.stringify({
        name: "Ada Lovelace",
        email: "handler@evie.test",
        password: "correct horse battery",
        callbackURL: CALLBACK_PATH,
      }),
    });

    const signUpResponse = await run(authHandler(request));
    const [email] = emailsTo("handler@evie.test");
    const response = await open(linkSentTo("handler@evie.test"));
    const [sessionCookie] = response.headers.getSetCookie();
    const user = await currentUser(headersWithCookiesOf(response));

    expect(signUpResponse.status).toBe(200);
    expect(email?.subject).toBe("Bestätige deine E-Mail-Adresse");
    expect(sessionCookie).toStartWith("better-auth.session_token=");
    expect(sessionCookie).toContain("HttpOnly");
    expect(Option.getOrThrow(user).email).toBe("handler@evie.test");
  });

  test("returns the user again for a later request with the same cookie", async () => {
    const headers = headersWithCookiesOf(await signUpConfirmed("reload@evie.test"));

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
    const headers = headersWithCookiesOf(await signUpConfirmed("down@evie.test"));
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
    const headers = headersWithCookiesOf(await signUpConfirmed("signout@evie.test"));

    const signOut = await (await auth()).api.signOut({ headers, asResponse: true });
    const user = await currentUser(headers);

    expect(signOut.status).toBe(200);
    expect(Option.isNone(user)).toBe(true);
  });

  test("signs in with the right password once the address is confirmed", async () => {
    await signUpConfirmed("signin@evie.test", "the right password");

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

  test("answers a second sign-up with the same email like a new one, and sends no second email", async () => {
    await signUp("taken@evie.test");

    const response = await signUp("taken@evie.test");

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(emailsTo("taken@evie.test")).toHaveLength(1);
  });

  test("rejects a password under 8 characters with PASSWORD_TOO_SHORT", async () => {
    const response = await signUp("short@evie.test", "short");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
  });

  test("sends a new link on request for an unconfirmed address", async () => {
    await signUp("resend@evie.test");

    const response = await requestVerificationEmail("resend@evie.test");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
    expect(emailsTo("resend@evie.test")).toHaveLength(2);
  });

  test("answers a link request for an unknown, a confirmed or an undeliverable address the same way", async () => {
    await signUpConfirmed("confirmed@evie.test");
    await signUp("undeliverable@evie.test");

    const responses = await Promise.all(
      ["nobody@evie.test", "confirmed@evie.test", "undeliverable@evie.test"].map(
        requestVerificationEmail,
      ),
    );

    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: true });
    }
    expect(emailsTo("nobody@evie.test")).toEqual([]);
    expect(emailsTo("confirmed@evie.test")).toHaveLength(1);
  });
});

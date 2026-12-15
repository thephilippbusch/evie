import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins/jwt";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/** The `aud` of the user tokens for the backend; `apps/backend/src/identity/verifier.rs` checks it. */
export const BACKEND_AUDIENCE = "evie-backend";

type AuthOptions = {
  readonly db: PgDatabase<PgQueryResultHKT>;
  /** The generated `authSchema.ts`. */
  readonly schema: Record<string, unknown>;
  /** Signs the session cookie; at least 32 characters. */
  readonly secret: string;
  /** The app's public origin, such as `http://127.0.0.1:3000`; BetterAuth trusts only requests from it. */
  readonly baseURL: string;
};

/**
 * evie's BetterAuth instance, persisted through Drizzle into the `auth` schema.
 * `schema` is a parameter, not an import, so the BetterAuth CLI can load this
 * config to generate that file.
 *
 * Sessions are stateful: the `session` table holds them, and the browser keeps
 * only a signed token in an HTTP-only, SameSite=Lax cookie, which is Secure when
 * `baseURL` is https.
 *
 * The JWT plugin signs the short-lived user tokens the BFF sends to the backend, with Ed25519 keys
 * from the `jwks` table, encrypted with `secret`. The backend checks them against the public keys
 * at `/api/auth/jwks`. Only the server signs tokens: `/token` is disabled, and `get-session` sets
 * no `set-auth-jwt` header, so a browser never gets one.
 */
export const makeAuth = ({ db, schema, secret, baseURL }: AuthOptions) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schemaName: "auth", schema }),
    secret,
    baseURL,
    emailAndPassword: { enabled: true },
    plugins: [
      jwt({
        jwks: { keyPairConfig: { alg: "EdDSA", crv: "Ed25519" } },
        jwt: { issuer: baseURL, audience: BACKEND_AUDIENCE, expirationTime: "5m" },
        disableSettingJwtHeader: true,
      }),
    ],
    disabledPaths: ["/token"],
    logger: {
      // BetterAuth passes the error as an extra argument, and Drizzle's errors quote the query's
      // parameters, such as session tokens. Only the message is safe to log.
      log: (level, message) => console[level](`[Better Auth] ${message}`),
    },
  });

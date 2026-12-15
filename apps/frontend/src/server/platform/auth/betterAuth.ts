import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/** Sends the link that confirms a user's email address; `url` holds the token, so never log it. */
type SendVerificationEmail = (
  data: { readonly user: { readonly name: string; readonly email: string }; readonly url: string },
  request?: Request,
) => Promise<void>;

type AuthOptions = {
  readonly db: PgDatabase<PgQueryResultHKT>;
  /** The generated `authSchema.ts`. */
  readonly schema: Record<string, unknown>;
  /** Signs the session cookie; at least 32 characters. */
  readonly secret: string;
  /** The app's public origin, such as `http://127.0.0.1:3000`; BetterAuth trusts only requests from it. */
  readonly baseURL: string;
  readonly sendVerificationEmail: SendVerificationEmail;
};

// The verification email says the link works for one hour.
const VERIFICATION_LINK_LIFETIME_SECONDS = 60 * 60;

/**
 * evie's BetterAuth instance, persisted through Drizzle into the `auth` schema.
 * `schema` is a parameter, not an import, so the BetterAuth CLI can load this
 * config to generate that file.
 *
 * Sessions are stateful: the `session` table holds them, and the browser keeps
 * only a signed token in an HTTP-only, SameSite=Lax cookie, which is Secure when
 * `baseURL` is https.
 *
 * New users confirm their email address before they get a session: sign-up sends
 * the link and sets no cookie, sign-in fails with `EMAIL_NOT_VERIFIED` until the
 * link is opened, and opening it signs the user in.
 */
export const makeAuth = ({ db, schema, secret, baseURL, sendVerificationEmail }: AuthOptions) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schemaName: "auth", schema }),
    secret,
    baseURL,
    emailAndPassword: { enabled: true, requireEmailVerification: true },
    emailVerification: {
      sendOnSignUp: true,
      // A new link only when the person asks for one on the page.
      sendOnSignIn: false,
      autoSignInAfterVerification: true,
      expiresIn: VERIFICATION_LINK_LIFETIME_SECONDS,
      sendVerificationEmail,
    },
    logger: {
      // BetterAuth passes the error as an extra argument, and Drizzle's errors quote the query's
      // parameters, such as session tokens. Only the message is safe to log.
      log: (level, message) => console[level](`[Better Auth] ${message}`),
    },
  });

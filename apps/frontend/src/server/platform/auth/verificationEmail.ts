import { Effect } from "effect";
import { de } from "~/i18n/dictionaries/de";
import { type Dictionary, en } from "~/i18n/dictionaries/en";
import { type Locale, resolveLocale } from "~/i18n/locale";
import { type EmailMessage, Mailer } from "~/server/kernel/mailer";

const dictionaries: Record<Locale, Dictionary> = { de, en };

/** What BetterAuth passes for one verification email; `url` holds the token. */
type VerificationEmailData = {
  readonly user: { readonly name: string; readonly email: string };
  readonly url: string;
};

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// The name is whatever the person typed at sign-up, so it must not turn into markup.
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);

const renderVerificationEmail = (
  locale: Locale,
  { user, url }: VerificationEmailData,
): EmailMessage => {
  const texts = dictionaries[locale].email.verification;
  const greeting = texts.greeting(user.name);
  const href = escapeHtml(url);
  return {
    to: user.email,
    subject: texts.subject,
    text: [greeting, texts.body, url, `${texts.linkExpiry} ${texts.ignore}`].join("\n\n"),
    html: [
      `<!doctype html><html lang="${locale}"><body>`,
      `<p>${escapeHtml(greeting)}</p>`,
      `<p>${escapeHtml(texts.body)}</p>`,
      `<p><a href="${href}">${escapeHtml(texts.button)}</a></p>`,
      `<p>${escapeHtml(texts.linkFallback)}<br>${href}</p>`,
      `<p>${escapeHtml(texts.linkExpiry)} ${escapeHtml(texts.ignore)}</p>`,
      "</body></html>",
    ].join("\n"),
  };
};

/**
 * Sends the link that confirms a user's email address, in the language of the request that asked
 * for it: sign-up or a resend. A mail failure is logged by the `Mailer` adapter and then ignored,
 * because a failing request would tell a stranger that the address has an unconfirmed account.
 * The person can ask for a new link.
 */
export const sendVerificationEmail = (data: VerificationEmailData, request?: Request) =>
  Mailer.use((mailer) =>
    mailer.send(
      renderVerificationEmail(
        resolveLocale({
          cookie: request?.headers.get("cookie"),
          acceptLanguage: request?.headers.get("accept-language"),
        }),
        data,
      ),
    ),
  ).pipe(Effect.catchTag("MailUnavailable", () => Effect.void));

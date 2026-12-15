import { Config, Effect, Layer } from "effect";
import { createTransport } from "nodemailer";
import { Mailer, MailUnavailable } from "~/server/kernel/mailer";
import { describeFailure } from "~/server/platform/auth/describeFailure";

/**
 * The kernel's `Mailer` port on an SMTP server, such as Mailpit in the local stack. It sends without
 * authentication and uses TLS only when the server offers STARTTLS.
 */
export const smtpMailerLive = Layer.effect(
  Mailer,
  Effect.gen(function* () {
    const host = yield* Config.String("SMTP_HOST");
    const port = yield* Config.Int("SMTP_PORT");
    const from = yield* Config.String("MAIL_FROM");
    const transport = createTransport({ host, port, secure: false });
    return Mailer.of({
      send: (message) =>
        Effect.tryPromise({
          try: () => transport.sendMail({ from, ...message }),
          // Only the error names: the message holds the link, and SMTP errors may quote it.
          catch: describeFailure,
        }).pipe(
          Effect.tapError((failure) =>
            Effect.logError("The mail server didn't take the email", failure),
          ),
          Effect.mapError(() => new MailUnavailable()),
          Effect.asVoid,
        ),
    });
  }),
);

import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { type EmailMessage, Mailer, MailUnavailable } from "~/server/kernel/mailer";
import { sendVerificationEmail } from "./verificationEmail";

const VERIFY_URL =
  "http://127.0.0.1:3000/api/auth/verify-email?token=abc.def&callbackURL=%2Femail-verified";

const ADA = { user: { name: "Ada Lovelace", email: "ada@evie.test" }, url: VERIFY_URL };

/** Sends the email through a `Mailer` that keeps the message, and returns it. */
const sentMessage = async (data: typeof ADA, request?: Request): Promise<EmailMessage> => {
  const sent: Array<EmailMessage> = [];
  const capturingMailer = Layer.succeed(
    Mailer,
    Mailer.of({ send: (message) => Effect.sync(() => void sent.push(message)) }),
  );
  await Effect.runPromise(
    sendVerificationEmail(data, request).pipe(Effect.provide(capturingMailer)),
  );
  const [message] = sent;
  expect(sent).toHaveLength(1);
  if (message === undefined) {
    throw new Error("No email was sent");
  }
  return message;
};

const requestWith = (headers: Record<string, string>) =>
  new Request("http://127.0.0.1:3000/api/auth/sign-up/email", { method: "POST", headers });

describe("sendVerificationEmail", () => {
  test("sends the link to the user's address in English by default", async () => {
    const message = await sentMessage(ADA);

    expect(message.to).toBe("ada@evie.test");
    expect(message.subject).toBe("Confirm your email address");
    expect(message.text).toContain("Hi Ada Lovelace,");
    expect(message.text).toContain(VERIFY_URL);
    expect(message.html).toContain(`href="${VERIFY_URL.replace("&", "&amp;")}"`);
  });

  test("writes in German for a request that prefers German", async () => {
    const message = await sentMessage(ADA, requestWith({ "accept-language": "de-AT,de;q=0.9" }));

    expect(message.subject).toBe("Bestätige deine E-Mail-Adresse");
    expect(message.text).toContain("Hallo Ada Lovelace,");
    expect(message.html).toContain('<html lang="de">');
  });

  test("follows the locale cookie over Accept-Language", async () => {
    const message = await sentMessage(
      ADA,
      requestWith({ cookie: "locale=en", "accept-language": "de" }),
    );

    expect(message.subject).toBe("Confirm your email address");
  });

  test("escapes the name in the HTML body", async () => {
    const message = await sentMessage({
      ...ADA,
      user: { ...ADA.user, name: '<script>alert("hi")</script>' },
    });

    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;script&gt;alert(&quot;hi&quot;)&lt;/script&gt;");
  });

  test("succeeds when the mail server is down, so the answer doesn't depend on the address", async () => {
    const failingMailer = Layer.succeed(
      Mailer,
      Mailer.of({ send: () => Effect.fail(new MailUnavailable()) }),
    );

    const exit = await Effect.runPromiseExit(
      sendVerificationEmail(ADA).pipe(Effect.provide(failingMailer)),
    );

    expect(exit._tag).toBe("Success");
  });
});

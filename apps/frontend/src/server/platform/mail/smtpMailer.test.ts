import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import { ConfigProvider, Effect, Layer, Logger } from "effect";
import { type EmailMessage, Mailer } from "~/server/kernel/mailer";
import { smtpMailerLive } from "./smtpMailer";

/** What the SMTP server received for one message: the envelope and the raw data. */
type Received = { readonly from: string; readonly to: string; readonly data: string };

/**
 * A minimal SMTP server on a free local port. It accepts every message, offers no STARTTLS or
 * authentication, and keeps what it received.
 */
const startSmtpServer = async () => {
  const received: Array<Received> = [];
  const server = createServer((socket) => {
    let buffer = "";
    let envelope = { from: "", to: "" };
    let inData = false;
    socket.write("220 smtp.test ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      while (true) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) {
            return;
          }
          received.push({ ...envelope, data: buffer.slice(0, end) });
          buffer = buffer.slice(end + 5);
          inData = false;
          socket.write("250 OK\r\n");
          continue;
        }
        const lineEnd = buffer.indexOf("\r\n");
        if (lineEnd === -1) {
          return;
        }
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const command = line.slice(0, 4).toUpperCase();
        if (command === "EHLO" || command === "HELO") {
          socket.write("250 smtp.test\r\n");
        } else if (command === "MAIL") {
          envelope = { ...envelope, from: line.replace(/^MAIL FROM:<([^>]*)>.*$/i, "$1") };
          socket.write("250 OK\r\n");
        } else if (command === "RCPT") {
          envelope = { ...envelope, to: line.replace(/^RCPT TO:<([^>]*)>.*$/i, "$1") };
          socket.write("250 OK\r\n");
        } else if (command === "DATA") {
          inData = true;
          socket.write("354 Go ahead\r\n");
        } else if (command === "QUIT") {
          socket.end("221 Bye\r\n");
          return;
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The SMTP server has no TCP port");
  }
  return { server, received, port: address.port };
};

const MESSAGE: EmailMessage = {
  to: "ada@evie.test",
  subject: "Confirm your email",
  text: "Open https://evie.test/confirm?token=secret-token",
  html: '<a href="https://evie.test/confirm?token=secret-token">Confirm</a>',
};

const configWith = (env: Record<string, string>) =>
  ConfigProvider.layer(ConfigProvider.fromUnknown(env));

const send = (env: Record<string, string>, message: EmailMessage) =>
  Effect.runPromise(
    Mailer.use((mailer) => mailer.send(message)).pipe(
      Effect.provide(smtpMailerLive.pipe(Layer.provide(configWith(env)))),
    ),
  );

let smtp: { server: Server; received: Array<Received>; port: number };

beforeAll(async () => {
  smtp = await startSmtpServer();
});

beforeEach(() => {
  smtp.received.length = 0;
});

afterAll(() => {
  smtp.server.close();
});

const settings = () => ({
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: String(smtp.port),
  MAIL_FROM: "evie <noreply@evie.test>",
});

describe("smtpMailerLive", () => {
  test("sends the message from MAIL_FROM to its recipient", async () => {
    await send(settings(), MESSAGE);

    const [mail] = smtp.received;
    expect(smtp.received).toHaveLength(1);
    expect(mail?.from).toBe("noreply@evie.test");
    expect(mail?.to).toBe("ada@evie.test");
    expect(mail?.data).toContain("From: evie <noreply@evie.test>");
    expect(mail?.data).toContain("To: ada@evie.test");
    expect(mail?.data).toContain("Subject: Confirm your email");
  });

  test("fails with MailUnavailable when the server can't be reached, and keeps the link out of the log", async () => {
    const messages: Array<unknown> = [];
    const captureLogs = Logger.layer([Logger.make(({ message }) => messages.push(message))]);

    // Nothing listens on port 1, so the connection fails.
    const error = await Effect.runPromise(
      Effect.flip(Mailer.use((mailer) => mailer.send(MESSAGE))).pipe(
        Effect.provide(
          smtpMailerLive.pipe(Layer.provide(configWith({ ...settings(), SMTP_PORT: "1" }))),
        ),
        Effect.provide(captureLogs),
      ),
    );

    expect(error._tag).toBe("MailUnavailable");
    expect(messages).not.toHaveLength(0);
    expect(JSON.stringify(messages)).not.toContain("secret-token");
  });

  test("fails with a ConfigError without SMTP_HOST", async () => {
    const { SMTP_HOST: _, ...withoutHost } = settings();

    const error = await Effect.runPromise(
      Effect.flip(
        Effect.scoped(Layer.build(smtpMailerLive.pipe(Layer.provide(configWith(withoutHost))))),
      ),
    );

    expect(error._tag).toBe("ConfigError");
  });

  test("fails with a ConfigError when SMTP_PORT isn't a number", async () => {
    const error = await Effect.runPromise(
      Effect.flip(
        Effect.scoped(
          Layer.build(
            smtpMailerLive.pipe(Layer.provide(configWith({ ...settings(), SMTP_PORT: "smtp" }))),
          ),
        ),
      ),
    );

    expect(error._tag).toBe("ConfigError");
  });
});

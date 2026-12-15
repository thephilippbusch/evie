import { Context, Data, type Effect } from "effect";

/** One email to one person, with a plain-text and an HTML body. */
export type EmailMessage = {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
};

/**
 * The mail server can't take the message. It carries no cause: the message can hold a sign-in link,
 * and mail server errors may quote it. The adapter logs what went wrong.
 */
export class MailUnavailable extends Data.TaggedError("MailUnavailable") {}

/** Sends emails, such as the link that confirms an address. */
export class Mailer extends Context.Service<
  Mailer,
  { readonly send: (message: EmailMessage) => Effect.Effect<void, MailUnavailable> }
>()("kernel/Mailer") {}

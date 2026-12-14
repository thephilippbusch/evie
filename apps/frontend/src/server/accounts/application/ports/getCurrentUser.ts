import { Context, type Effect } from "effect";

/** The signed-in user, as the pages show them. */
export type AccountUser = {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
};

/** Whether the reader is signed in, and as whom; the app shell and the sign-in pages switch on it. */
export type CurrentUser =
  | { readonly _tag: "SignedIn"; readonly user: AccountUser }
  | { readonly _tag: "SignedOut" };

/** Tells who is signed in from a request's headers, which carry the session cookie. */
export class GetCurrentUserUseCase extends Context.Service<
  GetCurrentUserUseCase,
  { readonly execute: (headers: Headers) => Effect.Effect<CurrentUser> }
>()("accounts/GetCurrentUserUseCase") {}

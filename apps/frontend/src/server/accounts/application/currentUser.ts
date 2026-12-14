import type { SignedInUser } from "~/server/kernel/session";

/** Whether the reader is signed in, and as whom; the app shell and the sign-in pages switch on it. */
export type CurrentUser =
  | { readonly _tag: "SignedIn"; readonly user: SignedInUser }
  | { readonly _tag: "SignedOut" };

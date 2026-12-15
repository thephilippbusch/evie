import { type AuthErrorKey, authErrorKey } from "./authErrorKey";

/** What a BetterAuth client call resolves to; `error` is null on success. */
export type AuthCallResult = {
  readonly error: { readonly code?: string | undefined; readonly status?: number } | null;
};

type AuthCallSteps = {
  /** The BetterAuth client call, such as `() => authClient.signOut()`. */
  readonly call: () => Promise<AuthCallResult>;
  /** Reloads the current user from the server, which reads the new cookie. */
  readonly revalidate: () => Promise<unknown>;
  /** Shows the page the reader lands on after a success. */
  readonly navigate: () => void;
};

/**
 * Runs a sign-in, sign-up or sign-out call. On success it reloads the current user, then navigates;
 * on failure it resolves to the error's text key.
 */
export const runAuthCall = async (steps: AuthCallSteps): Promise<AuthErrorKey | undefined> => {
  try {
    const { error } = await steps.call();
    if (error) {
      return authErrorKey(error);
    }
  } catch (error) {
    // The request didn't reach the server, such as when the network is down. The error is the
    // fetch failure; the call's input, with the password, isn't in it.
    console.error("The auth request failed", error);
    return "generic";
  }
  await steps.revalidate();
  steps.navigate();
  return undefined;
};

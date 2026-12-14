import { createAsync, revalidate, useNavigate } from "@solidjs/router";
import { createAuthClient } from "better-auth/solid";
import { getCurrentUser } from "~/server/accounts/adapters/functions/getCurrentUser";
import { type AuthErrorKey, authErrorKey } from "./authErrorKey";

// Same origin: the client calls /api/auth/* on the server that rendered the page.
const authClient = createAuthClient();

type SignInInput = { readonly email: string; readonly password: string };
type SignUpInput = SignInInput & { readonly name: string };

/** What a BetterAuth client call resolves to; `error` is null on success. */
type AuthCall = Promise<{
  readonly error: { readonly code?: string | undefined; readonly status?: number } | null;
}>;

/**
 * Who is signed in, and the actions that change it. Call it inside the router: it navigates after
 * each action, and reloads the current user from the server, which reads the HTTP-only cookie.
 */
export const createSession = () => {
  const navigate = useNavigate();
  const currentUser = createAsync(() => getCurrentUser());

  /** Runs a client call, then shows the result; resolves to the error's text key, if any. */
  const run = async (call: () => AuthCall, to: string): Promise<AuthErrorKey | undefined> => {
    try {
      const { error } = await call();
      if (error) {
        return authErrorKey(error);
      }
    } catch {
      // The request didn't reach the server, such as when the network is down.
      return "generic";
    }
    await revalidate(getCurrentUser.key);
    navigate(to, { replace: true });
    return undefined;
  };

  return {
    currentUser,
    signIn: (input: SignInInput) => run(() => authClient.signIn.email(input), "/"),
    signUp: (input: SignUpInput) => run(() => authClient.signUp.email(input), "/"),
    signOut: () => run(() => authClient.signOut(), "/"),
  };
};

export type { SignInInput, SignUpInput };

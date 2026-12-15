import { createAsync, revalidate, useNavigate } from "@solidjs/router";
import { createAuthClient } from "better-auth/solid";
import { getCurrentUser } from "~/server/accounts/adapters/functions/getCurrentUser";
import { type AuthCallResult, runAuthCall } from "~/utils/auth/runAuthCall";

// Same origin: the client calls /api/auth/* on the server that rendered the page.
const authClient = createAuthClient();

type SignInInput = { readonly email: string; readonly password: string };
type SignUpInput = SignInInput & { readonly name: string };

/**
 * Who is signed in, and the actions that change it. Call it inside the router: it navigates after
 * each action, and reloads the current user from the server, which reads the HTTP-only cookie.
 * Each action resolves to the error's text key when it fails.
 */
export const createSession = () => {
  const navigate = useNavigate();
  const currentUser = createAsync(() => getCurrentUser());

  const run = (call: () => Promise<AuthCallResult>, to: string) =>
    runAuthCall({
      call,
      revalidate: () => revalidate(getCurrentUser.key),
      navigate: () => navigate(to, { replace: true }),
    });

  return {
    currentUser,
    /** Lands on `to` after the sign-in; check it with `safeRedirect` when it comes from the URL. */
    signIn: (input: SignInInput, to = "/") => run(() => authClient.signIn.email(input), to),
    signUp: (input: SignUpInput) => run(() => authClient.signUp.email(input), "/"),
    signOut: () => run(() => authClient.signOut(), "/"),
  };
};

export type { SignInInput, SignUpInput };

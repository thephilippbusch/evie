import { createAsync, revalidate, useNavigate } from "@solidjs/router";
import { createAuthClient } from "better-auth/solid";
import { getCurrentUser } from "~/server/accounts/adapters/functions/getCurrentUser";
import { type AuthCallResult, runAuthCall } from "~/utils/auth/runAuthCall";

// Same origin: the client calls /api/auth/* on the server that rendered the page.
const authClient = createAuthClient();

// BetterAuth sends the reader here after they open the link in the verification email.
const EMAIL_VERIFIED_PATH = "/email-verified";

type SignInInput = { readonly email: string; readonly password: string };
type SignUpInput = SignInInput & { readonly name: string };

/**
 * Who is signed in, and the actions that change it. Call it inside the router: sign-in and
 * sign-out navigate after they succeed, and reload the current user from the server, which reads
 * the HTTP-only cookie. Sign-up and a new verification link keep the reader on the page, since
 * there's no session until the address is confirmed. Each action resolves to the error's text key
 * when it fails.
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

  const runInPlace = (call: () => Promise<AuthCallResult>) =>
    runAuthCall({ call, revalidate: async () => undefined, navigate: () => undefined });

  return {
    currentUser,
    signIn: (input: SignInInput) => run(() => authClient.signIn.email(input), "/"),
    signUp: (input: SignUpInput) =>
      runInPlace(() => authClient.signUp.email({ ...input, callbackURL: EMAIL_VERIFIED_PATH })),
    resendVerification: (email: string) =>
      runInPlace(() =>
        authClient.sendVerificationEmail({ email, callbackURL: EMAIL_VERIFIED_PATH }),
      ),
    signOut: () => run(() => authClient.signOut(), "/"),
  };
};

export type { SignInInput, SignUpInput };

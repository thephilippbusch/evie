import { Navigate, useSearchParams } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { SignInForm } from "~/components/auth/SignInForm";
import { createSession } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import { safeRedirect } from "~/utils/auth/safeRedirect";

const SignIn = () => {
  const session = createSession();
  const [params] = useSearchParams();
  // A protected page sends the reader here with its own path; anything else lands on `/`.
  const redirectTo = () => safeRedirect(params.redirectTo) ?? "/";
  const [error, setError] = createSignal<AuthErrorKey>();
  return (
    <Show
      when={session.currentUser()?._tag !== "SignedIn"}
      fallback={<Navigate href={redirectTo()} />}
    >
      <SignInForm
        error={error()}
        onSubmit={async (input) => {
          setError(await session.signIn(input, redirectTo()));
        }}
      />
    </Show>
  );
};

export default SignIn;

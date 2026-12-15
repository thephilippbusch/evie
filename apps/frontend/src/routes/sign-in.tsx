import { Navigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { SignInForm } from "~/components/auth/SignInForm";
import { createSession } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";

const SignIn = () => {
  const session = createSession();
  const [error, setError] = createSignal<AuthErrorKey>();
  return (
    <Show when={session.currentUser()?._tag !== "SignedIn"} fallback={<Navigate href="/" />}>
      <SignInForm
        error={error()}
        onSubmit={async (input) => {
          setError(await session.signIn(input));
        }}
        onResendVerification={session.resendVerification}
      />
    </Show>
  );
};

export default SignIn;

import { Navigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { SignInForm } from "~/components/auth/SignInForm";
import type { AuthErrorKey } from "~/stores/authErrorKey";
import { createSession } from "~/stores/session";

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
      />
    </Show>
  );
};

export default SignIn;

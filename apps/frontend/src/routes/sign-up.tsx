import { Navigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { SignUpForm } from "~/components/auth/SignUpForm";
import { createSession } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";

const SignUp = () => {
  const session = createSession();
  const [error, setError] = createSignal<AuthErrorKey>();
  return (
    <Show when={session.currentUser()?._tag !== "SignedIn"} fallback={<Navigate href="/" />}>
      <SignUpForm
        error={error()}
        onSubmit={async (input) => {
          setError(await session.signUp(input));
        }}
      />
    </Show>
  );
};

export default SignUp;

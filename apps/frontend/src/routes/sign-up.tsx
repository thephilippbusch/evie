import { Navigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { CheckEmail } from "~/components/auth/CheckEmail";
import { SignUpForm } from "~/components/auth/SignUpForm";
import { createSession } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";

const SignUp = () => {
  const session = createSession();
  const [error, setError] = createSignal<AuthErrorKey>();
  // The address the verification link went to; the form shows until then.
  const [sentTo, setSentTo] = createSignal<string>();
  return (
    <Show when={session.currentUser()?._tag !== "SignedIn"} fallback={<Navigate href="/" />}>
      <Show
        when={sentTo()}
        fallback={
          <SignUpForm
            error={error()}
            onSubmit={async (input) => {
              const failure = await session.signUp(input);
              setError(failure);
              if (failure === undefined) {
                setSentTo(input.email);
              }
            }}
          />
        }
      >
        {(email) => <CheckEmail email={email()} onResend={session.resendVerification} />}
      </Show>
    </Show>
  );
};

export default SignUp;

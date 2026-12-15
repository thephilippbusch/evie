import { useSearchParams } from "@solidjs/router";
import { Show } from "solid-js";
import { EmailVerified } from "~/components/auth/EmailVerified";
import { createSession } from "~/stores/session";
import { verificationProblem } from "~/utils/auth/verificationProblem";

// BetterAuth redirects here from the link in the verification email, with `?error=` when the link
// didn't work. A working link has signed the reader in already.
const EmailVerifiedPage = () => {
  const session = createSession();
  const [params] = useSearchParams();
  return (
    <Show when={session.currentUser()}>
      {(user) => (
        <EmailVerified
          problem={verificationProblem(params.error)}
          isSignedIn={user()._tag === "SignedIn"}
          onResend={session.resendVerification}
        />
      )}
    </Show>
  );
};

export default EmailVerifiedPage;

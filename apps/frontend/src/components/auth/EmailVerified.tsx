import { Button } from "@evie/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@evie/ui/card";
import { A } from "@solidjs/router";
import { Match, Switch } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import type { VerificationProblem } from "~/utils/auth/verificationProblem";
import { ResendVerification } from "./ResendVerification";

type EmailVerifiedProps = {
  /** Why the link didn't confirm the address; undefined when it did. */
  readonly problem: VerificationProblem | undefined;
  /** False after a link that was already used: it confirms nothing new and signs nobody in. */
  readonly isSignedIn: boolean;
  readonly onResend: (email: string) => Promise<AuthErrorKey | undefined>;
};

/** Where the link in the verification email leads: the confirmation, or a form for a new link. */
export const EmailVerified = (props: EmailVerifiedProps) => {
  const { t } = useI18n();
  return (
    <Card>
      <Switch>
        <Match when={props.problem === undefined}>
          <CardHeader>
            <CardTitle as="h1">{t("auth.emailVerified.title")}</CardTitle>
          </CardHeader>
          <CardContent class="flex flex-col items-start gap-4">
            <Switch>
              <Match when={props.isSignedIn}>
                <p class="text-sm">{t("auth.emailVerified.signedIn")}</p>
                <Button as={A} href="/" variant="brand">
                  {t("auth.emailVerified.toHome")}
                </Button>
              </Match>
              <Match when={!props.isSignedIn}>
                <p class="text-sm">{t("auth.emailVerified.signInToContinue")}</p>
                <Button as={A} href="/sign-in" variant="brand">
                  {t("auth.emailVerified.toSignIn")}
                </Button>
              </Match>
            </Switch>
          </CardContent>
        </Match>
        <Match when={props.problem}>
          {(problem) => (
            <>
              <CardHeader>
                <CardTitle as="h1">
                  {problem() === "expired"
                    ? t("auth.emailVerified.expiredTitle")
                    : t("auth.emailVerified.invalidTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent class="flex flex-col gap-4">
                <p class="text-sm">
                  {problem() === "expired"
                    ? t("auth.emailVerified.expired")
                    : t("auth.emailVerified.invalid")}
                </p>
                <ResendVerification onResend={props.onResend} />
              </CardContent>
            </>
          )}
        </Match>
      </Switch>
    </Card>
  );
};

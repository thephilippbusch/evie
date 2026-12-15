import { Button } from "@evie/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@evie/ui/card";
import { A } from "@solidjs/router";
import { onMount } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import { ResendVerification } from "./ResendVerification";

type CheckEmailProps = {
  /** The address the verification link went to. */
  readonly email: string;
  readonly onResend: (email: string) => Promise<AuthErrorKey | undefined>;
};

/** Shown after sign-up in place of the form: where the link went, and a way to get a new one. */
export const CheckEmail = (props: CheckEmailProps) => {
  const { t } = useI18n();
  let heading: HTMLHeadingElement | undefined;
  // The panel replaces the form, so focus moves to its heading and screen readers announce it.
  onMount(() => heading?.focus());

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1" ref={heading} tabindex="-1" class="outline-none">
          {t("auth.checkEmail.title")}
        </CardTitle>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <p class="text-sm">{t("auth.checkEmail.body", props.email)}</p>
        <ResendVerification email={props.email} onResend={props.onResend} />
      </CardContent>
      <CardFooter>
        <p class="text-muted-foreground text-sm">
          {t("auth.checkEmail.haveAccount")}{" "}
          <Button as={A} href="/sign-in" variant="link" class="px-1">
            {t("auth.checkEmail.toSignIn")}
          </Button>
        </p>
      </CardFooter>
    </Card>
  );
};

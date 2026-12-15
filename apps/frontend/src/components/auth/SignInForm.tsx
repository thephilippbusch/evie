import { Button } from "@evie/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@evie/ui/card";
import { TextField, TextFieldInput, TextFieldLabel } from "@evie/ui/textField";
import { A } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import { createPendingSubmit } from "~/primitives/createPendingSubmit";
import type { SignInInput } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import { readFormDataField } from "~/utils/readFormDataField";
import { AuthError } from "./AuthError";
import { ResendVerification } from "./ResendVerification";

type SignInFormProps = {
  /** Why the last attempt failed. */
  readonly error: AuthErrorKey | undefined;
  readonly onSubmit: (input: SignInInput) => Promise<void>;
  /** Sends a new verification link; offered when the address isn't confirmed yet. */
  readonly onResendVerification: (email: string) => Promise<AuthErrorKey | undefined>;
};

/**
 * Email and password; disabled while the sign-in runs. When the address isn't confirmed yet, it
 * offers a new verification link for the address of the last attempt.
 */
export const SignInForm = (props: SignInFormProps) => {
  const { t } = useI18n();
  const [lastEmail, setLastEmail] = createSignal("");
  const { pending, submit } = createPendingSubmit(
    (form): SignInInput => ({
      email: readFormDataField(form, "email"),
      password: readFormDataField(form, "password"),
    }),
    (input) => {
      setLastEmail(input.email);
      return props.onSubmit(input);
    },
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{t("auth.signIn.title")}</CardTitle>
      </CardHeader>
      <form onSubmit={submit}>
        <CardContent class="flex flex-col gap-4">
          <TextField name="email" required disabled={pending()}>
            <TextFieldLabel>{t("auth.email")}</TextFieldLabel>
            <TextFieldInput type="email" autocomplete="email" />
          </TextField>
          <TextField name="password" required disabled={pending()}>
            <TextFieldLabel>{t("auth.password")}</TextFieldLabel>
            <TextFieldInput type="password" autocomplete="current-password" />
          </TextField>
          <AuthError error={props.error} />
        </CardContent>
        <CardFooter class="flex-col items-stretch gap-3">
          <Button type="submit" variant="brand" disabled={pending()}>
            {pending() ? t("auth.signIn.pending") : t("auth.signIn.submit")}
          </Button>
          <p class="text-muted-foreground text-sm">
            {t("auth.signIn.noAccount")}{" "}
            <Button as={A} href="/sign-up" variant="link" class="px-1">
              {t("auth.signIn.toSignUp")}
            </Button>
          </p>
        </CardFooter>
      </form>
      {/* Outside the sign-in form, because forms can't nest. */}
      <Show when={props.error === "emailNotVerified"}>
        <ResendVerification
          email={lastEmail()}
          onResend={props.onResendVerification}
          class="border-t p-4 sm:p-6"
        />
      </Show>
    </Card>
  );
};

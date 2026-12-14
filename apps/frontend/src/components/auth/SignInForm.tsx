import { Button } from "@evie/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@evie/ui/card";
import { TextField, TextFieldInput, TextFieldLabel } from "@evie/ui/textField";
import { A } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import type { AuthErrorKey } from "~/stores/authErrorKey";
import type { SignInInput } from "~/stores/session";
import { readField } from "./readField";

type SignInFormProps = {
  /** Why the last attempt failed. */
  readonly error: AuthErrorKey | undefined;
  readonly onSubmit: (input: SignInInput) => Promise<void>;
};

/** Email and password; disabled while the sign-in runs. */
export const SignInForm = (props: SignInFormProps) => {
  const { t } = useI18n();
  const [pending, setPending] = createSignal(false);

  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    try {
      await props.onSubmit({
        email: readField(form, "email"),
        password: readField(form, "password"),
      });
    } finally {
      setPending(false);
    }
  };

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
          <Show when={props.error}>
            {(error) => (
              <p role="alert" class="font-medium text-destructive text-sm">
                {t(`auth.errors.${error()}`)}
              </p>
            )}
          </Show>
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
    </Card>
  );
};

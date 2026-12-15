import { Button } from "@evie/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@evie/ui/card";
import {
  TextField,
  TextFieldDescription,
  TextFieldInput,
  TextFieldLabel,
} from "@evie/ui/textField";
import { A } from "@solidjs/router";
import { useI18n } from "~/i18n/I18nProvider";
import { createPendingSubmit } from "~/primitives/createPendingSubmit";
import type { SignUpInput } from "~/stores/session";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import { readFormDataField } from "~/utils/readFormDataField";
import { AuthError } from "./AuthError";

type SignUpFormProps = {
  /** Why the last attempt failed. */
  readonly error: AuthErrorKey | undefined;
  readonly onSubmit: (input: SignUpInput) => Promise<void>;
};

/** Name, email and password for a new account; disabled while the sign-up runs. */
export const SignUpForm = (props: SignUpFormProps) => {
  const { t } = useI18n();
  const { pending, submit } = createPendingSubmit(
    (form): SignUpInput => ({
      name: readFormDataField(form, "name").trim(),
      email: readFormDataField(form, "email"),
      password: readFormDataField(form, "password"),
    }),
    (input) => props.onSubmit(input),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{t("auth.signUp.title")}</CardTitle>
      </CardHeader>
      <form onSubmit={submit}>
        <CardContent class="flex flex-col gap-4">
          <TextField name="name" required disabled={pending()}>
            <TextFieldLabel>{t("auth.signUp.name")}</TextFieldLabel>
            <TextFieldInput autocomplete="name" />
          </TextField>
          <TextField name="email" required disabled={pending()}>
            <TextFieldLabel>{t("auth.email")}</TextFieldLabel>
            <TextFieldInput type="email" autocomplete="email" />
          </TextField>
          <TextField name="password" required disabled={pending()}>
            <TextFieldLabel>{t("auth.password")}</TextFieldLabel>
            <TextFieldInput type="password" autocomplete="new-password" />
            <TextFieldDescription>{t("auth.signUp.passwordHint")}</TextFieldDescription>
          </TextField>
          <AuthError error={props.error} />
        </CardContent>
        <CardFooter class="flex-col items-stretch gap-3">
          <Button type="submit" variant="brand" disabled={pending()}>
            {pending() ? t("auth.signUp.pending") : t("auth.signUp.submit")}
          </Button>
          <p class="text-muted-foreground text-sm">
            {t("auth.signUp.haveAccount")}{" "}
            <Button as={A} href="/sign-in" variant="link" class="px-1">
              {t("auth.signUp.toSignIn")}
            </Button>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
};

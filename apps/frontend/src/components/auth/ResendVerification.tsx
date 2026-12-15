import { Button } from "@evie/ui/button";
import { cn } from "@evie/ui/cn";
import { TextField, TextFieldInput, TextFieldLabel } from "@evie/ui/textField";
import { createSignal, Show } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import { createPendingSubmit } from "~/primitives/createPendingSubmit";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";
import { readFormDataField } from "~/utils/readFormDataField";
import { AuthError } from "./AuthError";

type ResendVerificationProps = {
  /** The address to send the link to; without it, the form asks for one. */
  readonly email?: string | undefined;
  /** Resolves to the error's text key when the request fails. */
  readonly onResend: (email: string) => Promise<AuthErrorKey | undefined>;
  readonly class?: string;
};

/** A button that sends a new verification link, with an email field when the address is unknown. */
export const ResendVerification = (props: ResendVerificationProps) => {
  const { t } = useI18n();
  const [isSent, setIsSent] = createSignal(false);
  const [error, setError] = createSignal<AuthErrorKey>();
  const { pending, submit } = createPendingSubmit(
    (form) => props.email ?? readFormDataField(form, "email"),
    async (email) => {
      setIsSent(false);
      const failure = await props.onResend(email);
      setError(failure);
      setIsSent(failure === undefined);
    },
  );

  return (
    <form onSubmit={submit} class={cn("flex flex-col gap-3", props.class)}>
      <Show when={props.email === undefined}>
        <TextField name="email" required disabled={pending()}>
          <TextFieldLabel>{t("auth.email")}</TextFieldLabel>
          <TextFieldInput type="email" autocomplete="email" />
        </TextField>
      </Show>
      <Button type="submit" variant="outline" disabled={pending()}>
        {pending() ? t("auth.resend.pending") : t("auth.resend.submit")}
      </Button>
      <p role="status" class="text-muted-foreground text-sm empty:hidden">
        {isSent() ? t("auth.resend.sent") : ""}
      </p>
      <AuthError error={error()} />
    </form>
  );
};

import { cn } from "@evie/ui/cn";
import { Show } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";

type AuthErrorProps = {
  /** Nothing shows while it's undefined. */
  readonly error: AuthErrorKey | undefined;
  readonly class?: string;
};

/** Why a sign-in, sign-up or sign-out failed, announced to screen readers as an alert. */
export const AuthError = (props: AuthErrorProps) => {
  const { t } = useI18n();
  return (
    <Show when={props.error}>
      {(error) => (
        <p role="alert" class={cn("font-medium text-destructive text-sm", props.class)}>
          {t(`auth.errors.${error()}`)}
        </p>
      )}
    </Show>
  );
};

import { Button } from "@evie/ui/button";
import { A } from "@solidjs/router";
import { Match, Switch } from "solid-js";
import { AuthError } from "~/components/auth/AuthError";
import { useI18n } from "~/i18n/I18nProvider";
import type { CurrentUser } from "~/server/accounts/application/ports/getCurrentUser";
import type { AuthErrorKey } from "~/utils/auth/authErrorKey";

type AccountNavProps = {
  /** Undefined while it loads; the nav stays empty until then. */
  readonly currentUser: CurrentUser | undefined;
  readonly onSignOut: () => void;
  /** Why the last sign-out failed; the reader is still signed in then. */
  readonly signOutError: AuthErrorKey | undefined;
};

/** A sign-in link for readers who are signed out; the user's name and sign-out otherwise. */
export const AccountNav = (props: AccountNavProps) => {
  const { t } = useI18n();
  return (
    <nav
      aria-label={t("shell.account.label")}
      class="flex min-w-0 flex-wrap items-center justify-end gap-2"
    >
      <Switch>
        <Match when={props.currentUser?._tag === "SignedOut"}>
          <Button as={A} href="/sign-in" variant="ghost" size="sm">
            {t("shell.account.signIn")}
          </Button>
        </Match>
        <Match when={props.currentUser?._tag === "SignedIn" && props.currentUser.user}>
          {(user) => (
            <>
              <span aria-hidden="true" class="max-w-32 truncate text-sm">
                {user().name}
              </span>
              <span class="sr-only">{t("shell.account.signedInAs", user().name)}</span>
              <Button variant="outline" size="sm" onClick={() => props.onSignOut()}>
                {t("auth.signOut")}
              </Button>
              <AuthError error={props.signOutError} class="w-full text-right" />
            </>
          )}
        </Match>
      </Switch>
    </nav>
  );
};

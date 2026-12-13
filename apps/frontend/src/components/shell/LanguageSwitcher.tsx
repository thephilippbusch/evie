import { Button } from "@evie/ui/button";
import { For } from "solid-js";
import { useI18n } from "~/i18n/I18nProvider";
import { locales } from "~/i18n/locale";

/** One button per language; the pressed one is the language the UI shows. */
export const LanguageSwitcher = () => {
  const { locale, setLocale, t } = useI18n();
  return (
    <fieldset class="flex gap-1">
      <legend class="sr-only">{t("shell.language")}</legend>
      <For each={locales}>
        {(option) => (
          <Button
            variant={option === locale() ? "default" : "ghost"}
            size="sm"
            // Each name is in its own language, so screen readers pronounce it right.
            lang={option}
            aria-pressed={option === locale()}
            onClick={() => setLocale(option)}
          >
            {t(`shell.languages.${option}`)}
          </Button>
        )}
      </For>
    </fieldset>
  );
};

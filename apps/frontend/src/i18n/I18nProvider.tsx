import { type Flatten, flatten, type Translator, translator } from "@solid-primitives/i18n";
import { type Accessor, createContext, createSignal, type ParentProps, useContext } from "solid-js";
import { de } from "./dictionaries/de";
import { type Dictionary, en } from "./dictionaries/en";
import { createLocaleCookie, type Locale } from "./locale";

const dictionaries: Record<Locale, Flatten<Dictionary>> = {
  de: flatten(de),
  en: flatten(en),
};

type I18n = {
  /** The language the UI shows. */
  readonly locale: Accessor<Locale>;
  /** Switches the UI to a language and keeps the choice in the locale cookie. */
  readonly setLocale: (locale: Locale) => void;
  /** Looks up a text by its key, such as `t("ping.title")` or `t("ping.version", "1.0.0")`. */
  readonly t: Translator<Flatten<Dictionary>>;
};

const I18nContext = createContext<I18n>();

type I18nProviderProps = ParentProps<{
  /** The language of the first render; the server and the browser must pass the same one. */
  readonly initialLocale: Locale;
}>;

/** Gives every component below it the texts in the reader's language. */
export const I18nProvider = (props: I18nProviderProps) => {
  // Only the first value counts; afterwards `setLocale` owns the locale.
  const [locale, setLocaleSignal] = createSignal(props.initialLocale);
  const t = translator(() => dictionaries[locale()]);
  const setLocale = (next: Locale) => {
    setLocaleSignal(next);
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in older Safari and Firefox versions, and createLocaleCookie builds the value.
    document.cookie = createLocaleCookie(next);
    document.documentElement.lang = next;
  };
  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>{props.children}</I18nContext.Provider>
  );
};

/** The texts and the locale of the nearest `I18nProvider`. */
export const useI18n = (): I18n => {
  const i18n = useContext(I18nContext);
  if (!i18n) {
    throw new Error("useI18n needs an I18nProvider above it");
  }
  return i18n;
};

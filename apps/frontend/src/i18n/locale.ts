/** The languages evie's UI speaks. */
export const locales = ["de", "en"] as const;

export type Locale = (typeof locales)[number];

/** The language for a reader whose choice and browser languages evie doesn't speak. */
export const FALLBACK_LOCALE: Locale = "en";

/** The cookie that keeps the language a reader picked in the switcher. */
export const LOCALE_COOKIE = "locale";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export const isLocale = (value: unknown): value is Locale =>
  locales.some((locale) => locale === value);

type LanguageRange = {
  readonly language: string;
  readonly quality: number;
};

const parseLanguageRange = (part: string): LanguageRange => {
  const [tag = "", ...params] = part.split(";").map((piece) => piece.trim());
  const qualityParam = params.find((param) => param.startsWith("q="));
  const quality = qualityParam === undefined ? 1 : Number(qualityParam.slice(2));
  // Only the primary subtag counts: `de-AT` and `de-CH` read German.
  const language = tag.split("-")[0]?.toLowerCase() ?? "";
  return { language, quality: Number.isNaN(quality) ? 0 : quality };
};

/**
 * Picks the locale from an `Accept-Language` header, such as `de-AT,de;q=0.9,en;q=0.8`.
 * Returns the fallback when the header names no language evie speaks.
 */
export const negotiateLocale = (acceptLanguage: string | null | undefined): Locale => {
  const ranges = (acceptLanguage ?? "")
    .split(",")
    .map(parseLanguageRange)
    .filter((range) => range.quality > 0)
    // `toSorted` is stable, so ranges with the same quality keep the header's order.
    .toSorted((a, b) => b.quality - a.quality);
  return ranges.map((range) => range.language).find(isLocale) ?? FALLBACK_LOCALE;
};

const readCookie = (cookieHeader: string, name: string): string | undefined =>
  cookieHeader
    .split(";")
    .map((pair) => pair.trim().split("="))
    .find(([key]) => key === name)?.[1];

type LocaleSources = {
  /** The request's `Cookie` header. */
  readonly cookie: string | null | undefined;
  /** The request's `Accept-Language` header. */
  readonly acceptLanguage: string | null | undefined;
};

/** Picks the reader's locale: the cookie first, then `Accept-Language`, then the fallback. */
export const resolveLocale = ({ cookie, acceptLanguage }: LocaleSources): Locale => {
  const chosen = readCookie(cookie ?? "", LOCALE_COOKIE);
  return isLocale(chosen) ? chosen : negotiateLocale(acceptLanguage);
};

/** The `document.cookie` value that keeps a locale for a year on every path. */
export const createLocaleCookie = (locale: Locale): string =>
  `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax`;

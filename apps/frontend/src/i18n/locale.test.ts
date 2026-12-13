import { describe, expect, test } from "bun:test";
import { createLocaleCookie, FALLBACK_LOCALE, negotiateLocale, resolveLocale } from "./locale";

describe("negotiateLocale", () => {
  test("picks the language with the highest quality", () => {
    expect(negotiateLocale("en;q=0.5,de;q=0.9")).toBe("de");
  });

  test("reads a region tag as its language", () => {
    expect(negotiateLocale("de-AT")).toBe("de");
  });

  test("skips languages evie doesn't speak", () => {
    expect(negotiateLocale("fr-FR,fr;q=0.9,de;q=0.8,en;q=0.7")).toBe("de");
  });

  test("keeps the header's order for languages of the same quality", () => {
    expect(negotiateLocale("en-GB,de")).toBe("en");
  });

  test("ignores languages with a quality of zero", () => {
    expect(negotiateLocale("de;q=0,fr")).toBe(FALLBACK_LOCALE);
  });

  test("falls back when no language matches", () => {
    expect(negotiateLocale("fr,es;q=0.5")).toBe(FALLBACK_LOCALE);
  });

  test("falls back when the header is empty or missing", () => {
    expect(negotiateLocale("")).toBe(FALLBACK_LOCALE);
    expect(negotiateLocale(null)).toBe(FALLBACK_LOCALE);
  });
});

describe("resolveLocale", () => {
  test("prefers the locale cookie over the header", () => {
    expect(resolveLocale({ cookie: "theme=dark; locale=en", acceptLanguage: "de" })).toBe("en");
  });

  test("uses the header when there is no locale cookie", () => {
    expect(resolveLocale({ cookie: "theme=dark", acceptLanguage: "de-DE" })).toBe("de");
  });

  test("ignores a locale cookie evie doesn't speak", () => {
    expect(resolveLocale({ cookie: "locale=fr", acceptLanguage: "de" })).toBe("de");
  });

  test("falls back without a cookie or a header", () => {
    expect(resolveLocale({ cookie: undefined, acceptLanguage: undefined })).toBe(FALLBACK_LOCALE);
  });
});

describe("createLocaleCookie", () => {
  test("keeps the locale for a year on every path", () => {
    expect(createLocaleCookie("de")).toBe("locale=de; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});

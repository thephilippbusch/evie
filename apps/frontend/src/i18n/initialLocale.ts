import { getRequestEvent, isServer } from "solid-js/web";
import { FALLBACK_LOCALE, isLocale, type Locale, resolveLocale } from "./locale";

/**
 * The locale of the first render. The server resolves it from the request. The browser reads it
 * back from `<html lang>`, which the server rendered, so hydration shows the same texts.
 */
export const readInitialLocale = (): Locale => {
  if (isServer) {
    const headers = getRequestEvent()?.request.headers;
    return resolveLocale({
      cookie: headers?.get("cookie"),
      acceptLanguage: headers?.get("accept-language"),
    });
  }
  const lang = document.documentElement.lang;
  return isLocale(lang) ? lang : FALLBACK_LOCALE;
};

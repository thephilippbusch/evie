---
name: i18n-text
description: Adds or changes a user-facing text in evie's frontend in German and English, through the dictionaries in apps/frontend/src/i18n/ and useI18n. Use when a component, page or layout shows a new text, label, message or accessible name, or when asked to translate, word or rename a text in the UI.
---

# i18n text

Every text the web app shows goes through the i18n layer in `apps/frontend/src/i18n/`, in German and English. The layer uses `@solid-primitives/i18n`.

| File                 | Holds                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `dictionaries/en.ts` | the English texts, grouped by feature, and the `Dictionary` type they define                      |
| `dictionaries/de.ts` | the German texts, typed as `Dictionary`, so a missing or extra key fails `typecheck`              |
| `I18nProvider.tsx`   | `I18nProvider` and `useI18n()`: `t`, `locale` and `setLocale`                                     |
| `locale.ts`          | the locales, the `locale` cookie, `negotiateLocale` (`Accept-Language`) and `resolveLocale`       |
| `initialLocale.ts`   | the locale of the first render: from the request on the server, from `<html lang>` in the browser |

## Steps

1. Add the key to `dictionaries/en.ts` under its feature, such as `ping.unreachable`. A new feature gets its own group.
2. Add the same key to `dictionaries/de.ts`. Write German that reads naturally; address the reader with "du", as the existing texts do.
3. For a text with a value in it, write a function in both files, such as `` version: (version: string) => `Backend version ${version}` ``. Word order differs between the languages, so never build a sentence from pieces.
4. In the component, read the text with `useI18n()`:

   ```tsx
   const { t } = useI18n();
   return <CardTitle as="h1">{t("ping.title")}</CardTitle>;
   ```

   A template takes its values after the key: `t("ping.version", view.version)`.
5. Run `moon run frontend:typecheck frontend:test`. `typecheck` catches a key missing in one language; `dictionaries.test.ts` checks that both have the same keys and no empty text.
6. Check the UI in both languages: switch with the language switcher in the header, or send `curl -H 'Accept-Language: de' http://127.0.0.1:3000/`.

## Rules

- No literal text in components, layouts or pages. Accessible names, `alt` texts, placeholders and error messages count too.
- `@evie/ui` components hold no texts; the app passes them in as props or children, read from `t`.
- Remove a key from both dictionaries when the last component stops using it.
- The brand name `evie` stays untranslated and out of the dictionaries.
- API routes under `/api/v1/` return data and a `_tag`, never texts. An API route that has to return a text picks the language with `negotiateLocale(request.headers.get("accept-language"))`.
- The texts of the BFF's server code are out of scope: logs and developer errors stay in English.

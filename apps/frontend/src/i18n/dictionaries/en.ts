/**
 * The English texts, grouped by feature. Their shape is the `Dictionary` every other language
 * fills, so a key missing there fails the type check. A text with a value in it is a function.
 */
export const en = {
  shell: {
    language: "Language",
    // Each language is named in its own language, so readers find theirs.
    languages: {
      de: "Deutsch",
      en: "English",
    },
  },
  ping: {
    title: "Backend",
    version: (version: string) => `Backend version ${version}`,
    unreachable: "The backend can't be reached right now. Try again later.",
  },
};

export type Dictionary = typeof en;

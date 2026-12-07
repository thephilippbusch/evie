import type { Dictionary } from "./en";

/** The German texts. */
export const de: Dictionary = {
  shell: {
    language: "Sprache",
    languages: {
      de: "Deutsch",
      en: "English",
    },
  },
  ping: {
    title: "Backend",
    version: (version) => `Backend-Version ${version}`,
    unreachable: "Das Backend ist gerade nicht erreichbar. Versuche es später noch einmal.",
  },
};

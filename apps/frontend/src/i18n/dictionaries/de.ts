import type { Dictionary } from "./en";

/** The German texts. */
export const de: Dictionary = {
  shell: {
    language: "Sprache",
    languages: {
      de: "Deutsch",
      en: "English",
    },
    account: {
      label: "Konto",
      signIn: "Anmelden",
      signedInAs: (name) => `Angemeldet als ${name}`,
    },
  },
  ping: {
    title: "Backend",
    version: (version) => `Backend-Version ${version}`,
    unreachable: "Das Backend ist gerade nicht erreichbar. Versuche es später noch einmal.",
  },
  auth: {
    email: "E-Mail",
    password: "Passwort",
    signIn: {
      title: "Anmelden",
      submit: "Anmelden",
      pending: "Du wirst angemeldet …",
      noAccount: "Noch kein Konto?",
      toSignUp: "Jetzt registrieren",
    },
    signUp: {
      title: "Konto erstellen",
      name: "Name",
      passwordHint: "Mindestens 8 Zeichen.",
      submit: "Konto erstellen",
      pending: "Dein Konto wird erstellt …",
      haveAccount: "Du hast schon ein Konto?",
      toSignIn: "Anmelden",
    },
    signOut: "Abmelden",
    errors: {
      invalidCredentials: "E-Mail-Adresse oder Passwort stimmt nicht.",
      emailTaken: "Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich stattdessen an.",
      invalidEmail: "Diese E-Mail-Adresse ist ungültig.",
      passwordTooShort: "Das Passwort braucht mindestens 8 Zeichen.",
      passwordTooLong: "Das Passwort darf höchstens 128 Zeichen haben.",
      tooManyAttempts: "Zu viele Versuche. Warte eine Minute und versuche es dann noch einmal.",
      generic: "Da ist etwas schiefgelaufen. Versuche es später noch einmal.",
    },
  },
  email: {
    verification: {
      subject: "Bestätige deine E-Mail-Adresse",
      greeting: (name) => `Hallo ${name},`,
      body: "Bestätige deine E-Mail-Adresse, damit dein Konto fertig eingerichtet ist.",
      button: "E-Mail-Adresse bestätigen",
      linkFallback: "Falls der Button nicht funktioniert, öffne diesen Link:",
      linkExpiry: "Der Link ist eine Stunde lang gültig.",
      ignore: "Falls du kein Konto erstellt hast, ignoriere diese E-Mail.",
    },
  },
};

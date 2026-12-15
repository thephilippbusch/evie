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
    checkEmail: {
      title: "Schau in dein Postfach",
      body: (email) =>
        `Wir haben dir einen Link an ${email} geschickt. Öffne ihn, um deine Adresse zu bestätigen – danach bist du angemeldet.`,
      haveAccount: "Du hast mit dieser Adresse schon ein Konto?",
      toSignIn: "Anmelden",
    },
    emailVerified: {
      title: "E-Mail-Adresse bestätigt",
      signedIn: "Du bist angemeldet.",
      toHome: "Zur Startseite",
      signInToContinue: "Melde dich an, um weiterzumachen.",
      toSignIn: "Anmelden",
      expiredTitle: "Dieser Link ist abgelaufen",
      expired: "Gib deine E-Mail-Adresse ein, dann schicken wir dir einen neuen Link.",
      invalidTitle: "Dieser Link funktioniert nicht",
      invalid:
        "Vielleicht wurde er schon benutzt oder nicht vollständig kopiert. Gib deine E-Mail-Adresse ein, dann schicken wir dir einen neuen Link.",
    },
    resend: {
      submit: "Neuen Link schicken",
      pending: "Wird gesendet …",
      sent: "Falls es zu dieser Adresse ein noch nicht bestätigtes Konto gibt, ist ein neuer Link unterwegs.",
    },
    errors: {
      invalidCredentials: "E-Mail-Adresse oder Passwort stimmt nicht.",
      emailNotVerified:
        "Bestätige zuerst deine E-Mail-Adresse: Öffne den Link, den wir dir geschickt haben.",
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

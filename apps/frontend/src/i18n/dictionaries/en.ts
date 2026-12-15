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
    account: {
      label: "Account",
      signIn: "Sign in",
      signedInAs: (name: string) => `Signed in as ${name}`,
    },
  },
  ping: {
    title: "Backend",
    version: (version: string) => `Backend version ${version}`,
    unreachable: "The backend can't be reached right now. Try again later.",
  },
  auth: {
    email: "Email",
    password: "Password",
    signIn: {
      title: "Sign in",
      submit: "Sign in",
      pending: "Signing in…",
      noAccount: "No account yet?",
      toSignUp: "Create one",
    },
    signUp: {
      title: "Create your account",
      name: "Name",
      passwordHint: "At least 8 characters.",
      submit: "Create account",
      pending: "Creating your account…",
      haveAccount: "Already have an account?",
      toSignIn: "Sign in",
    },
    signOut: "Sign out",
    errors: {
      invalidCredentials: "The email or the password is wrong.",
      emailTaken: "There's already an account with this email. Sign in instead.",
      invalidEmail: "This email address isn't valid.",
      passwordTooShort: "The password needs at least 8 characters.",
      passwordTooLong: "The password can have at most 128 characters.",
      tooManyAttempts: "Too many attempts. Wait a minute and try again.",
      generic: "Something went wrong. Try again later.",
    },
  },
  // The emails the server sends, in the language of the request that triggered them.
  email: {
    verification: {
      subject: "Confirm your email address",
      greeting: (name: string) => `Hi ${name},`,
      body: "Confirm your email address to finish creating your account.",
      button: "Confirm email address",
      linkFallback: "If the button doesn't work, open this link:",
      linkExpiry: "The link works for one hour.",
      ignore: "If you didn't create an account, ignore this email.",
    },
  },
};

export type Dictionary = typeof en;

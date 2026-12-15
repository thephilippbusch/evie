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
    checkEmail: {
      title: "Check your email",
      body: (email: string) =>
        `We sent a link to ${email}. Open it to confirm your address, and you're signed in.`,
      haveAccount: "Already have an account with this address?",
      toSignIn: "Sign in",
    },
    emailVerified: {
      title: "Email address confirmed",
      signedIn: "You're signed in.",
      toHome: "Go to the start page",
      signInToContinue: "Sign in to continue.",
      toSignIn: "Sign in",
      expiredTitle: "This link has expired",
      expired: "Enter your email address, and we'll send you a new link.",
      invalidTitle: "This link doesn't work",
      invalid:
        "It may have been used already or copied incompletely. Enter your email address, and we'll send you a new link.",
    },
    resend: {
      submit: "Send a new link",
      pending: "Sending…",
      // The same text for every address, so it doesn't tell whether the address has an account.
      sent: "If this address has an account that isn't confirmed yet, a new link is on its way.",
    },
    errors: {
      invalidCredentials: "The email or the password is wrong.",
      emailNotVerified: "Confirm your email address first: open the link we sent you.",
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

# accounts

Who the reader is: the BFF's view of a user with an account. For now it tells the pages whether the reader is signed in, and as whom, from the session that BetterAuth keeps in `platform/auth`; the user's profile joins it later. Sign-up, sign-in and sessions themselves stay infrastructure.

## Glossary

| Term             | Meaning                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| **user**         | a person with an account, known by the opaque `UserId` that BetterAuth gives them            |
| **current user** | the user behind the request's session cookie, or nobody when the reader is signed out        |
| **signed in**    | the request carries a valid session cookie                                                   |
| **signed out**   | the request has no session cookie, or one that expired or was signed out                     |
| **session**      | the record that keeps a user signed in across requests: a row in `auth.session` and a cookie |

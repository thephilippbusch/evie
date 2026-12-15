import { drizzle } from "drizzle-orm/postgres-js";
import { makeAuth } from "./betterAuth";

// For the BetterAuth CLI only, which reads the `auth` export to generate
// authSchema.ts. The mock database and the empty schema let it run without
// PostgreSQL and before authSchema.ts exists; the secret, the URL and the email
// sender are placeholders, since the schema doesn't depend on them. The app
// never imports this file.
export const auth = makeAuth({
  db: drizzle.mock(),
  schema: {},
  secret: "codegen-only-placeholder-secret-0000",
  baseURL: "http://127.0.0.1:3000",
  sendVerificationEmail: async () => {},
});

import { drizzle } from "drizzle-orm/postgres-js";
import { makeAuth } from "./betterAuth";

// For the BetterAuth CLI only, which reads the `auth` export to generate
// authSchema.ts. The mock database and the empty schema let it run without
// PostgreSQL and before authSchema.ts exists; the app never imports this file.
export const auth = makeAuth(drizzle.mock(), {});

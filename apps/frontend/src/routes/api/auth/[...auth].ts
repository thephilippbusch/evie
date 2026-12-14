import type { APIEvent } from "@solidjs/start/server";
import { handleAuthRequest } from "~/server/runtime";

// BetterAuth's endpoints, such as POST /api/auth/sign-in/email. The browser calls them through the
// auth client in src/stores/session.ts.
export const GET = (event: APIEvent) => handleAuthRequest(event.request);
export const POST = (event: APIEvent) => handleAuthRequest(event.request);

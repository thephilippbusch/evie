# Runtime, server functions and API routes

## The app runtime

One `ManagedRuntime` for the whole server, built from every live layer. It builds each layer once and shares the services across requests.

```ts
// src/server/runtime.ts
import { Layer, ManagedRuntime } from "effect";
import { invitesLive } from "~/server/services/invites/invites";

/** Every live service of the server. */
const appLayer = Layer.mergeAll(invitesLive);

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);
```

- Add each new live layer to `Layer.mergeAll`.
- A layer that needs another service gets it with `Layer.provide`, e.g. `Layer.mergeAll(pingClientLive).pipe(Layer.provide(backendTransportLive))`.
- Effects run only through `appRuntime`, in server function bodies and API route handlers. Outside tests, nothing else calls `Effect.runPromise`.

## The view effect

The feature's logic is one effect in `src/server/services/<feature>/`. It returns plain, serialisable data: a `_tag` union with one variant per outcome a person sees. The server function and the API route both run it, so the web app and the mobile apps share it.

```ts
// src/server/services/invites/inviteView.ts
import { Effect } from "effect";
import { Invites } from "./invites";

/** What the invite page shows. */
export type InviteView =
  | { readonly _tag: "Valid"; readonly eventId: string }
  | { readonly _tag: "Invalid" };

export const inviteView = (params: unknown) =>
  Effect.gen(function* () {
    const invites = yield* Invites;
    const invite = yield* invites.parse(params);
    return { _tag: "Valid", eventId: invite.eventId } satisfies InviteView;
  }).pipe(Effect.catchTag("InvalidInvite", () => Effect.succeed<InviteView>({ _tag: "Invalid" })));
```

- Take arguments as `unknown` and decode them first: anyone can call a server function or an API route with any input.
- Return a `_tag` union, as the `typescript-conventions` skill models variants. The page switches on `_tag`; the API route picks the HTTP status from it.
- Handle every expected failure inside the effect. What's left is unexpected: the server function rejects, the API route answers 500.

## Server functions

A server function is the browser's way into server code. It runs the view effect with `appRuntime`. The example is public: anyone with the link may open an invite, so it checks no session.

```ts
// src/server/functions/invites/getInvite.ts
import { query } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { type InviteView, inviteView } from "~/server/services/invites/inviteView";

export const getInvite = query(async (params: unknown): Promise<InviteView> => {
  "use server";
  return appRuntime.runPromise(inviteView(params).pipe(Effect.tapCause(Effect.logError)));
}, "invite");
```

- `"use server"` is the first statement of the function body. SolidStart runs the body on the server and gives the browser a stub that calls it.
- Use `query` from `@solidjs/router` for reads, with a unique key; routes load them with `createAsync`. Use `action` for writes.
- A server function that reads or changes someone's data gets the BetterAuth session first and fails without one, then checks that the user may act on the event, activity, place or booking. Sign-in comes with #30 and passing the verified user to the backend with #34 (_planned_); until then, server functions and API routes serve only public data.
- A failure that is left rejects the promise and reaches the nearest Solid `ErrorBoundary`. Log it once at that boundary with `Effect.tapCause(Effect.logError)`.
- Keep the server function in its own file in `src/server/functions/<feature>/`. Import services and `appRuntime` only there, and use them only inside the `"use server"` body, so they stay out of the browser bundle. After `moon run frontend:build`, check that the gRPC client stayed out of the browser bundle: `grep -rlE "http2|__vite-browser-external" apps/frontend/.output/public` prints nothing. `@connectrpc/connect-node` imports `node:http2`, and Vite leaves one of the two strings in any browser chunk that pulls it in.

## API routes

An API route serves the view effect as JSON to the mobile apps. `apiResponse` in `src/server/api/apiResponse.ts` answers with the value and the status code you pick from its `_tag`; any failure or defect is logged and answers `500 {"_tag":"InternalError"}`, without the cause.

```ts
// src/server/api/invites/inviteApi.ts
import { apiResponse } from "~/server/api/apiResponse";
import { inviteView } from "~/server/services/invites/inviteView";

export const inviteApi = (params: unknown) =>
  apiResponse(inviteView(params), (view) => (view._tag === "Valid" ? 200 : 404));
```

```ts
// src/routes/api/v1/invites/[eventId].ts, served as GET /api/v1/invites/<eventId>
import type { APIEvent } from "@solidjs/start/server";
import { inviteApi } from "~/server/api/invites/inviteApi";
import { appRuntime } from "~/server/runtime";

// Public data: anyone with the link may open an invite.
export const GET = (event: APIEvent) => appRuntime.runPromise(inviteApi(event.params));
```

- Paths start with `/api/v1/`. A change that breaks the mobile apps goes into `/api/v2/`.
- The body is the view itself, the same data the server function returns. Pick the status from the `_tag`: 200 for success, 404 for something that doesn't exist, 503 while the backend can't be reached.
- The route only runs the effect; the status mapping lives in `src/server/api/<feature>/`, where `bun test` can load it. Test one case per status code with test layers, as `pingApi.test.ts` does.
- API routes check the same session and access as server functions; until #30 they serve only public data.
- Check it in the running app with `curl -i http://127.0.0.1:3000/api/v1/<path>`.

## Using it in a page

```tsx
// src/routes/invite.tsx, opened as /invite?eventId=…
import { createAsync, useSearchParams } from "@solidjs/router";
import { Show } from "solid-js";
import { InviteCard } from "~/components/invites/InviteCard";
import { getInvite } from "~/server/functions/invites/getInvite";

const InvitePage = () => {
  const [params] = useSearchParams();
  const invite = createAsync(() => getInvite({ ...params }));
  return <Show when={invite()}>{(view) => <InviteCard view={view()} />}</Show>;
};

export default InvitePage;
```

The app shell already wraps every page in `Suspense`, so the route needs no loading state of its own. `InviteCard` imports `InviteView` with `import type` and holds no logic beyond switching on `_tag`.

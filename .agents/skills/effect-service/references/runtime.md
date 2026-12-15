# Runtime, server functions and API routes

## The app runtime

`src/server/runtime.ts` is the composition root: one `ManagedRuntime` for the whole server, built from every live layer. It provides each use case with the adapters of its driven ports, and the adapters with the platform. It builds each layer once and shares the services across requests.

```ts
// src/server/runtime.ts
import { Layer, ManagedRuntime } from "effect";
import { inviteLinksFromConfig } from "~/server/invites/adapters/config/inviteLinksFromConfig";
import { shareInviteLive } from "~/server/invites/application/shareInvite";

/** Every use case of the server, with the adapters it needs. */
const appLayer = Layer.mergeAll(shareInviteLive).pipe(Layer.provide(inviteLinksFromConfig));

/** Runs the server's effects. Only server functions and API routes use it. */
export const appRuntime = ManagedRuntime.make(appLayer);
```

- Add each use case's live layer to `Layer.mergeAll`, and its adapters with `Layer.provide`. An adapter that needs the platform gets it the same way: `Layer.provide(eventsBackendGrpc), Layer.provide(backendTransportLive)`.
- Effects run only through `appRuntime`, in server function bodies and API route handlers. Outside tests, nothing else calls `Effect.runPromise`.

## The use case and its result

The logic of one task is a use case behind an inbound port, as the `clean-architecture` skill shows. It returns plain, serialisable data: a result that is a `_tag` union with one variant per outcome a person sees. The server function and the API route both call the same port, so the web app and the mobile apps share it.

```ts
// src/server/invites/application/ports/shareInvite.ts
import { Context, type Effect, Schema } from "effect";

export const ShareInviteQuery = Schema.Struct({ eventId: Schema.String.check(Schema.isUUID()) });
export type ShareInviteQuery = typeof ShareInviteQuery.Type;

/** What the invite page shows. */
export type ShareInviteResult = { readonly _tag: "Shareable"; readonly link: string };

export class ShareInviteUseCase extends Context.Service<
  ShareInviteUseCase,
  { readonly execute: (query: ShareInviteQuery) => Effect.Effect<ShareInviteResult> }
>()("invites/ShareInviteUseCase") {}
```

- The use case handles every failure that is an outcome people see and returns it as a variant of its result. What's left is unexpected: the server function rejects, the API route answers 500.
- Return a `_tag` union, as the `typescript-conventions` skill models variants. The page switches on `_tag`; the API route picks the HTTP status from it.

## Server functions

A server function is the browser's way into server code: a driving adapter. Its effect sits in `<name>Handler.ts` beside it, because bun can't load the server function file: `@solidjs/router` throws outside the browser. The handler decodes the input with the port's `Schema`, calls the port and maps the outcome; input that doesn't decode is the adapter's own outcome. The example is public: anyone with the link may open an invite, so it checks no session.

```ts
// src/server/invites/adapters/functions/getInviteHandler.ts
import { Effect, Schema } from "effect";
import {
  type ShareInviteResult,
  ShareInviteQuery,
  ShareInviteUseCase,
} from "~/server/invites/application/ports/shareInvite";

export type GetInviteResponse = ShareInviteResult | { readonly _tag: "Invalid" };

export const getInviteHandler = (params: unknown) =>
  Schema.decodeUnknownEffect(ShareInviteQuery)(params).pipe(
    Effect.flatMap((query) => ShareInviteUseCase.use((useCase) => useCase.execute(query))),
    Effect.catchTag("SchemaError", () => Effect.succeed<GetInviteResponse>({ _tag: "Invalid" })),
  );
```

```ts
// src/server/invites/adapters/functions/getInvite.ts
import { query } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { type GetInviteResponse, getInviteHandler } from "./getInviteHandler";

export const getInvite = query(async (params: unknown): Promise<GetInviteResponse> => {
  "use server";
  return appRuntime.runPromise(getInviteHandler(params).pipe(Effect.tapCause(Effect.logError)));
}, "invite");
```

- Take arguments as `unknown` and decode them first: anyone can call a server function or an API route with any input.
- `"use server"` is the first statement of the function body. SolidStart runs the body on the server and gives the browser a stub that calls it.
- Use `query` from `@solidjs/router` for reads, with a unique key; routes load them with `createAsync`. Use `action` for writes.
- A server function that reads or changes someone's data gets the user first, through the kernel's `Session` port: `Session.use((session) => session.current(headers))`, with the headers from `getRequestEvent()` in the server function body, passed to the handler so tests can stub `Session`. `None` fails with `Unauthenticated` from `kernel/errors.ts`; the handler passes the user to the use case in its command or query. `accounts/adapters/functions/getCurrentUser.ts` reads the headers, and its use case in `accounts/application/getCurrentUser.ts` reads the session. The backend adapter passes the user on with `callBackendAs(userId, call)` from `platform/callBackend.ts`, which signs a user token; the `grpc-e2e` skill shows it.
- A page that only signed-in users may see loads the user with `requireSignedIn(location.pathname)` from `accounts/adapters/functions/requireSignedIn.ts`, in its `preload` and in `createAsync`. It redirects a signed-out reader to `/sign-in?redirectTo=<path>`, and sign-in returns them there; `utils/auth/safeRedirect.ts` accepts only paths on this site.
- A failure that is left rejects the promise and reaches the nearest Solid `ErrorBoundary`. Log it once at that boundary with `Effect.tapCause(Effect.logError)`.
- Import services and `appRuntime` only in the server function file, and use them only inside the `"use server"` body, so they stay out of the browser bundle. After `moon run frontend:build`, check that the gRPC client stayed out of the browser bundle: `grep -rlE "http2|__vite-browser-external" apps/frontend/.output/public` prints nothing. `@connectrpc/connect-node` imports `node:http2`, and Vite leaves one of the two strings in any browser chunk that pulls it in.

## API routes

An API route serves the same inbound port as JSON to the mobile apps. Its effect is a driving adapter in `adapters/http/`. `apiResponse` from `src/server/platform/apiResponse.ts` answers with the value and the status code you pick from its `_tag`; any failure or defect is logged and answers `500 {"_tag":"InternalError"}`, without the cause.

```ts
// src/server/invites/adapters/http/inviteApi.ts
import { apiResponse } from "~/server/platform/apiResponse";
import { getInviteHandler } from "~/server/invites/adapters/functions/getInviteHandler";

export const inviteApi = (params: unknown) =>
  apiResponse(getInviteHandler(params), (response) => (response._tag === "Shareable" ? 200 : 404));
```

```ts
// src/routes/api/v1/invites/[eventId].ts, served as GET /api/v1/invites/<eventId>
import type { APIEvent } from "@solidjs/start/server";
import { inviteApi } from "~/server/invites/adapters/http/inviteApi";
import { appRuntime } from "~/server/runtime";

// Public data: anyone with the link may open an invite.
export const GET = (event: APIEvent) => appRuntime.runPromise(inviteApi(event.params));
```

- Paths start with `/api/v1/`. A change that breaks the mobile apps goes into `/api/v2/`.
- The body is the result itself, the same data the server function returns. Pick the status from the `_tag`: 200 for success, 400 for input that doesn't decode, 404 for something that doesn't exist, 503 while the backend can't be reached.
- An HTTP adapter may reuse a server function's handler when the input is the same, as above; otherwise it decodes its own input with the port's `Schema`.
- The route only runs the effect; the status mapping lives in `adapters/http/`, where `bun test` can load it. Test one case per status code with a stub inbound port.
- API routes check the same session and access as server functions, with `event.request.headers`. BetterAuth's own endpoints under `/api/auth/*` run through `handleAuthRequest` in `runtime.ts`.
- Check it in the running app with `curl -i http://127.0.0.1:3000/api/v1/<path>`.

## Using it in a page

```tsx
// src/routes/invite.tsx, opened as /invite?eventId=…
import { createAsync, useSearchParams } from "@solidjs/router";
import { Show } from "solid-js";
import { InviteCard } from "~/components/invites/InviteCard";
import { getInvite } from "~/server/invites/adapters/functions/getInvite";

const InvitePage = () => {
  const [params] = useSearchParams();
  const invite = createAsync(() => getInvite({ ...params }));
  return <Show when={invite()}>{(response) => <InviteCard response={response()} />}</Show>;
};

export default InvitePage;
```

The app shell already wraps every page in `Suspense`, so the route needs no loading state of its own. `InviteCard` imports `GetInviteResponse` with `import type` and holds no logic beyond switching on `_tag`.

# Step 5: the view, the server function, the page and the API route

The RPC's result reaches people through one view effect, which two entry points run with `appRuntime`: a server function for the page, and an API route for the mobile apps. Write them in the shapes the `effect-service` skill gives in `references/runtime.md`. Build the page from `@evie/ui` components; use the `ui-component` skill for any that's missing.

| File (under `apps/frontend/src/`)    | Holds                                                           |
| ------------------------------------ | --------------------------------------------------------------- |
| `server/services/ping/pingView.ts`   | the view effect and its `_tag` union, `PingView`                |
| `server/functions/ping/getPing.ts`   | the server function the page loads                              |
| `server/api/ping/pingApi.ts`         | the view as a JSON `Response` with its status code              |
| `routes/api/v1/ping.ts`              | the API route, `GET /api/v1/ping`                               |
| `components/ping/PingStatus.tsx`     | the component that shows the view                               |
| `components/ping/pingStatusTexts.ts` | the component's texts in German and English                     |
| `routes/index.tsx`                   | the page: loads with the server function, renders the component |

## View and server function

The effect that turns the RPC's result into what people see lives in `server/services/<feature>/<feature>View.ts`, so `bun test` can test it: bun can't load the server function file, because `@solidjs/router` throws outside the browser.

```ts
// src/server/services/ping/pingView.ts
import { Effect } from "effect";
import { PingClient } from "./pingClient";

/** What the page shows about the backend. */
export type PingView =
  | { readonly _tag: "Reachable"; readonly version: string }
  | { readonly _tag: "Unreachable" };

export const pingView = Effect.gen(function* () {
  const client = yield* PingClient;
  const { version } = yield* client.ping;
  return { _tag: "Reachable", version } satisfies PingView;
}).pipe(
  Effect.catchTag("BackendUnavailable", (error) =>
    Effect.logWarning("the backend can't be reached", error).pipe(
      Effect.as<PingView>({ _tag: "Unreachable" }),
    ),
  ),
);
```

```ts
// src/server/functions/ping/getPing.ts
import { query } from "@solidjs/router";
import { Effect } from "effect";
import { appRuntime } from "~/server/runtime";
import { type PingView, pingView } from "~/server/services/ping/pingView";

// Public data: ping needs no session.
export const getPing = query(async (): Promise<PingView> => {
  "use server";
  return appRuntime.runPromise(pingView.pipe(Effect.tapCause(Effect.logError)));
}, "ping");
```

- One `_tag` variant per outcome people see. A backend that is down is an outcome, not an error page, and it's logged as a warning.
- Test the view with a test layer for the client service, as `pingView.test.ts` does: one test per variant, and one that `BackendError` still fails.
- `BackendError` stays unhandled unless the page has something to say about it: it rejects and reaches the nearest `ErrorBoundary`.
- An RPC with arguments takes them as `unknown` and decodes them with `Schema` first.

## API route

The API route serves the same view as JSON. `apiResponse` picks the status from the view; whatever the view leaves unhandled answers `500 {"_tag":"InternalError"}`.

```ts
// src/server/api/ping/pingApi.ts
import { apiResponse } from "~/server/api/apiResponse";
import { pingView } from "~/server/services/ping/pingView";

/** The ping API's response: 200 with the version, or 503 while the backend can't be reached. */
export const pingApi = apiResponse(pingView, (view) => (view._tag === "Reachable" ? 200 : 503));
```

```ts
// src/routes/api/v1/ping.ts
import { pingApi } from "~/server/api/ping/pingApi";
import { appRuntime } from "~/server/runtime";

// GET /api/v1/ping for the mobile apps. Public data: ping needs no session.
export const GET = () => appRuntime.runPromise(pingApi);
```

Test `pingApi` with the same test layers as the view, one test per status code, as `pingApi.test.ts` does: 200 and the version, 503 and `Unreachable`, 500 and `InternalError` for a `BackendError`.

## Component and page

The component switches on `_tag` and closes the switch with `satisfies never`, so a new variant fails the build until the page handles it. It imports the view's type with `import type` and holds no other logic. The page stays thin.

```tsx
// src/components/ping/PingStatus.tsx
import { Card, CardDescription, CardHeader, CardTitle } from "@evie/ui/card";
import type { PingView } from "~/server/services/ping/pingView";

/** The texts of the backend status, in the reader's language. */
export type PingStatusTexts = {
  readonly title: string;
  readonly version: (version: string) => string;
  readonly unreachable: string;
};

type PingStatusProps = {
  readonly view: PingView;
  readonly texts: PingStatusTexts;
};

export const PingStatus = (props: PingStatusProps) => {
  const description = () => {
    const view = props.view;
    switch (view._tag) {
      case "Reachable":
        return <CardDescription>{props.texts.version(view.version)}</CardDescription>;
      case "Unreachable":
        // A status role, so screen readers announce the outage.
        return <CardDescription role="status">{props.texts.unreachable}</CardDescription>;
      default:
        return view satisfies never;
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{props.texts.title}</CardTitle>
        {description()}
      </CardHeader>
    </Card>
  );
};
```

```ts
// src/components/ping/pingStatusTexts.ts
import type { PingStatusTexts } from "./PingStatus";

export const pingStatusTexts = {
  de: {
    title: "Backend",
    version: (version) => `Backend-Version ${version}`,
    unreachable: "Das Backend ist gerade nicht erreichbar. Versuche es später noch einmal.",
  },
  en: {
    title: "Backend",
    version: (version) => `Backend version ${version}`,
    unreachable: "The backend can't be reached right now. Try again later.",
  },
} satisfies Record<"de" | "en", PingStatusTexts>;
```

```tsx
// src/routes/index.tsx
import { createAsync, type RouteDefinition } from "@solidjs/router";
import { Show } from "solid-js";
import { PingStatus } from "~/components/ping/PingStatus";
import { pingStatusTexts } from "~/components/ping/pingStatusTexts";
import { getPing } from "~/server/functions/ping/getPing";

export const route = { preload: () => getPing() } satisfies RouteDefinition;

const Home = () => {
  const ping = createAsync(() => getPing());
  return <Show when={ping()}>{(view) => <PingStatus view={view()} texts={pingStatusTexts.en} />}</Show>;
};

export default Home;
```

`preload` starts the call while the route's code loads. The app shell's `Suspense` shows nothing until it returns.

## Texts

Every text the page shows exists in German and English. Components take their texts as props; `@evie/ui` holds none. The API route returns data, never texts: the mobile apps translate the `_tag`.
The app has no i18n setup yet; #31 adds it with locale detection (_planned_). Until then, keep a `de` and an `en` object per component, as `pingStatusTexts.ts` above does. The page renders `en` only until #31 adds locale detection, which then picks the object.

## Check in the running app

1. Apply the migrations and start the backend: `moon run domain-migrations:migrate`, then `cargo run` in `apps/backend/`, both with `DATABASE_URL` set.
2. Start the frontend: `BACKEND_URL=http://127.0.0.1:50051 bun run dev` in `apps/frontend/`, and open the URL it prints. Or run the whole stack with `docker compose up` at the repository root and open http://127.0.0.1:3000.
3. Check the page shows the result, and `curl -i <url>/api/v1/<path>` answers it as JSON with status 200.
4. Stop the backend. Reload, and check the page shows the unreachable state, not an error page; the API route answers 503.
5. Check the page on a phone-sized window and in light and dark mode.

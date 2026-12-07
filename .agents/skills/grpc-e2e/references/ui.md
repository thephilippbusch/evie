# Step 7: the use case, the server function, the page and the API route

The RPC's result reaches people through one use case behind an inbound port, which two driving adapters call with `appRuntime`: a server function for the page, and an API route for the mobile apps. Write them in the shapes the `effect-service` skill gives in `references/runtime.md`. Build the page from `@evie/ui` components; use the `ui-component` skill for any that's missing.

The example is ping, in the `system` context #137 moves the scaffold to. Until then, the scaffold's `pingView.ts`, `getPing.ts` and `pingApi.ts` hold the same logic in the earlier layout.

| File (under `apps/frontend/src/`)             | Holds                                                           |
| --------------------------------------------- | --------------------------------------------------------------- |
| `server/system/application/ports/getPing.ts`  | the inbound port `GetPingUseCase` and its result, `PingResult`  |
| `server/system/application/getPing.ts`        | the use case's layer, `getPingLive`                             |
| `server/system/adapters/functions/getPing.ts` | the server function the page loads                              |
| `server/system/adapters/http/pingApi.ts`      | the result as a JSON `Response` with its status code            |
| `routes/api/v1/ping.ts`                       | the API route, `GET /api/v1/ping`                               |
| `components/ping/PingStatus.tsx`              | the component that shows the result                             |
| `components/ping/pingStatusTexts.ts`          | the component's texts in German and English                     |
| `routes/index.tsx`                            | the page: loads with the server function, renders the component |

## Use case and server function

The use case turns the driven port's answer into what people see, one `_tag` variant per outcome. It lives in `application/`, where `bun test` tests it with a test layer for the driven port.

```ts
// src/server/system/application/ports/getPing.ts
import { Context, type Effect } from "effect";

/** What the page shows about the backend. */
export type PingResult =
  | { readonly _tag: "Reachable"; readonly version: string }
  | { readonly _tag: "Unreachable" };

/** Checks that the backend answers. */
export class GetPingUseCase extends Context.Service<
  GetPingUseCase,
  { readonly execute: Effect.Effect<PingResult> }
>()("system/GetPingUseCase") {}
```

```ts
// src/server/system/application/getPing.ts
import { Effect, Layer } from "effect";
import { GetPingUseCase, type PingResult } from "./ports/getPing";
import { PingBackend } from "./ports/pingBackend";

export const getPingLive = Layer.effect(
  GetPingUseCase,
  Effect.gen(function* () {
    const backend = yield* PingBackend;
    return GetPingUseCase.of({
      execute: backend.ping.pipe(
        Effect.map(({ version }): PingResult => ({ _tag: "Reachable", version })),
        Effect.catchTag("BackendUnavailable", (error) =>
          Effect.logWarning("the backend can't be reached", error).pipe(
            Effect.as<PingResult>({ _tag: "Unreachable" }),
          ),
        ),
      ),
    });
  }),
);
```

```ts
// src/server/system/adapters/functions/getPing.ts
import { query } from "@solidjs/router";
import { Effect } from "effect";
import { type PingResult, GetPingUseCase } from "~/server/system/application/ports/getPing";
import { appRuntime } from "~/server/runtime";

// Public data: ping needs no session.
export const getPing = query(async (): Promise<PingResult> => {
  "use server";
  return appRuntime.runPromise(
    GetPingUseCase.use((useCase) => useCase.execute).pipe(Effect.tapCause(Effect.logError)),
  );
}, "ping");
```

- One `_tag` variant per outcome people see. A backend that is down is an outcome, not an error page, and it's logged as a warning.
- Test the use case with a test layer for `PingBackend`: one test per variant, and one that a defect from the adapter still fails.
- Ping takes no input, so the server function needs no handler file. An RPC with arguments takes them as `unknown` and decodes them with the port's `Schema` in a `<name>Handler.ts` beside the server function, as the `effect-service` skill shows.

## API route

The API route serves the same inbound port as JSON. `apiResponse` picks the status from the result; whatever the use case leaves unhandled answers `500 {"_tag":"InternalError"}`.

```ts
// src/server/system/adapters/http/pingApi.ts
import { Effect } from "effect";
import { GetPingUseCase } from "~/server/system/application/ports/getPing";
import { apiResponse } from "~/server/platform/apiResponse";

/** The ping API's response: 200 with the version, or 503 while the backend can't be reached. */
export const pingApi = apiResponse(
  GetPingUseCase.use((useCase) => useCase.execute),
  (result) => (result._tag === "Reachable" ? 200 : 503),
);
```

```ts
// src/routes/api/v1/ping.ts
import { appRuntime } from "~/server/runtime";
import { pingApi } from "~/server/system/adapters/http/pingApi";

// GET /api/v1/ping for the mobile apps. Public data: ping needs no session.
export const GET = () => appRuntime.runPromise(pingApi);
```

Test `pingApi` with a stub `GetPingUseCase`, one test per status code: 200 and the version, 503 and `Unreachable`, 500 and `InternalError` for a defect.

## Component and page

The component switches on `_tag` and closes the switch with `satisfies never`, so a new variant fails the build until the page handles it. It imports the result's type with `import type` and holds no other logic. The page stays thin.

```tsx
// src/components/ping/PingStatus.tsx
import { Card, CardDescription, CardHeader, CardTitle } from "@evie/ui/card";
import type { PingResult } from "~/server/system/application/ports/getPing";

/** The texts of the backend status, in the reader's language. */
export type PingStatusTexts = {
  readonly title: string;
  readonly version: (version: string) => string;
  readonly unreachable: string;
};

type PingStatusProps = {
  readonly view: PingResult;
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
import { getPing } from "~/server/system/adapters/functions/getPing";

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

1. Apply the migrations and start the backend: `moon run :migrate` with `AUTH_DATABASE_URL` and `DATABASE_URL` set, then `cargo run` in `apps/backend/` with `DATABASE_URL` set.
2. Start the frontend: `BACKEND_URL=http://127.0.0.1:50051 bun run dev` in `apps/frontend/`, and open the URL it prints. Or run the whole stack with `moon run frontend:docker/up` and open http://127.0.0.1:3000.
3. Check the page shows the result, and `curl -i <url>/api/v1/<path>` answers it as JSON with status 200.
4. Stop the backend. Reload, and check the page shows the unreachable state, not an error page; the API route answers 503.
5. Check the page on a phone-sized window and in light and dark mode.

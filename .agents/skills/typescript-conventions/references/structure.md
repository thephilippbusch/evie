# Structure

## Roles first, then features

An app's `src/` splits by role: server code, UI and routing never share a folder, and a role folder holds only its role: a helper never sits in `components/` or `stores/`. The UI folders hold one folder per feature. `server/` holds one folder per bounded context, with its layers inside, as the `clean-architecture` skill lays out.

```text
src/
├── routes/                         # routing only: thin pages and API routes, default exports
│   ├── events/
│   │   └── [eventId].tsx           # page: loads with a server function, renders components
│   └── api/v1/
│       └── events/[eventId].ts     # API route for the mobile apps: runs an adapters/http effect
├── layouts/
│   └── AppShell.tsx                # layouts around pages
├── components/                     # Solid components, grouped by feature
│   └── events/
│       ├── EventCard.tsx           # reads its texts with useI18n()
│       └── utils/                  # helpers only these components use
├── stores/                         # Solid stores (createStore), by feature
├── contexts/                       # context providers
├── primitives/                     # reactive create* helpers, Solid's hooks
├── i18n/                           # German and English dictionaries, I18nProvider, the locale
├── server/                         # all logic; runs only on the server
│   ├── kernel/                           # types every context shares
│   ├── platform/                         # transport, callBackend, apiResponse, auth
│   ├── events/                           # one bounded context
│   │   ├── domain/                       # orchestration entities and rules
│   │   ├── application/ports/getEvent.ts # inbound port, its query and result
│   │   ├── application/getEvent.ts       # the use case's Layer
│   │   ├── application/getEvent.test.ts
│   │   ├── adapters/backend/             # Connect clients
│   │   ├── adapters/functions/getEvent.ts  # server functions (query, action)
│   │   └── adapters/http/getEventApi.ts  # the effect an API route runs
│   └── runtime.ts                        # appRuntime, the composition root
└── utils/                          # helpers, never components, stores or validators
    ├── dates.ts
    └── auth/                       # helpers of one feature
```

Create a folder when the first file needs it; don't add empty ones. The `clean-architecture` and `effect-service` skills cover `server/`; UI primitives that apps share live in `libs/ui` and follow the `ui-component` skill.

## Logic stays on the server

The UI shows data and reports what people do; it decides nothing a server function or API route would also need.

- `server/` imports nothing from the UI folders.
- Components and layouts import from `server/` only types from `application/`, `kernel/` or `adapters/functions/` (a server function's response), with `import type`, which leaves no server code in the browser bundle. They get data and callbacks as props and never call server functions. Stores may call server functions.
- Routes load data with server functions from `adapters/functions/` (`createAsync`) and pass it down. API routes run their effect from `adapters/http/` with `appRuntime`.
- The server function and the API route of a use case are two driving adapters on the same inbound port, so the web app and the mobile apps share one logic.

```tsx
// src/routes/events/[eventId].tsx
import { createAsync, useParams } from "@solidjs/router";
import { Show } from "solid-js";
import { EventCard } from "~/components/events/EventCard";
import { getEvent } from "~/server/events/adapters/functions/getEvent";

const EventPage = () => {
  const params = useParams<{ eventId: string }>();
  const event = createAsync(() => getEvent(params.eventId));
  return <Show when={event()}>{(view) => <EventCard view={view()} />}</Show>;
};

export default EventPage;
```

## One concept per module

A file exports one main thing, plus the types that belong to it. When a second concept shows up, move it to its own file.

```ts
// src/server/stays/domain/freePlaces.ts
export type Capacity = {
  readonly places: number;
  readonly booked: number;
};

export const freePlaces = ({ places, booked }: Capacity): number => Math.max(places - booked, 0);
```

## Exports

Named exports only. Default exports only where a framework requires one, such as a SolidStart page route, as above. An API route exports its HTTP method handlers by name: `export const GET = …`.

Export only what another module uses. Helpers stay unexported, so they can change freely.

## Imports

- Across folders: the `~/` alias for `src/`, e.g. `import { freePlaces } from "~/server/stays/domain/freePlaces";`.
- Within a folder: `./`, e.g. `import { freePlaces } from "./freePlaces";`.
- Never `../`: the alias keeps imports stable when files move.
- No barrel `index.ts` files that re-export a folder. Import from the defining file, so the import shows where a thing lives and bundles stay small.

```ts
// wrong
import { freePlaces } from "~/server/stays/domain";
import { formatDay } from "../utils/dates";

// right
import { freePlaces } from "~/server/stays/domain/freePlaces";
import { formatDay } from "~/utils/dates";
```

# Errors

A failure the caller can act on is a `Data.TaggedError` in the error channel of the `Effect`. A bug is a defect. Nothing throws.

## Define

One class per failure, named for what went wrong. Its fields hold what a caller needs to react, and the `cause` when there is one.

```ts
import { Data, type Schema } from "effect";

/** The place has no room for the guests. */
export class PlaceFull extends Data.TaggedError("PlaceFull")<{
  readonly placeId: string;
  readonly freePlaces: number;
}> {}

/** The booking request doesn't decode. */
export class InvalidBooking extends Data.TaggedError("InvalidBooking")<{
  readonly cause: Schema.SchemaError;
}> {}
```

- The tag equals the class name; both read as a noun phrase: `PlaceFull`, `EventNotFound`, `BackendUnavailable`.
- Errors of a port live in the port's file in `application/ports/`. Errors that several contexts share, such as `BackendUnavailable`, live in `src/server/kernel/errors.ts`; errors of the infrastructure, such as `BackendError`, in `src/server/platform/`. Until #137 moves it, the scaffold's `BackendUnavailable` sits in `src/server/backend/callBackend.ts`.
- Port errors name no technology. An adapter turns a `ConnectError` or a status code into the port's error; what the port doesn't name dies as a defect.

## Failures and defects

| Kind    | Example                                                 | How                                             |
| ------- | ------------------------------------------------------- | ----------------------------------------------- |
| failure | the backend is down, a place is full, bad input         | `Effect.fail(new PlaceFull({ … }))`, typed      |
| defect  | a response that breaks the contract, a broken invariant | `Effect.die(…)`, or `Effect.orDie` on an effect |

Wrap promise-based code with `Effect.tryPromise({ try, catch })`, so a rejection becomes a typed failure:

```ts
const fetchHolidays = (year: number) =>
  Effect.tryPromise({
    try: (signal) => fetch(`https://holidays.example/${year}`, { signal }).then((res) => res.json()),
    catch: (cause) => new HolidaysUnavailable({ cause }),
  });
```

`try` gets an `AbortSignal` that fires when the effect is interrupted; pass it on.

## Handle

Handle a failure where the code knows what to do instead. Narrow by tag:

```ts
const freePlaceCount = bookings.freePlaces(placeId).pipe(
  Effect.catchTag("PlaceNotFound", () => Effect.succeed(0)),
);

const view = loadEvent(eventId).pipe(
  Effect.catchTags({
    EventNotFound: () => Effect.succeed({ _tag: "NotFound" } as const),
    BackendUnavailable: () => Effect.succeed({ _tag: "Unavailable" } as const),
  }),
);
```

The use case handles every failure the page shows to people and returns it as a variant of its result (see [runtime.md](runtime.md)). What's left is unexpected: the server function logs it once with `Effect.tapCause(Effect.logError)` and lets it reject; an API route's `apiResponse` logs it and answers 500.

## Rules

- Never `throw` in Effect code, and never `catch` with `try`/`catch`; use `Effect.try` or `Effect.tryPromise`.
- Never put a message for people into an error. The page picks the text from the tag, in German and English.
- Don't widen errors to `unknown` or `Error`; keep the union of tags in the type.
- Keep secrets, tokens and request bodies out of errors and logs. Settings stay `Redacted` in error fields; a rejected server function shows the browser only a generic error, and an API route answers only `{"_tag":"InternalError"}`.

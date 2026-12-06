# Schema

Data that comes from outside the server code enters as `unknown` and is decoded with a `Schema` at the point where it enters. Inside, trust the types.

| Enters through                   | Decode                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| server function arguments        | in the driving adapter, with the command's or query's `Schema` from the inbound port |
| URL and search params, form data | in the driving adapter, the same way                                                 |
| backend responses                | in the backend adapter, into the driven port's type                                  |
| third-party HTTP APIs, storage   | in the adapter that calls them                                                       |

Server function arguments come from the browser, so anyone can send anything: decode them even when the caller is your own component.

## Define

The schema is a value; its type has the same name.

```ts
import { Schema } from "effect";

const NewBooking = Schema.Struct({
  placeId: Schema.String.check(Schema.isUUID()),
  guests: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8 })),
  note: Schema.optional(Schema.Trim.check(Schema.isMaxLength(500))),
});
type NewBooking = typeof NewBooking.Type;
```

| Need                            | Schema                                                              |
| ------------------------------- | ------------------------------------------------------------------- |
| ID                              | `Schema.String.check(Schema.isUUID())`                              |
| text a person types             | `Schema.Trim`; required: `Schema.Trim.check(Schema.isNonEmpty())`   |
| whole number                    | `Schema.Int`, with `.check(Schema.isBetween({ minimum, maximum }))` |
| number from a URL or form field | `Schema.NumberFromString`                                           |
| date from an ISO string         | `Schema.DateFromString` (`Schema.Date` takes a `Date`)              |
| one of a few values             | `Schema.Literals(["pending", "confirmed"])`                         |
| optional field                  | `Schema.optional(…)`                                                |
| list                            | `Schema.Array(…)`                                                   |

Constraints are checks: `.check(Schema.isMaxLength(500))`, `.check(Schema.isMinLength(1))`.

## Decode

`Schema.decodeUnknownEffect(schema)(input)` is an `Effect` that fails with a `Schema.SchemaError`. Map it to the feature's tagged error where the caller can act on it:

```ts
const parseBooking = (input: unknown) =>
  Schema.decodeUnknownEffect(NewBooking)(input).pipe(
    Effect.mapError((cause) => new InvalidBooking({ cause })),
  );
```

A `SchemaError` on data the backend sent means the BFF and the backend disagree: a bug, not a case to handle. Turn it into a defect with `Effect.catchTag("SchemaError", Effect.die)`, as the backend adapters of the `grpc-e2e` skill do.

## Rules

- Never `as` external data into a type; decode it.
- Decode once, at the edge. Don't decode the same value again further in.
- Commands, queries and results are schemas next to their inbound port, in the application layer. Driving adapters decode with them; the use case trusts its input.
- Return the port's own type from an adapter, not the protobuf message or the raw response.
- `Schema.Struct` drops unknown fields when it decodes, so the result holds only what the schema names.

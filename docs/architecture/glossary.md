# Architecture glossary

The terms of evie's architecture. They describe how code is built, not what evie does. evie's domain language (event, activity, host, household, booking) lives in the `CONTEXT.md` of each bounded context ([template](../templates/context.md)); the [context map](context-map.md) holds the draft words of contexts that don't exist in code yet.

When an architecture term and a domain word sound alike, the architecture term gets a qualifier: "domain entity", "use case", "driven port". A bare "event" is always the domain's event, and a bare "service" names a backend gRPC service.

## Structure

| Term                 | Meaning                                                                                                                                                            | Not to be confused with                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| **Bounded context**  | A part of the domain with its own language, rules and data, such as `events` or `households`. In the backend it's a crate; in the BFF, a folder in `src/server/`.  | a single domain entity; a context holds one or more ([domain-boundaries.md](domain-boundaries.md)) |
| **Context map**      | The list of bounded contexts, what they own and how they relate: [context-map.md](context-map.md). Each context's words are in its `CONTEXT.md`.                   |                                                                                                    |
| **Shared kernel**    | The small set of types every context may use: IDs such as `UserId`, the `Actor`, time. `apps/backend/crates/core` in the backend, `src/server/kernel/` in the BFF. | a place for shared logic; the kernel holds types, not use cases                                    |
| **Layer**            | One of the four rings: domain, application, interface adapters, infrastructure. Dependencies point inwards only.                                                   | a moon `layer` (`application`, `library`, `tool`), which ranks projects, not code                  |
| **Dependency rule**  | Code only imports layers inside its own; never outwards, never into another context.                                                                               |                                                                                                    |
| **Composition root** | The one place that builds adapters, use cases and handlers and wires them: `serve` in `apps/backend/src/grpc.rs`, `apps/frontend/src/server/runtime.ts`.           |                                                                                                    |

## Domain layer

| Term               | Meaning                                                                                                                                      | Not to be confused with                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Domain layer**   | The innermost layer: the rules of one bounded context, free of any technology.                                                               |                                                                                   |
| **Domain entity**  | An object with an identity that lasts through changes, and the rules that guard its state, such as an `Event` with its lifecycle.            | a SeaORM entity, which is a persistence model; a protobuf message; a database row |
| **Value object**   | An immutable value without identity, equal by its content, that checks itself on creation, such as an `EventTitle` or a `NightRange`.        | a DTO, which carries data without rules                                           |
| **Aggregate**      | A domain entity with the objects it owns, changed and saved as one unit. Its root is the only way in. One transaction changes one aggregate. | a bounded context, which holds several aggregates                                 |
| **Domain service** | A rule that spans several entities of one context and belongs to none of them, as a pure function.                                           | a use case, which orchestrates; a backend gRPC service                            |
| **Domain error**   | A broken domain rule, such as `UnitFull`.                                                                                                    | a port error or a status code                                                     |

## Application layer

| Term                            | Meaning                                                                                                                                                                                                           | Not to be confused with                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Application layer**           | The layer that runs the domain for one task at a time: use cases and their ports.                                                                                                                                 | the frontend app, or a moon `application` project                              |
| **Use case**                    | One task an actor performs, such as "create a draft event": it loads what it needs through driven ports, applies the domain rules and saves the result. It holds no rules of its own.                             | a domain service; a gRPC handler                                               |
| **Port**                        | An interface the application layer declares: a Rust trait, an Effect `Context.Service`.                                                                                                                           | a network port                                                                 |
| **Inbound port** (driving port) | The interface of one use case: `CreateEventUseCase`. Driving adapters call it.                                                                                                                                    |                                                                                |
| **Driven port** (outbound port) | An interface a use case needs and an adapter implements: a repository, another context, a backend service, the clock.                                                                                             |                                                                                |
| **Session port** (BFF)          | `Session` in `src/server/kernel/session.ts`: the driven port that reads the signed-in user from a request's session cookie. Every context may use it; `platform/auth/sessionLive.ts` implements it on BetterAuth. | sign-in and sessions themselves, which stay infrastructure in `platform/auth/` |
| **Port error**                  | A failure of a driven port that the use case can react to, such as `Unavailable`. It names no technology.                                                                                                         | `sea_orm::DbErr`, `ConnectError`                                               |

## DTOs

A **DTO** (data transfer object) carries data across a boundary and has no behaviour. Each boundary has its own DTOs, and a mapper converts between them.

| Term                  | Meaning                                                                                                | Defined in                    |
| --------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------- |
| **Command**           | The input of a use case that changes state: `CreateEventCommand`.                                      | application, next to its port |
| **Query**             | The input of a use case that only reads: `ListMyEventsQuery`.                                          | application, next to its port |
| **Result**            | The output of a use case: `EventCreated`, or in the BFF a `_tag` union of the outcomes a client shows. | application, next to its port |
| **Transport DTO**     | Data in a transport's shape: a protobuf message, an HTTP JSON body, a server function's arguments.     | adapters, or generated        |
| **Persistence model** | A table row in code: a SeaORM entity and its `Model`, generated from the migrations.                   | the backend app crate         |
| **Mapper**            | A function that converts one DTO, entity or model into another, inside an adapter.                     | adapters                      |

Commands, queries and results hold primitives and kernel types only, never a domain entity or value object.

## Adapters and infrastructure

| Term                           | Meaning                                                                                                                                                                | Example                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Interface adapter layer**    | The layer that connects ports to a technology.                                                                                                                         |                                                                       |
| **Driving adapter** (primary)  | Takes a request from outside, maps it to a command or query, calls an inbound port and maps the result back.                                                           | a gRPC handler, a server function, an `/api/v1` handler               |
| **Driven adapter** (secondary) | Implements a driven port on a technology.                                                                                                                              | a SeaORM repository, a Connect client, an adapter to another context  |
| **Repository**                 | A driven port, and its adapter, that loads and saves the aggregates of one context.                                                                                    | `EventRepository`, implemented on SeaORM                              |
| **Infrastructure layer**       | The outermost layer: the process and its technology, with no feature logic.                                                                                            | the Tonic server, the connection pool, the Effect runtime, BetterAuth |
| **Orchestration** (BFF)        | Composing several backend calls into what one client needs. The BFF's domain layer holds the orchestration entities and their rules, never copies of backend entities. | an event overview built from `events` and `accommodations`            |

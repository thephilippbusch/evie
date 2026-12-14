# Architecture

The backend and the BFF follow a clean, hexagonal architecture, split into bounded contexts. [ADR 0001](../adr/0001-clean-architecture.md) records why the layers, [ADR 0002](../adr/0002-bounded-contexts.md) why the contexts. This folder is the source of truth for its rules. The `clean-architecture` skill shows how to apply them in Rust and in Effect.

| Read                                         | For                                                         |
| -------------------------------------------- | ----------------------------------------------------------- |
| this file                                    | the layers, the dependency rule, and where each layer lives |
| [glossary.md](glossary.md)                   | the architecture terms, kept apart from the domain language |
| [domain-boundaries.md](domain-boundaries.md) | drawing a bounded context, and when to split or merge one   |
| [context-map.md](context-map.md)             | evie's bounded contexts, what they own and how they relate  |
| `<context>/CONTEXT.md`                       | one context's description and the glossary of its words     |

## Scope

| Part                                             | Follows the architecture                             |
| ------------------------------------------------ | ---------------------------------------------------- |
| `apps/backend`                                   | yes                                                  |
| BFF: `apps/frontend/src/server/`                 | yes                                                  |
| Frontend UI: routes, components, layouts, stores | no; it calls driving adapters only (see [BFF](#bff)) |
| Libraries (`libs/`) and tools (`tools/`)         | no; they are infrastructure that adapters use        |

## Layers

Dependencies point inwards only. A layer may import the layers inside it, never the ones outside.

```text
┌──────────────────────────────────────────────────────────────┐
│ Infrastructure      servers, connection pools, transports,   │
│                     runtime, config, logging, wiring         │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Interface adapters  driving: gRPC handlers, server     │  │
│  │                     functions, HTTP handlers           │  │
│  │                     driven: repositories, backend      │  │
│  │                     clients; transport DTOs, mappers   │  │
│  │  ┌──────────────────────────────────────────────────┐  │  │
│  │  │ Application   use cases, ports, commands,        │  │  │
│  │  │               queries, results                   │  │  │
│  │  │  ┌────────────────────────────────────────────┐  │  │  │
│  │  │  │ Domain   entities, value objects, rules,   │  │  │  │
│  │  │  │          domain errors                     │  │  │  │
│  │  │  └────────────────────────────────────────────┘  │  │  │
│  │  └──────────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

| Layer              | Holds                                                                              | May depend on                                         |
| ------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Domain             | entities, value objects, domain services, domain errors: the rules                 | the kernel, the language's standard library           |
| Application        | use cases, inbound and driven ports, commands, queries, results, port errors       | domain, kernel                                        |
| Interface adapters | driving and driven adapters, transport DTOs and mappers                            | application, domain, kernel, any library              |
| Infrastructure     | process startup, servers, pools, transports, runtime, config, the composition root | everything; nothing depends on it but the entry point |

The terms are defined in the [glossary](glossary.md).

## Rules

1. **Inwards only.** Domain code knows nothing about use cases; application code knows nothing about gRPC, HTTP, SeaORM, Connect, SolidStart or the runtime.
2. **Bounded context first, then layer.** Each context has its own layers. Contexts never import each other's code; they share only the kernel. When a context needs another, it declares a driven port, and an adapter implements it through the other context's inbound port.
3. **Every use case sits behind an inbound port.** Driving adapters depend on the port, never on the use case's implementation.
4. **Every outside dependency sits behind a driven port** that the application layer declares: storage, other contexts, other services, the clock.
5. **DTOs at every boundary.**
   - A use case takes a command or a query and returns a result, all defined in the application layer next to the inbound port. They hold primitives and kernel types, never a domain entity or value object.
   - A driving adapter maps its transport DTO (a protobuf message, a JSON body) to the command, and the result back.
   - A driven adapter maps between the port's types and its technology's types, such as a SeaORM model or a protobuf response.
   - Repository ports take and return domain entities: the repository works on the domain's behalf, and its adapter maps them to persistence models.
6. **Errors belong to their layer.** Domain errors name broken rules. Port errors name what the application can react to, such as `Unavailable`. Adapters turn technology errors (`DbErr`, `ConnectError`) into port errors and log the details once. Driving adapters turn use case errors into status codes (`tonic::Status`, HTTP).
7. **The composition root wires everything.** Only it builds adapters, use cases and handlers and connects them.

## Backend

One crate per bounded context, plus the kernel, holds the domain and application layers. The app crate holds the adapters and the infrastructure. Cargo enforces the inner layers: a context crate can't depend on tonic, prost, SeaORM or `evie-proto`.

```text
apps/backend/
├── crates/
│   ├── core/                    # backend-core: the shared kernel
│   ├── deny.toml                # cargo-deny: no infrastructure crate in the crates here
│   └── <context>/               # backend-<context>: one bounded context
│       ├── CONTEXT.md           # the description and glossary of the context
│       └── src/
│           ├── lib.rs
│           ├── domain.rs        # re-exports the domain
│           ├── domain/          # entities, value objects, rules, domain errors
│           ├── application.rs
│           └── application/
│               ├── ports.rs
│               ├── ports/       # one file per port: inbound (with its DTOs) or driven
│               └── <use_case>.rs  # the use case, implementing its inbound port
└── src/                         # the backend app crate
    ├── main.rs, config.rs, telemetry.rs, db.rs, health.rs   # infrastructure
    ├── grpc.rs                  # the Tonic server and the composition root
    ├── entities/                # SeaORM persistence models, generated from the migrations
    ├── <context>.rs
    └── <context>/               # the context's adapters
        ├── grpc.rs              # driving: the gRPC handler, proto <-> DTO, error -> Status
        ├── persistence.rs       # driven: repositories on SeaORM, model <-> entity
        └── <other_context>.rs   # driven: a port implemented through another context
```

The ping scaffold is the smallest example of this layout: the `system` context in `crates/system/`, with its gRPC adapter in `src/system/`. Health stays infrastructure in `src/health.rs`.

## BFF

The BFF is an orchestrator. It composes backend services into what its clients need, and declares its own orchestration entities for that. It never copies the backend's domain entities. Its bounded contexts follow the clients' needs, such as an event overview that combines an event with the reader's stay. They don't mirror the backend's contexts one to one.

```text
apps/frontend/src/server/
├── kernel/                      # shared IDs, Actor, errors every context uses
├── platform/                    # infrastructure: Connect transport, callBackend,
│                                #   apiResponse, auth (BetterAuth)
├── runtime.ts                   # the composition root: appRuntime over every layer
└── <context>/
    ├── CONTEXT.md               # the description and glossary of the context
    ├── domain/                  # orchestration entities and rules; optional
    ├── application/
    │   ├── ports/               # inbound ports with their DTOs, driven ports
    │   └── <useCase>.ts         # the use case's Layer, implementing its inbound port
    └── adapters/
        ├── backend/             # driven: Connect clients, proto <-> port types
        ├── functions/           # driving: server functions ("use server")
        └── http/                # driving: /api/v1 handlers, HTTP DTOs
```

- `domain/` exists only when the context has orchestration rules. A use case that only composes backend calls needs no domain.
- The frontend UI is exempt from the layers, and reaches the BFF only through driving adapters. Pages call the server functions in `adapters/functions/`. API routes under `src/routes/api/v1/` run an `adapters/http/` effect with `appRuntime`. Components import only types, with `import type`: results from `application/`, kernel types, or a server function's response from `adapters/functions/`.
- Sign-up, sign-in and sessions stay infrastructure: BetterAuth in `platform/auth/`, behind `/api/auth/*`. Use cases reach the session through `Session` in `kernel/session.ts`, a driven port that every context may use; `platform/auth/sessionLive.ts` implements it on BetterAuth. The `accounts` context's `GetCurrentUserUseCase` is the example.
- The ping scaffold is the smallest example of this layout: the `system` context in `src/server/system/`.

## Data flow

One request through both apps, with the type at each step:

```text
browser ─> server function ──┐                                   (BFF)
mobile  ─> /api/v1 handler ──┴─> inbound port ─> use case ─> driven port ─> backend adapter
           JSON / args            command          domain?      port types    Connect ──gRPC──┐
                                                                                              │
┌─────────────────────────────────────────────────────────────────────────────────────────────┘
└─> gRPC handler ─> inbound port ─> use case ─> domain ─> repository port ─> SeaORM adapter ─> PostgreSQL
    proto message    command          entities              entities           models          (backend)
```

Each arrow that crosses a layer maps the data into the next layer's type. Results flow back the same way.

## Testing per layer

| Layer           | Test                                                                               |
| --------------- | ---------------------------------------------------------------------------------- |
| Domain          | unit tests of the rules, no doubles                                                |
| Use case        | through its inbound port, with fake driven ports such as an in-memory repository   |
| Driving adapter | with a stub inbound port: mapping, validation, error -> status                     |
| Driven adapter  | against the real technology: PostgreSQL in a container, a Connect router transport |
| Whole path      | a few integration tests through the server, for the wiring                         |

## Enforcement

CI runs both checks; each also runs in its project's `check` task.

- **BFF: Biome.** `moon run frontend:lint` runs the GritQL plugins in [`biome/plugins/`](../../biome/plugins), one per folder. They check:
  - the imports of each layer, the kernel and `platform/`;
  - that server code never imports the UI;
  - that the UI and routes reach the BFF only through its driving adapters;
  - that no import uses `../`, so every import names where it points.

  Each BFF context also gets an override in the root `biome.json` that keeps other contexts out of it. The `clean-architecture` skill has the snippet to copy.
- **Backend: cargo-deny.** `moon run backend:check-architecture` runs cargo-deny with [`apps/backend/crates/deny.toml`](../../apps/backend/crates/deny.toml) on each context crate and the kernel. No infrastructure crate is allowed, not even through another crate. A jq filter on `cargo metadata` checks that a context crate depends on no workspace crate but the kernel.
- **Review.** The `review-architecture` skill checks what the tools can't see:
  - a domain module that uses its application layer;
  - a context's adapters in the app crate that use another context's adapters;
  - a file in `src/server/` outside a layer folder;
  - a component that imports a value, not a type, from `application/`;
  - leaked entities or transport types;
  - use cases without an inbound port;
  - doubtful boundaries.

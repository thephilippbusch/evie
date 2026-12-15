---
name: grpc-e2e
description: Adds or changes one gRPC RPC end to end, from the protobuf definition over the backend's use case and handler and the BFF's use case and backend adapter to the server function and page that show its result. Use when a page needs backend data, or when asked to add a backend call, an RPC, or a gRPC service or method.
---

# gRPC end to end

A workflow: one RPC through every layer, bottom to top, in the layers of the `clean-architecture` skill. The browser never talks gRPC; it calls a server function, and a mobile app calls an API route. Both are driving adapters on a BFF inbound port. The BFF's use case calls the backend through a driven port that a Connect adapter implements. In the backend, the gRPC handler is a driving adapter on the context's inbound port.

```text
browser ─> server function ─┐        (BFF, apps/frontend/src/server/<context>/)
                            ├─> inbound port ─> use case ─> driven port ─> backend adapter ─gRPC─┐
mobile  ─> API route ───────┘   application/                               adapters/backend/      │
           adapters/functions/, adapters/http/                                                    │
┌─────────────────────────────────────────────────────────────────────────────────────────────────┘
└─> gRPC handler ─> inbound port ─> use case ─> repository port ─> SeaORM adapter ─> PostgreSQL
    src/<context>/grpc.rs    crates/<context>/src/application/      src/<context>/persistence.rs
                                                                    (backend, apps/backend/)
```

| Read                                           | For step |
| ---------------------------------------------- | -------- |
| [references/proto.md](references/proto.md)     | 1        |
| [references/backend.md](references/backend.md) | 4, 5     |
| [references/bff.md](references/bff.md)         | 6        |
| [references/ui.md](references/ui.md)           | 7        |

## Steps

Each step ends with its check passing. If a check fails, fix it before the next step. Commit each step with the `commit` skill, so every commit builds and passes its tests.

1. **Proto.** Add or change the RPC in `libs/proto/definitions/evie/<area>/v<n>/<area>.proto`, then run `moon run proto:codegen`. Check: `moon run proto:check`.
2. **Contexts.** Pick the backend context from `docs/architecture/context-map.md` and the BFF context by what the page needs, with the `clean-architecture` skill.
3. **Table.** Only if the RPC stores new data: use the `seaorm-migration` skill.
4. **Backend core.** In the context crate: the domain, the inbound port with its DTOs, the driven ports and the use case, with tests. Check: `moon run backend:check backend:test`.
5. **Backend adapters.** The gRPC handler on the inbound port, its error mappers, the repository on SeaORM, the wiring in `apps/backend/src/grpc.rs` and an integration test. Check: `moon run backend:check backend:test`.
6. **BFF core and backend adapter.** The inbound port, the driven port to the backend, the use case layer and the Connect adapter, with the `effect-service` skill, and their tests. Check: `moon run frontend:check frontend:test`.
7. **UI and API.** The server function, the HTTP adapter and its API route, and a page that renders the result. Use the `ui-component` skill for a component `@evie/ui` doesn't have yet. Check: `moon run frontend:check frontend:test frontend:build`, then the page and the API route in the running app, with the backend up and down.
8. Use the `verify` skill at the whole-branch scope.

## First RPC

The first RPC of the app sets up what every later one reuses. The First RPC section of each step's reference lists it:

- Steps 4 and 5: [references/backend.md](references/backend.md#first-rpc)
- Step 6: [references/bff.md](references/bff.md#first-rpc)

## Rules

- Never hand-edit `libs/proto/gen/`; change the definitions and run `codegen`.
- Never reuse or renumber a field number; mark a removed field `reserved`.
- Protobuf messages stay in adapters: the backend's gRPC handler and the BFF's backend adapter map them to and from the ports' DTOs.
- Domain and application code never build a `tonic::Status`; a mapper function in the gRPC adapter does.
- The browser never imports `@evie/proto`, `@connectrpc/*`, services or `appRuntime`; only `src/server/` adapters, server function bodies and API routes use them. The `effect-service` skill shows how to check the built bundle.
- An RPC that returns or changes someone's data needs the verified user and an access check on both sides: the server function and the API route check the session, and the backend returns `permission_denied` or `not_found` to a user without access. The BFF's adapter calls it with `callBackendAs(userId, …)`, and the backend's handler reads the user with `identity::actor` ([references/bff.md](references/bff.md#user-scoped-calls), [references/backend.md](references/backend.md#handler)).
- Every backend RPC needs a verified user, except those of `grpc.health.v1.Health` and `evie.ping.v1.PingService`. A new public service goes in `public_services` in `apps/backend/src/grpc.rs`, only for data anyone may see.
- Every text the page shows exists in German and English, in the dictionaries the `i18n-text` skill describes.

## Output

One commit per step, with the checks of each step and the `verify` skill passing, the page showing the RPC's result, and the API route answering it as JSON.

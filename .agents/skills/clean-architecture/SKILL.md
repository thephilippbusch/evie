---
name: clean-architecture
description: Applies evie's clean, hexagonal architecture to backend and BFF code, with bounded contexts, layers, inbound and driven ports, DTOs and adapters, in Rust and Effect. Use when adding or changing a feature, use case, port, adapter, domain entity or bounded context, or when asking where code belongs.
---

# Clean architecture

The backend and the BFF follow a clean, hexagonal architecture: bounded contexts first, then four layers, with dependencies pointing inwards only. The frontend UI is exempt. The rules live in `docs/architecture/`, the reasons in `docs/adr/0001-clean-architecture.md` (layers) and `docs/adr/0002-bounded-contexts.md` (contexts). This skill turns them into steps.

| Read                                                       | When you                                                               |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| `docs/architecture/README.md`                              | need the layers, the dependency rule or where a layer lives            |
| `docs/architecture/glossary.md`                            | use or meet an architecture term                                       |
| `docs/architecture/context-map.md`                         | pick the bounded context for a feature                                 |
| `docs/architecture/domain-boundaries.md`                   | add, split or merge a context, or a boundary feels wrong               |
| `<context>/CONTEXT.md`, `docs/templates/context.md`        | use or add a domain word, or create a context                          |
| [references/rust.md](references/rust.md)                   | write backend code: context crates, domain, ports as traits, use cases |
| [references/rust-adapters.md](references/rust-adapters.md) | write backend adapters, wire them, or map errors to `tonic::Status`    |
| [references/effect.md](references/effect.md)               | write BFF code: ports as `Context.Service`, use case layers, adapters  |

## Steps for a feature

1. **Context.** Find the bounded context in `docs/architecture/context-map.md`. If none fits, or the feature changes a boundary, update the map in the same change, with `docs/architecture/domain-boundaries.md`. In the BFF, pick the context by what the client needs. A new context gets a `CONTEXT.md` from `docs/templates/context.md`, and a new BFF context its override in the root `biome.json` ([references/effect.md](references/effect.md)). Add each new domain word to the context's `CONTEXT.md` glossary.
2. **Domain.** Model the entities, value objects and rules, with their domain errors. Test the rules with unit tests. In the BFF, add a domain only for orchestration rules.
3. **Inbound port.** Per use case: the command or query, the result and the use case's errors, next to the port trait or service that names it, such as `CreateEventUseCase`.
4. **Driven ports.** Declare each thing the use case needs: a repository, another context, a backend service, the clock. Give each its port errors, which name no technology.
5. **Use case.** Implement the inbound port on the driven ports. It loads, applies the domain rules, saves and maps to the result; it holds no rules itself. Test it through its port with fake driven ports.
6. **Driven adapters.** Implement each driven port on its technology, mapping technology types and errors to the port's. Test them against the real technology.
7. **Driving adapters.** Map the transport DTO to the command, call the inbound port and map the result or error back. Test them with a stub inbound port.
8. **Wiring.** Build the adapters and use cases in the composition root: `serve` in `apps/backend/src/grpc.rs`, or `apps/frontend/src/server/runtime.ts`.
9. **Check.** Run the project checks with the `verify` skill: `frontend:lint` checks the BFF's imports with Biome, and `backend:check-architecture` the crates' dependencies with cargo-deny.

The `grpc-e2e` skill walks one RPC through these steps from proto to page. The `effect-service` and `rust-conventions` skills cover the code style.

## Rules

- Inner layers never import outer ones. Domain and application code use no gRPC, HTTP, SeaORM, Connect, SolidStart, runtime or config.
- Contexts never import each other. They share only the kernel: `backend-core` in the backend, `src/server/kernel/` in the BFF. A context that needs another declares a driven port, and an adapter implements it through the other context's inbound port.
- Every use case sits behind an inbound port. Driving adapters know the port, never the implementation.
- Commands, queries and results hold primitives and kernel types only. Domain entities, protobuf messages and persistence models never leave their layer outwards. Repository ports are the exception: they take and return domain entities.
- Adapters turn technology errors into port errors and log the details once. Driving adapters turn use case errors into status codes.
- The BFF composes backend calls and declares its own orchestration entities. It never copies a backend entity.
- Ports, DTOs and mappers that the architecture requires are not "abstractions with one user"; don't remove them.

## Checklist

- [ ] The context comes from the context map, or the map changes in this PR.
- [ ] No import points outwards or into another context; `moon run frontend:lint` and `moon run backend:check-architecture` pass.
- [ ] Each new domain word is in the context's `CONTEXT.md` glossary, and the file holds only its description and glossary.
- [ ] Each use case has an inbound port with its command or query, result and errors.
- [ ] Each outside dependency of a use case is a driven port.
- [ ] No domain entity, protobuf message or persistence model crosses a layer outwards.
- [ ] Each layer has its tests: domain rules, the use case with fake driven ports, adapters.
- [ ] Every boundary signal from `docs/architecture/domain-boundaries.md` that you saw is flagged in the PR.

## Output

The feature's code in its context and layers, wired in the composition root, with the project checks passing, and the context map and `CONTEXT.md` updated if a boundary or a word changed.

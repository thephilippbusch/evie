# 0001: A clean, hexagonal architecture for the backend and the BFF

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

evie is built feature by feature over many versions, from accounts and events to accommodations and rides. Most features run through two server-side apps:

- the Rust gRPC backend, which owns the domain data in PostgreSQL through SeaORM;
- the BFF, the SolidStart server that calls the backend over Connect and serves the web app through server functions and the mobile apps through an HTTP API.

Several conditions shape how this code is structured:

- **Long life, early technology choices.** The stack (Tonic, SeaORM, Connect, SolidStart, BetterAuth) was picked at the start of the project, before most features exist. The project will outlive some of these choices.
- **Several entry points.** The same logic is already reached in more than one way, through server functions and the HTTP API, and more are likely, such as other protocols or background jobs.
- **Many authors.** People and coding agents both write the code. Agents follow written rules and checks, so a structure that exists only as a habit is not enough.
- **Review as the main safeguard.** Every change lands through a PR. A change is easier to review when its parts sit in predictable places with narrow interfaces.

The options were:

- a feature-based layout with no fixed layers, where each feature organises itself;
- a classic layered architecture (handlers, services, repositories), where the lower layers depend on the database;
- a clean, hexagonal architecture, where the domain sits at the center and depends on nothing technical.

## Decision

The backend and the BFF follow a clean, hexagonal architecture. The UI of the frontend (pages, components, layouts) is exempt.

- **Four layers, dependencies point inwards only:** infrastructure → interface adapters → application → domain. Inner layers never import outer ones.
- **Ports and adapters:** the application layer declares what it offers (inbound ports, one per use case) and what it needs (driven ports, such as a repository or a backend service). Adapters implement them on a technology: gRPC, HTTP, SeaORM, Connect.
- **DTOs at every boundary:** a use case takes a command or query and returns a result, all defined in the application layer. Domain entities, protobuf messages and persistence models never cross a layer boundary outwards.
- **The BFF orchestrates:** it composes backend services for its clients and declares its own orchestration entities. It never mirrors the backend's domain entities.
- **Checked, not only documented:** a moon task fails CI on outward imports, and the architecture reviewer checks what a script can't.

How the code splits into bounded contexts within these layers is a decision of its own: [ADR 0002](0002-bounded-contexts.md). The layer model and the glossary live in [`docs/architecture/`](../architecture/README.md). The `clean-architecture` skill gives the how-to per stack.

## Consequences

### Benefits

1. **Less coupling.** Domain and application code don't know gRPC, SeaORM, Connect or SolidStart, so technical details can't leak into domain logic.
2. **Extensibility.** Large changes stay local, reviewable and testable, because each layer has one job and a fixed interface.
3. **Flexibility.** A database, framework or protocol can change behind an adapter without touching the domain or the use cases. A new entry point, such as an HTTP API next to gRPC, is a new driving adapter on the existing inbound ports.
4. **Testability.** Domain rules and use cases run in fast tests without a database, a server or a network.

### Costs and risks

- **Boilerplate and indirection.** Each use case costs an inbound port, a command or query, a result, the use case itself and mappers in each adapter. A simple read touches many files across two apps. Following a request through the code takes more jumps.
- **Mapping everywhere.** The same data exists in several shapes: protobuf message, command, domain entity, persistence model and the BFF's port type. A new field has to be threaded through every mapper. Each mapper is a place for bugs and needs tests.
- **Cost before benefit.** The first features are mostly forms around stored data, with few rules. They pay the full cost while the layers mostly forward data. The benefit shows only as rules, entry points and technology changes pile up.
- **Thin layers can become ceremony.** When a use case only forwards to a repository, the layers add code without adding meaning. Domain logic can also drift into use cases or adapters, leaving an empty domain behind the structure.
- **The database is further away.** Repositories hide SQL. Queries that join across aggregates, read models for lists, and transactions over several repositories need their own ports and more design work than a direct query would.
- **Language costs.** In Rust, use cases generic over port traits lengthen type signatures and compile times. The orphan rule forces mapper functions instead of `From` impls in the app crate. Async trait methods need explicit `Send` bounds. In Effect, every port is a service, and the runtime's layer wiring grows with each use case.
- **Test doubles drift.** Fakes of driven ports can drift from the real adapters. Driven adapters need their own tests against the real technology to keep the fakes honest.
- **Learning curve.** Contributors and agents need the vocabulary (port, adapter, DTO, use case) and must place each piece in the right layer. Reviews need that knowledge too, and code-quality reviews must not flag the required ports as abstractions with one user.
- **Tooling to maintain.** The architecture check has to follow the layout as it changes. It can miss what it doesn't parse, and it can reject code the architecture allows.

# 0001: A clean, hexagonal architecture for the backend and the BFF

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

evie is built feature by feature over many versions, from accounts and events to accommodations and rides. Most features run through two server-side apps: the Rust gRPC backend, which owns the domain data in PostgreSQL, and the BFF, the SolidStart server that calls the backend and serves both the web app and the mobile apps' HTTP API.

The project is meant to live long, but its stack (Tonic, SeaORM, Connect, SolidStart) was chosen before most features exist, and it will likely outlive some of these choices. The same logic is already reached through more than one entry point, server functions and the HTTP API, and more may follow. People and coding agents both write the code, and every change lands through a review. Agents follow written rules and checks rather than habits, and reviewers need changes whose parts sit in predictable places.

The options were a feature-based layout without fixed layers, a classic layered architecture whose lower layers depend on the database, and a clean, hexagonal architecture that keeps the domain free of any technology.

## Decision

The backend and the BFF follow a clean, hexagonal architecture. The UI of the frontend (pages, components, layouts) is exempt.

- **Four layers, dependencies point inwards only:** infrastructure → interface adapters → application → domain. Inner layers never import outer ones.
- **Ports and adapters:** the application layer declares what it offers (inbound ports, one per use case) and what it needs (driven ports, such as a repository or a backend service). Adapters implement them on a technology: gRPC, HTTP, SeaORM, Connect.
- **DTOs at every boundary:** a use case takes a command or query and returns a result, all defined in the application layer. Domain entities, protobuf messages and persistence models never cross a layer boundary outwards.
- **The BFF orchestrates:** it composes backend services for its clients and declares its own orchestration entities. It never mirrors the backend's domain entities.
- **Checked, not only documented:** a moon task fails CI on outward imports, and the architecture reviewer checks what a script can't.

How the code splits into bounded contexts within these layers is a decision of its own: [ADR 0002](0002-bounded-contexts.md). The layer model and the glossary live in [`docs/architecture/`](../architecture/README.md). The `clean-architecture` skill gives the how-to per stack.

## Consequences

Domain and application code no longer know gRPC, SeaORM, Connect or SolidStart, so coupling to technology stays in the adapters. Large changes stay local and reviewable, because each layer has one job and a fixed interface. A database, framework or protocol can change behind an adapter, and a new entry point is a new driving adapter on the existing inbound ports. Domain rules and use cases run in fast tests without a database or a network.

The trade-offs accepted with it:

- **Boilerplate and mapping.** Each use case costs an inbound port, its DTOs, the use case and a mapper in each adapter. The same data exists in several shapes, so a new field has to be threaded through all of them.
- **Cost before benefit.** The first features are mostly forms around stored data. They pay the full cost while the layers mostly forward data, and the structure can turn into ceremony around an empty domain. The benefit only shows as rules, entry points and technology changes accumulate.
- **The database is further away.** Repositories hide SQL. Queries across aggregates, list views and transactions over several repositories need their own ports and more design than a direct query.

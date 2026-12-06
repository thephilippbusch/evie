# 0001: A clean, hexagonal architecture for the backend and the BFF

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

evie grows feature by feature over many versions: accounts, households, contacts, events, attendance, notifications, accommodations and rides. Every feature runs through the Rust gRPC backend and the BFF, the SolidStart server that serves the web app and the mobile apps' HTTP API.

Without explicit boundaries, domain logic tends to grow into the code around it: rules end up in gRPC handlers, SeaORM models become the domain model, and BFF code mirrors backend messages. Each feature then gets harder to change, to review and to test, and swapping a technology means touching domain logic.

## Decision

The backend and the BFF follow a clean, hexagonal architecture. The UI of the frontend (pages, components, layouts) is exempt.

- **Four layers, dependencies point inwards only:** infrastructure → interface adapters → application → domain. Inner layers never import outer ones.
- **Ports and adapters:** the application layer declares what it offers (inbound ports, one per use case) and what it needs (driven ports, such as a repository or another service). Adapters implement them on a technology: gRPC, HTTP, SeaORM, Connect.
- **DTOs at every boundary:** a use case takes a command or query and returns a result, all defined in the application layer. Domain entities, protobuf messages and persistence models never cross a layer boundary outwards.
- **Bounded contexts first, then layers:** code groups by bounded context, and each context has its own layers. Contexts never import each other. They share only a small kernel and talk through ports.
- **The BFF orchestrates:** it composes backend services for its clients and declares its own orchestration entities. It never mirrors the backend's domain entities.
- **Checked, not only documented:** a moon task fails CI on outward and cross-context imports, and the architecture reviewer checks what a script can't.

The layer model, the glossary, the domain-boundary guideline and the context map live in [`docs/architecture/`](../architecture/README.md). The `clean-architecture` skill gives the how-to per stack.

## Consequences

The architecture serves three goals:

1. **Less coupling.** Domain and application code don't know gRPC, SeaORM, Connect or SolidStart, so technical details can't leak into domain logic.
2. **Extensibility.** Small changes cost more boilerplate (ports, DTOs, mappers), especially early on. In return, large changes stay local, reviewable and testable, because each layer has one job and a fixed interface.
3. **Flexibility.** A database, framework or protocol can change behind an adapter without touching the domain or the use cases. A new entry point, such as an HTTP API next to gRPC, is a new driving adapter on the existing inbound ports.

What follows:

- Each use case costs an inbound port, a command and result DTO, the use case itself and mappers in its adapters. Reviewers don't flag these as abstractions with one user.
- Tests follow the layers: domain rules in unit tests, use cases against fake driven ports, driving adapters against stub inbound ports, driven adapters against the real technology.
- The backend splits into one crate per bounded context, plus the app crate that holds the adapters and the infrastructure. Cargo then keeps the inner layers free of infrastructure crates.
- Domain boundaries are a design decision of their own. A feature names its context from the context map, or changes the map in the same PR.

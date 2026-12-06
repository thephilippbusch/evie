# 0002: Bounded contexts in the backend and the BFF

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

[ADR 0001](0001-clean-architecture.md) sets the layers of the backend and the BFF, but not how the domain splits within them.

evie's domain covers several areas that arrive in different milestones, such as households, events and accommodations. Each has its own vocabulary, rules and lifecycle, and some words mean different things in different areas: an invitation to a household is not an invitation to an event. Still, the areas depend on each other. Accommodations need an event's dates, and acting on someone's behalf needs their household.

The code needs a unit that code, tables and tests group around, a clear owner for each piece of data, and a defined way for one area to use another. These boundaries have to be written down, so that people and agents draw them the same way.

The options were one domain model for the whole app, split only by layer; modules per feature that import each other freely; and bounded contexts, each with its own model and language, that talk only through ports.

## Decision

The domain splits into bounded contexts. Code groups by bounded context first, then by the layers of ADR 0001.

- **One context, one model.** A context owns its language, its rules and its tables. It holds one or more domain entities; an entity alone doesn't make a context.
- **Where contexts live.** In the backend, each context is its own crate in `apps/backend/crates/<context>/`, holding its domain and application layers. Its adapters are a module of the backend app crate. In the BFF, each context is a folder in `src/server/`, cut by what the clients need rather than by the backend's contexts.
- **No imports between contexts.** A context that needs another declares a driven port. An adapter implements it through the other context's inbound port. Contexts refer to each other's entities by ID only, and never read each other's tables.
- **A small shared kernel.** IDs, the `Actor` for acting on someone's behalf, and time are shared by all contexts. The kernel holds types, never rules or use cases.
- **The context map and each context's `CONTEXT.md` are the source of truth.** [`docs/architecture/context-map.md`](../architecture/context-map.md) lists the contexts, what they own and their relations. A feature picks its context from the map, or changes the map in the same PR. Each context keeps its language in a `CONTEXT.md` next to its code: a short description that stays stable, and a glossary that grows with the features. [`docs/architecture/domain-boundaries.md`](../architecture/domain-boundaries.md) says how to draw, check, split and merge contexts. A change that moves tables between contexts, or reverses an earlier cut, gets its own ADR.
- **Checked.** The architecture check fails CI when a context crate depends on another context, or a BFF context imports another. Reviewers flag the boundary signals that the guideline lists.

## Consequences

Each context uses its words with one meaning, and each table and rule has one owner, so a change has an obvious home and a review covers less code. A context can change its model without breaking others as long as its inbound ports keep their contract. In the backend, Cargo enforces the boundaries, since a context crate can't use a crate it doesn't depend on.

The trade-offs accepted with it:

- **Boundaries drawn early.** Contexts are cut before most of their features exist, with little knowledge of the domain. A wrong cut is expensive to fix: it moves tables, migrates data and rewrites ports.
- **No transactions across contexts.** A change that must stay consistent in two contexts can't share one database transaction. It needs extra design, such as an outbox, and data that a context copies from another needs a rule for when the copy goes stale.
- **Glue between contexts.** A feature that spans contexts needs a driven port, an adapter and an inbound port, and a screen that shows several contexts composes them in the BFF instead of one join.

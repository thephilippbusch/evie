# 0002: Bounded contexts in the backend and the BFF

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

[ADR 0001](0001-clean-architecture.md) sets the layers of the backend and the BFF, but not how the domain splits within them.

evie's domain covers several areas that arrive in different milestones, such as households, events and accommodations. They differ in several ways:

- **Vocabulary.** Each area has its own words. Some words mean different things in different areas: an invitation to a household is not an invitation to an event.
- **Rules and lifecycle.** Each area has its own rules and lifecycle, and different roles change its data.
- **Dependencies.** Some areas need facts from others, such as event dates for accommodations, or a household for acting on someone's behalf.

Several questions follow:

- what the unit is that code, tables and tests group around;
- who owns which data;
- how one part of the domain uses another;
- where the boundaries are written down, so people and agents draw them the same way.

The options were:

- one domain model shared by the whole app, split only by layer;
- modules per feature, free to import each other;
- bounded contexts with their own model and language, which talk only through ports.

## Decision

The domain splits into bounded contexts. Code groups by bounded context first, then by the layers of ADR 0001.

- **One context, one model.** A context owns its language, its rules and its tables. It holds one or more domain entities; an entity alone doesn't make a context.
- **Where contexts live.** In the backend, each context is its own crate in `apps/backend/crates/<context>/`, holding its domain and application layers. Its adapters are a module of the backend app crate. In the BFF, each context is a folder in `src/server/`, cut by what the clients need rather than by the backend's contexts.
- **No imports between contexts.** A context that needs another declares a driven port. An adapter implements it through the other context's inbound port. Contexts refer to each other's entities by ID only, and never read each other's tables.
- **A small shared kernel.** IDs, the `Actor` for acting on someone's behalf, and time are shared by all contexts. The kernel holds types, never rules or use cases.
- **The context map is the source of truth.** [`docs/architecture/context-map.md`](../architecture/context-map.md) lists the contexts, their language and their relations. A feature picks its context from the map, or changes the map in the same PR. [`docs/architecture/domain-boundaries.md`](../architecture/domain-boundaries.md) says how to draw, check, split and merge contexts. A change that moves tables between contexts, or reverses an earlier cut, gets its own ADR.
- **Checked.** The architecture check fails CI when a context crate depends on another context, or a BFF context imports another. Reviewers flag the boundary signals that the guideline lists.

## Consequences

### Benefits

- **Clear language.** Each context uses its words with one meaning, and the context map documents them.
- **Clear ownership.** Each table and each rule belongs to one context, so a change has one obvious home.
- **Independent change.** A context changes its model without breaking others, as long as its inbound ports keep their contract.
- **Smaller reviews.** A feature mostly touches one context, so a review covers less code.
- **Compile-time boundaries.** In the backend, Cargo enforces the boundaries, because a context crate can't use a crate it doesn't depend on.
- **Room to grow.** A context could later move into its own service, because it already talks to others only through ports.

### Costs and risks

- **Boundaries drawn early.** Contexts are cut before most of their features exist, with little knowledge of the domain. A wrong cut is expensive to fix later: it moves tables, migrates data and rewrites ports.
- **Glue for cross-context features.** A feature that spans contexts needs a driven port in one context, an adapter in the app crate and an inbound port in the other. Chatty ports add calls and mapping code.
- **No shared transactions.** A change that must stay consistent across contexts can't use one database transaction across their repositories. It needs extra design, such as an outbox or eventual consistency.
- **Duplicated data.** Contexts copy data they need, such as a host location kept as a unit's address. Each copy needs a rule: a snapshot, or kept in sync.
- **Views across contexts need composing.** A screen that shows data from several contexts has to compose it in the BFF or through a dedicated query port, instead of one join.
- **Kernel creep.** Shared types attract shared logic, and the kernel can grow into a hidden context that everything depends on.
- **More crates.** Each context adds a crate, its `Cargo.toml`, workspace entries and wider moon tasks, and lengthens builds.
- **Judgement calls.** Whether a context is too coarse or too sparse is a matter of judgement, and the guideline's signals need people and agents to recognise them.

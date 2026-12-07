# Architecture Decision Records

An ADR records one decision that shapes how evie is built: the context, the decision and what follows from it. The rules in the root `AGENTS.md` link the ADR they come from.

## Index

| ADR                                | Decision                                                    | Status   |
| ---------------------------------- | ----------------------------------------------------------- | -------- |
| [0001](0001-clean-architecture.md) | A clean, hexagonal architecture for the backend and the BFF | Accepted |
| [0002](0002-bounded-contexts.md)   | Bounded contexts in the backend and the BFF                 | Accepted |

## Writing an ADR

1. Copy the format below into `docs/adr/<NNNN>-<slug>.md`, numbered after the last ADR.
2. Write it in the style of the `writing-style` skill.
3. Add it to the index above, and link it from the rules it explains.
4. Never rewrite an accepted ADR's decision. A new decision gets a new ADR, which sets the old one's status to `Superseded by <NNNN>`.

```md
# <NNNN>: <decision as a short phrase>

- **Status:** Proposed | Accepted | Superseded by <NNNN>
- **Date:** YYYY-MM-DD

## Context

What forces the decision: the problem, the constraints, the options.

## Decision

What we do, stated as rules.

## Consequences

What gets easier, what gets harder, and what follows for the code and the tooling.
```

# Domain boundaries

How to draw a bounded context, how to check one, and when to split or merge contexts. The current contexts are in the [context map](context-map.md); the terms are in the [glossary](glossary.md); the reasons are in [ADR 0002](../adr/0002-bounded-contexts.md).

## An entity is not a domain

A bounded context is defined by its language and its rules, not by its tables. It holds one or more domain entities. Each entity belongs to exactly one context.

- One entity can be a whole context, as long as it has rules of its own and a language no other context shares.
- Many entities belong in one context when the same rules and the same words tie them together, such as an event, its activities and its roles.
- Two contexts can talk about the same real thing in their own words and data. A host's location is profile data in `accounts`; `accommodations` keeps its own copy as the address of a place to sleep.

## Drawing a boundary

Put things in one context when they share most of these, and split them when they share few:

| Question             | Same context when …                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| **Language**         | each word means the same thing for all of them                                                   |
| **Rules**            | a rule checks several of them together, e.g. "an event needs an activity before it is published" |
| **Consistency**      | they must change in one transaction to stay valid                                                |
| **Lifecycle**        | they are created, changed and deleted together                                                   |
| **Who changes them** | the same roles change them, for the same reasons                                                 |
| **Change rate**      | features usually change them together                                                            |

Rules of thumb:

- Draw the boundary around the rules that must hold at once, not around the screens that show the data.
- Other contexts refer to an entity by its ID only. They never hold its object or read its table.
- A context owns its tables. No other context reads or writes them.

## Flag an inconsistent boundary

Flag it in the PR or the issue, with the evidence, when you see one of these:

| Signal                                                                                                                                          | Likely cause                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One word means two things inside one context ("invitation" for a household and an event), or its `CONTEXT.md` glossary needs two entries for it | two contexts share one                                                                        |
| A use case must change entities of two contexts in one transaction                                                                              | the rule that ties them sits on the wrong side, or they are one context                       |
| A context holds another context's entity, or reads its table                                                                                    | a missing port, or a missing ID reference                                                     |
| Two contexts call each other through ports (a cycle)                                                                                            | the boundary cuts through one context                                                         |
| A port between two contexts is chatty: many calls per use case, or it only forwards data                                                        | the data lives in the wrong context                                                           |
| A context copies another's data and has to keep it in sync on every change                                                                      | a copy where a reference was needed; an intended snapshot is fine, if the context map says so |
| The kernel grows rules or use cases                                                                                                             | a context in disguise                                                                         |

## Too coarse: split

A context is too coarse when:

- it holds clusters of entities that share no rule, and use cases touch one cluster or another, never both;
- its words need qualifiers to stay clear ("event invitation", "household invitation");
- different roles change different parts of it, for different reasons;
- most features touch only one part of it, and its crate or folder keeps growing.

Split it along the clusters. Each part gets its own language, tables and ports: split the `CONTEXT.md` with them, and change the context map in the same PR.

## Too sparse: merge

A context is too sparse when:

- it is plain storage around one entity, with no rules of its own;
- every feature that changes it also changes the same other context;
- its ports only forward data to one other context;
- it needs one transaction together with another context to stay valid.

Merge it into the context it always changes with, merge its `CONTEXT.md` glossary into that context's, and update the context map in the same PR.

## Changing the map

- A new context, a split, a merge or a move of an entity changes [context-map.md](context-map.md) in the same PR as the code.
- A new context gets a `CONTEXT.md` next to its code, from the [template](../templates/context.md): two or three sentences on what it covers, and the glossary of its words. A feature that brings a new word adds it to the glossary.
- A new BFF context also gets its override in the root `biome.json`, which keeps other contexts out of it (see [Enforcement](README.md#enforcement)).
- A change that moves tables between contexts, or reverses an earlier cut, also gets an ADR in `docs/adr/`.
- When in doubt, start in the existing context, and flag the signal you see. Splitting later is cheaper than merging two contexts that grew apart.

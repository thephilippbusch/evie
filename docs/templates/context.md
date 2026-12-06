# CONTEXT.md template

Every bounded context keeps its domain language in a `CONTEXT.md` next to its code: `apps/backend/crates/<context>/CONTEXT.md` in the backend, `apps/frontend/src/server/<context>/CONTEXT.md` in the BFF. The kernel is not a context and has none. [domain-boundaries.md](../architecture/domain-boundaries.md) says when to write, split or merge one.

The file holds the description and the glossary, nothing else. The description stays mostly stable; the glossary grows with every feature that brings a new term. Rules, use cases, relations and tables belong in the code and in the [context map](../architecture/context-map.md).

```md
# <context>

[2–3 sentences: which part of evie's domain this context covers and what it owns]

## Glossary

| Term     | Meaning                                                                                  |
| -------- | ---------------------------------------------------------------------------------------- |
| **term** | [what it means in this context; where another context uses the word differently, say so] |
```

For example, the `households` context:

```md
# households

People who live together form a household, and a member can act for the others. A household also holds managed profiles: people without an account, such as children, whom its members manage until the person claims the profile with an account of their own.

## Glossary

| Term                     | Meaning                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| **household**            | a group of people who live together and act for each other                                  |
| **member**               | a user who belongs to a household                                                           |
| **household invitation** | a member asks a user to join the household; not an invitation to an event, see `attendance` |
| **managed profile**      | a person without an account, managed by the household's members                             |
| **claim**                | a new account takes over a managed profile, with its history                                |
```

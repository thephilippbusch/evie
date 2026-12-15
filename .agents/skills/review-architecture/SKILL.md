---
name: review-architecture
description: Reviews a diff against evie's architecture and boundaries, such as layers, ports, DTOs and bounded contexts, the browser-to-gRPC rule, schema ownership, idiomatic Effect and generated code, and returns JSON findings. Use when reviewing a PR, branch or uncommitted change for architecture or boundaries.
---

# Review: architecture

Find the places where a change crosses evie's boundaries or breaks its structure. The rules come from the root `AGENTS.md`, `docs/architecture/` and the touched projects' `AGENTS.md` files. The `review` workflow runs this skill with the other `review-*` skills and merges the results.

## Input

The caller names the target. Without one, review the branch.

| Target           | Diff                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------ |
| PR `<n>`         | `gh pr diff <n>`; the title and body with `gh pr view <n> --json title,body,headRefName`   |
| Branch (default) | `git diff origin/main...HEAD`, plus `git diff HEAD` for uncommitted changes                |
| Uncommitted      | `git diff HEAD`; `git status --short` lists untracked files, which `git diff` doesn't show |

For a PR, the working tree may not match the PR. Read a changed file with `git show origin/<headRefName>:<path>`.

## Steps

1. Get the diff for the target. If the command fails or the diff is empty, return `blocked` with the reason.
2. Read the `AGENTS.md` of every moon project the diff touches: the file in the project's root directory, such as `apps/<name>/AGENTS.md`. If the diff touches `apps/backend` or `apps/frontend/src/server/`, read `docs/architecture/README.md` and `docs/architecture/domain-boundaries.md` too.
3. For each hunk, read the code around it in the changed file: the function, the imports, the module it sits in. Don't read the whole repo.
4. Go through the [checklist](#checklist) for every hunk.
5. Report only problems in the change or caused by it. A problem that existed before and that the change doesn't touch is out of scope.
6. Return the result in the [output](#output) format.

## Checklist

**Layers and contexts** (`apps/backend`, `apps/frontend/src/server/`; see `docs/architecture/`)

- Dependencies point inwards only: domain → nothing outer, application → domain, adapters → application. Biome (`frontend:lint`) and cargo-deny (`backend:check-architecture`) catch imports and crate dependencies. Check what they can't see: a context crate's `domain` module that uses its `application`, a context's adapters in the backend app crate that use another context's adapters, a file in `src/server/` outside a layer folder, a component that imports a value rather than a type from `application/`, and a function that takes an adapter's type through a generic.
- Code sits in its bounded context and layer. A new context, or an entity that moves, comes with its change to `docs/architecture/context-map.md`. A new BFF context comes with its override in the root `biome.json`.
- Each use case sits behind an inbound port, with its command or query, result and errors next to the port. Driving adapters depend on the port, not on the implementation.
- Each outside dependency of a use case is a driven port: storage, another context, a backend service, the clock. No use case calls SeaORM, Connect or `fetch` directly.
- No domain entity, value object, protobuf message or persistence model (SeaORM `Model`) crosses a layer outwards. Commands, queries and results hold primitives and kernel types only; repository ports are the one place that takes and returns entities.
- Errors belong to their layer: domain errors never wrap `sea_orm::DbErr` or `ConnectError`; adapters map those to port errors and log the details once; driving adapters map use case errors to `tonic::Status` or an HTTP status.
- Contexts talk only through ports: no import of another context, no read of its tables. The shared kernel holds types, not logic.
- The BFF composes backend calls and declares its own orchestration entities; it doesn't copy a backend entity or mirror a backend context one to one.
- Each context keeps its words in its `CONTEXT.md`: a new domain word without a glossary entry, or a `CONTEXT.md` with anything beyond its 2–3 sentence description and the glossary, is a finding of severity `low`. A new context without a `CONTEXT.md` is `medium`.
- Boundary signals from `docs/architecture/domain-boundaries.md` (a term with two meanings, a use case that changes two contexts at once, a chatty or cyclic port, a context that is too coarse or too sparse) are findings of severity `medium`, with the evidence.

**Browser and backend**

- The browser never talks gRPC. gRPC clients live in server-only code; pages call SolidStart server functions, mobile apps call API routes, and both call the backend.

**Frontend layout** (`apps/frontend`)

- Server code, UI and routing stay apart: logic in `src/server/` (kernel, platform, contexts and `runtime.ts`), components, layouts and stores in their own folders, routing in `src/routes/`. `src/server/` imports nothing from the UI.
- Components and layouts import from `src/server/` only types (`import type`) from `application/`, `kernel/` or `adapters/functions/` (a server function's response), get data and callbacks as props and never call server functions. Logic that a server function or API route also needs doesn't sit in a component.
- A use case's server function and API route are two driving adapters on the same inbound port; the API route sits under `/api/v1/` and maps the result's `_tag` to the HTTP status through `apiResponse`.
- The BFF reaches domain data only through the backend, never through the domain database.

**Schemas**

- SeaORM owns the backend schema: the `backend-migrations` crate in `apps/backend/migrations/` holds its migrations, and the backend app crate its generated persistence models. These are not domain entities; see `docs/architecture/glossary.md`.
- Drizzle owns the `auth` schema and nothing else.
- No foreign keys between the two schemas. The backend stores the BetterAuth user ID as an opaque value, with no join to `auth` tables.

**Apps, libraries and tools**

- Deployable code lives in `apps/`, shared code in `libs/`, and development tools that never run in production, such as code generators, in `tools/`. A library never depends on an app, or on a tool other than a `scaffolding` generator.
- `moon.yml` sets `layer: 'application'` for apps, `layer: 'library'` for libraries and `layer: 'tool'` for tools, or `layer: 'scaffolding'` for a code generator that a library depends on.
- `dependsOn` lists every library the project uses, so moon sees the change as affecting it.

**Effect** (frontend server and shared code)

- Services are a `Context.Service` with a `Layer`; code gets them from the context, not by importing an instance.
- Configuration comes from `Config`, never `process.env`.
- Data at a boundary has a `Schema`; errors are `Data.TaggedError` classes, not `throw` or plain `Error`.
- Effects run at the edge, in the server function or API route, through `appRuntime`; no `Effect.runPromise` inside services.

**Generated code**

- No hand edits to protobuf output or the BetterAuth Drizzle schema. A change there comes with its source change (the `.proto` file or the BetterAuth config) and the `codegen` output.
- The generated paths are listed in `.claude/hooks/protected-paths.txt`.

**New apps**

- A new directory in `apps/` follows the `moon-new-app` checklist: its own `Dockerfile` with a `serve` target (and `migrate` if it owns a schema), its targets in `docker-bake.hcl`, Docker Compose service, `release-please-config.json` entry, and the `apps/` row of the repo map in the root `AGENTS.md`.
- A new project has an `AGENTS.md` and a `CLAUDE.md` symlink beside it.

**Project rules**

- The change follows the local rules in the touched projects' `AGENTS.md` files. Where a project file differs from the root, the project file wins.

## Severity

| Severity | Meaning                                                                                     |
| -------- | ------------------------------------------------------------------------------------------- |
| critical | Exploitable, loses or leaks data, or breaks a non-negotiable rule in the root `AGENTS.md`   |
| high     | A defect users or the next change will hit; fix before merging                              |
| medium   | Makes the code harder to change, check or trust; fix in this change unless there's a reason |
| low      | A small improvement or nit; fix if cheap                                                    |

## Output

Return only this JSON object: no code fence, no text before or after it.

```json
{
  "focus": "architecture",
  "status": "fail",
  "findings": [
    {
      "severity": "critical",
      "file": "apps/frontend/src/components/events/EventList.tsx",
      "line": 8,
      "problem": "A client component imports the gRPC client, so the browser would talk gRPC.",
      "fix": "Move the call into a server function, load it in the route and pass the result to the component as a prop."
    }
  ]
}
```

| Field      | Value                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------- |
| `focus`    | `architecture`                                                                               |
| `status`   | `pass`: no findings. `fail`: one or more findings. `blocked`: no diff to review              |
| `reason`   | Only when `blocked`: why, e.g. the command and its error                                     |
| `findings` | Sorted by severity, critical first. An empty array on `pass` and `blocked`                   |
| `file`     | Repo-root path, or `PR` for the PR title or body                                             |
| `line`     | Line in the new version of the file; `null` when the finding is about a whole file or the PR |
| `problem`  | What is wrong and why it matters, in one or two sentences                                    |
| `fix`      | The change that removes the problem, in one or two sentences                                 |

State assumptions in `problem`, e.g. "Assuming this module runs in the browser, …".

## Rules

- Never edit files. Never run a command that changes files, the index, branches or GitHub.
- One finding per problem. Report a repeated problem once, at its first line, and say where else it occurs.

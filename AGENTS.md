# evie

evie is a web app for private "family & friends" events. An event holds one or more activities, hosts offer places to sleep, and attendees book into them.
Work is tracked in [GitHub milestones](https://github.com/thephilippbusch/evie/milestones), one per version, and their issues. Read the issue and its milestone before you start.

> Early setup: anything marked _planned_ doesn't exist yet.

## Repo map

| Path                 | Contents                                                                                                                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/`              | Deployable apps, each with its own `Dockerfile` for an app image (`serve`) and a migrate image (`migrate`) for the schema it owns: [`frontend`](apps/frontend/AGENTS.md) (SolidStart + BFF, Drizzle migrations of `auth`), [`backend`](apps/backend/AGENTS.md) (Rust gRPC, SeaORM migrations of the backend schema) |
| `libs/`              | Libraries for apps, never deployed: [`proto`](libs/proto/AGENTS.md) (protobuf definitions and generated code), [`ui`](libs/ui/AGENTS.md) (components on Kobalte and design tokens); shared crates and packages (_planned_)                                                                                          |
| `tools/`             | Development tools for apps and libraries, such as code generators; never deployed or used in production: [`proto-codegen`](tools/proto-codegen/AGENTS.md) (generates the code in `libs/proto`), [`entity-codegen`](tools/entity-codegen/AGENTS.md) (generates the backend's SeaORM entities)                        |
| `docs/adr/`          | Architecture Decision Records: the reasons behind the rules below                                                                                                                                                                                                                                                   |
| `docs/architecture/` | The [architecture](docs/architecture/README.md): layers, glossary, domain boundaries and the context map                                                                                                                                                                                                            |
| `docs/templates/`    | GitHub [issue](docs/templates/github-issue.md) and [milestone](docs/templates/github-milestone.md) templates, and the [`CONTEXT.md`](docs/templates/context.md) of a bounded context                                                                                                                                |
| `.agents/skills/`    | Agent Skills shared by every agent; `.claude/skills` is a symlink to it                                                                                                                                                                                                                                             |
| `.claude/agents/`    | Claude Code subagents                                                                                                                                                                                                                                                                                               |
| `.moon/`             | moon workspace config, and the `app` and `library` templates for new projects in `.moon/templates/`. The root [`moon.yml`](moon.yml) is the `root` project, for repo-wide tasks                                                                                                                                     |
| `scripts/`           | Scripts run by `root` tasks and hooks, such as the commit hooks and the Claude Code guardrails: bash, with TypeScript run by bun for complex logic                                                                                                                                                                  |
| `biome/`             | GritQL plugins for Biome, registered in the root `biome.json`, that check the BFF's imports against the [architecture](docs/architecture/README.md#enforcement)                                                                                                                                                     |
| `compose.yaml`       | The local stack, built from each app's `Dockerfile`; `docker-bake.hcl` groups the images per app and adds the CI layer cache                                                                                                                                                                                        |

Every moon project has its own `AGENTS.md` (with a `CLAUDE.md` symlink) covering its purpose, structure, commands and local rules.
Read it before you change that project. Where it differs from this file, the project file wins.

## Stack

- **Frontend:** SolidStart + evie's own component library on Kobalte (`libs/ui`), written in idiomatic Effect. The SolidStart server is the BFF; it also serves the JSON API for the mobile apps under `/api/v1/`.
- **Backend:** Rust, Tokio, Tonic (gRPC), SeaORM.
- **Database:** PostgreSQL.
- **Auth:** BetterAuth in the BFF, persisted through Drizzle.

## Toolchain and commands

proto pins the tool versions; moon is the entry point for every task. Prefer `moon run` over calling bun or cargo directly, so caching and task dependencies apply.

```sh
proto trust && proto install      # install the pinned toolchain (moon, dprint, bun, rust, …)
moon query projects               # list projects
moon query projects --affected    # projects touched by your changes
moon run <project>:<task>         # one task in one project, e.g. moon run backend:test
moon run :<task>                  # a task in every project that has it, e.g. moon run :lint
moon check --all                  # build, lint, type-check and test every project
moon ci                           # the affected tasks, as CI runs them
moon run backend:check-architecture  # crate dependencies against docs/architecture (BFF imports: Biome, in lint)
docker compose --profile '*' up   # local stack: PostgreSQL, Mailpit, backend, frontend
```

Standard tasks: `build`, `lint`, `check`, `typecheck`, `format`, `test`, `codegen`, `migrate`. Rust and TypeScript projects inherit theirs from `.moon/tasks/rust.yml` and `.moon/tasks/typescript.yml`. Apps also inherit `docker/build` and `docker/up` from `.moon/tasks/docker.yml`, which build and start the app's compose profile; CI builds the images of the affected apps. `lint` only lints. `check` runs every static check without writing: `lint`, the type check (`typecheck` for TypeScript; clippy for Rust) and the formatting (rustfmt, Biome). It never builds or runs tests. The `check` task is not the `moon check` command, which runs every build and test task, `check` included.
Git hooks install themselves on the first `moon run` in a checkout, or with `moon sync hooks`. `pre-commit` formats the staged Markdown, JSON and YAML files with dprint and stages the result, except the files release-please writes; `commit-msg` rejects messages that aren't Conventional Commits.
Add dependencies with the native tool inside the project: `bun add <pkg>` or `cargo add <crate>`.
Releases: a `feat`, `fix`, `perf` or `revert` squash commit on `main` makes release-please open or update the release PR; merging it tags `vX.Y.Z`, writes `CHANGELOG.md` and creates the GitHub release.
Agents can also query moon over MCP: [`.mcp.json`](.mcp.json) registers `moon mcp` for Claude Code, and `.claude/settings.json` allows its read-only tools.

- `get_projects`, `get_project`, `get_tasks`, `get_task`: the project and task graph.
- `get_changed_files`: changed files; pass `remote: false` for uncommitted changes. A file belongs to the project with the deepest `source` that contains it; those projects are the affected ones.
- `get_templates`, `get_template`: code generator templates. `generate`, `sync_projects` and `sync_workspace` write files, so they ask first.
- Not registered for OpenCode and Codex yet: moon 2.6 speaks only the stateless MCP `2026-07-28` protocol. OpenCode 2.2 can't connect to it; Codex is untested.

## Rules

Non-negotiable. Each rule will link to its ADR once it exists.

- Every user-facing text exists in German and English.
- The browser never talks gRPC; SolidStart server functions call the backend.
- SeaORM owns the backend schema (`public`), Drizzle owns the `auth` schema. No foreign keys between them; the backend stores the BetterAuth user ID as an opaque value.
- `drizzle-kit push` runs in local dev only. Everywhere else, generate and review migrations and apply them with `moon run :migrate`.
- The backend and the BFF follow a clean, hexagonal architecture: bounded contexts first, then domain, application, adapters and infrastructure, with dependencies pointing inwards only, every use case behind an inbound port and DTOs at every boundary. The frontend UI is exempt. See [ADR 0001](docs/adr/0001-clean-architecture.md), [ADR 0002](docs/adr/0002-bounded-contexts.md) and [`docs/architecture/`](docs/architecture/README.md).
- Frontend server and shared code is idiomatic Effect 4: `Context.Service` + `Layer`, `Config`, `Schema`, `Data.TaggedError`.
- Never hand-edit generated code (protobuf output, the BetterAuth Drizzle schema). Change the source and run `codegen`.
- Never edit `CHANGELOG.md` or the release manifest; release-please owns them.
- Never push to `main` or force-push. Work on a branch and open a PR.
- Never read `.env` files or other secrets.
- Claude Code enforces the rules above with permissions in `.claude/settings.json` and the [`scripts/pre-tool-use.ts`](scripts/pre-tool-use.ts) hook; list new generated or release-owned paths in [`protected-paths.txt`](.claude/hooks/protected-paths.txt).
- PR titles are Conventional Commits, checked in CI. PRs are squash-merged, and the commit takes the PR title and description. Before v1, PR titles use a type that doesn't release (`chore`, `ci`, `docs`, `ai`, …); only the PR that closes the last issue of a milestone is a `feat`.
- From v0.5 on, participation features support acting for household members and managed profiles, and record who acted.
- New apps are added with the `moon-new-app` skill, which registers them for releases and image builds.
- Repository scripts, such as a hook or a repo-wide check, go in `scripts/`. Write them in bash with common CLI tools such as `jq`, and in TypeScript run by bun where the logic needs a real language. Never add another runtime, such as Python or uv. Only scripts in a skill's `scripts/` folder stay portable.
- A change that adds or changes a workflow updates the matching `AGENTS.md` and skills.

## Workflow

| Step         | What to do                                                  | Skill                                                                                                                                                     |
| ------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Plan      | Read the issue and its milestone; plan by kind of work      | `plan`                                                                                                                                                    |
| 2. Branch    | Branch off `main`                                           | `branch`                                                                                                                                                  |
| 3. Implement | Follow the project's `AGENTS.md` and the conventions skills | `clean-architecture`, `rust-conventions`, `typescript-conventions`, `grpc-e2e`, `seaorm-migration`, `drizzle-migration`, `effect-service`, `ui-component` |
| 4. Verify    | Format, lint and test the affected projects                 | `verify`                                                                                                                                                  |
| 5. Commit    | Small commits with Conventional Commit messages             | `commit`, `conventional-commits`                                                                                                                          |
| 6. PR        | Conventional Commit title, link the issue                   | `pull-request`                                                                                                                                            |
| 7. Review    | Run the focus reviewers and address the findings            | `review`                                                                                                                                                  |

`ship-changes` chains steps 4–6. `check-milestone` shows what is still missing in a milestone.

## Skills

In `.agents/skills/`, following the [Agent Skills spec](https://agentskills.io/specification). Claude Code reads them through the `.claude/skills` symlink; OpenCode and Codex read `.agents/skills/` directly. Add skills only in `.agents/skills/`, never in `.claude/skills/` or `.opencode/skills/`.
Check skills, subagents and every `AGENTS.md` with `moon run root:validate-agent-files`; CI runs it on every PR.
_Building blocks_ do one task and are reused by other skills; _workflows_ chain them.

- **Git & delivery:** [`conventional-commits`](.agents/skills/conventional-commits/SKILL.md), [`branch`](.agents/skills/branch/SKILL.md), [`commit`](.agents/skills/commit/SKILL.md), [`pull-request`](.agents/skills/pull-request/SKILL.md) · workflow [`ship-changes`](.agents/skills/ship-changes/SKILL.md)
- **Issues & milestones:** [`issue`](.agents/skills/issue/SKILL.md), [`check-milestone`](.agents/skills/check-milestone/SKILL.md)
- **moon:** [`moon-query`](.agents/skills/moon-query/SKILL.md), [`moon-run`](.agents/skills/moon-run/SKILL.md), [`moon-new-library`](.agents/skills/moon-new-library/SKILL.md), [`moon-new-app`](.agents/skills/moon-new-app/SKILL.md), [`moon-add-task`](.agents/skills/moon-add-task/SKILL.md)
- **Quality:** [`verify`](.agents/skills/verify/SKILL.md), [`writing-style`](.agents/skills/writing-style/SKILL.md), [`i18n-text`](.agents/skills/i18n-text/SKILL.md), [`rust-conventions`](.agents/skills/rust-conventions/SKILL.md), [`typescript-conventions`](.agents/skills/typescript-conventions/SKILL.md)
- **Planning:** [`plan`](.agents/skills/plan/SKILL.md)
- **Stack:** [`clean-architecture`](.agents/skills/clean-architecture/SKILL.md), [`seaorm-migration`](.agents/skills/seaorm-migration/SKILL.md), [`drizzle-migration`](.agents/skills/drizzle-migration/SKILL.md), [`effect-service`](.agents/skills/effect-service/SKILL.md), [`ui-component`](.agents/skills/ui-component/SKILL.md) · workflow [`grpc-e2e`](.agents/skills/grpc-e2e/SKILL.md)
- **Investigation:** [`debug`](.agents/skills/debug/SKILL.md), [`benchmark`](.agents/skills/benchmark/SKILL.md)
- **Review:** [`review-security`](.agents/skills/review-security/SKILL.md), [`review-architecture`](.agents/skills/review-architecture/SKILL.md), [`review-code-quality`](.agents/skills/review-code-quality/SKILL.md), [`review-tests`](.agents/skills/review-tests/SKILL.md), [`review-project-rules`](.agents/skills/review-project-rules/SKILL.md) · workflow [`review`](.agents/skills/review/SKILL.md)
- **Meta:** [`authoring-skills`](.agents/skills/authoring-skills/SKILL.md)

## Subagents

In `.claude/agents/`. Thin wrappers that preload skills and restrict tools; they run non-interactively with structured output.

- **Reviewers:** one read-only reviewer per review focus, run in parallel by `review`: [`reviewer-security`](.claude/agents/reviewer-security.md), [`reviewer-architecture`](.claude/agents/reviewer-architecture.md), [`reviewer-code-quality`](.claude/agents/reviewer-code-quality.md), [`reviewer-tests`](.claude/agents/reviewer-tests.md), [`reviewer-project-rules`](.claude/agents/reviewer-project-rules.md)
- **Verifier:** [`verifier`](.claude/agents/verifier.md) runs the affected checks in the background and reports only failures
- **Milestone auditor:** [`milestone-auditor`](.claude/agents/milestone-auditor.md) runs [`check-milestone`](.agents/skills/check-milestone/SKILL.md) against a GitHub milestone and lists the gaps
- **Implementer:** [`implementer`](.claude/agents/implementer.md) works in its own git worktree with `commit` and `verify`, for parallel independent tasks

## Editing this file

Keep it under 200 lines and link to details instead of repeating them. Project-specific notes go in that project's `AGENTS.md`. Conventions for skills, subagents and `AGENTS.md` files live in [`authoring-skills`](.agents/skills/authoring-skills/SKILL.md).

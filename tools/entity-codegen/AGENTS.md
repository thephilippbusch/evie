# entity-codegen

## Purpose

A development tool that generates the backend's SeaORM entities in [`apps/backend/src/entities/`](../../apps/backend/AGENTS.md) from the backend migrations in `apps/backend/migrations/`. It never runs in production.
`sea-orm-cli generate entity` reads a live database, not the migration files. So the tool starts an empty PostgreSQL with testcontainers, applies `Migrator::up` and runs the generator of the `sea-orm-cli` crate, pinned in `Cargo.toml` to the `sea-orm` version, on the resulting schema. Docker must run.
Its moon layer is `tool`; the backend lists it in `dependsOn`, so a change here affects the backend.
It is the one tool that depends on an app's code: a Cargo path dependency on `apps/backend/migrations`, because the backend owns its migrations. moon doesn't see that edge, and a `dependsOn` on the backend would be a cycle, so the `sources` file group in `moon.yml` lists the migrations instead; a migration change still affects this tool.

## Structure

| Path          | Contents                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `src/main.rs` | The generator: `entity-codegen <out dir>` clears `<out dir>` and writes one entity per table, `mod.rs` and `prelude.rs` |
| `Cargo.toml`  | Crate manifest; version and edition come from the workspace                                                             |

## Commands

The tasks come from [`.moon/tasks/rust.yml`](../../.moon/tasks/rust.yml). To generate the entities, use the tasks in `apps/backend`: `moon run backend:codegen` writes `src/entities/`, and `moon run backend:check-codegen` compares it with fresh output.

| Command                          | What it does                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------- |
| `moon run entity-codegen:build`  | Compile the tool                                                                  |
| `moon run entity-codegen:lint`   | Lint with clippy                                                                  |
| `moon run entity-codegen:check`  | Run `lint` (clippy also checks the types), then check the formatting with rustfmt |
| `moon run entity-codegen:test`   | Run the tests                                                                     |
| `moon run entity-codegen:format` | Format the crate with rustfmt                                                     |

## Local rules

- Follow the `rust-conventions` skill.
- Run it from the repository root, and only through the `backend` tasks.
- Keep the PostgreSQL tag equal to the one in `apps/backend/migrations/tests/migrate.rs`.
- Keep the output deterministic: the same migrations must give byte-identical files, or `check-codegen` fails. The tool passes every option that changes the output, such as the schema, and formats the files with the workspace's edition.
- After a change here, run `moon run backend:codegen` and commit any change in `apps/backend/src/entities/` with it.

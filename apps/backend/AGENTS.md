# backend

## Purpose

evie's Rust gRPC backend. It owns the domain data; the frontend server calls it, and the browser never does.
It serves evie's API, defined in [`proto`](../../libs/proto/AGENTS.md) and used through the `evie-proto` crate. For now that is `evie.ping.v1.PingService`, which returns the backend's version.
It also serves the standard gRPC health service (`grpc.health.v1`). The server-wide status (service `""`) is `SERVING` while PostgreSQL answers a ping and `NOT_SERVING` otherwise; it starts as `NOT_SERVING` and is checked every 5 seconds.
The backend starts without a database and never migrates. The [`domain-migrations`](../../libs/domain-migrations/AGENTS.md) crate owns the domain schema. It is in the backend's `dependsOn`, since the backend image ships the migrations as its `migrate` target; the first SeaORM entities also add it to `Cargo.toml` as a dev dependency, for the integration tests.

## Structure

| Path                  | Contents                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/main.rs`         | Startup and wiring only: config, logging, signals                                                                                                |
| `src/lib.rs`          | The crate's modules and public API, so integration tests can use it                                                                              |
| `src/config.rs`       | `Config`, read from the environment variables below                                                                                              |
| `src/telemetry.rs`    | Structured logging with `tracing`                                                                                                                |
| `src/db.rs`           | The SeaORM connection pool, which connects on first use                                                                                          |
| `src/health.rs`       | Pings the database and sets the health status                                                                                                    |
| `src/grpc.rs`         | The Tonic server, graceful shutdown, and the composition root that builds adapters, use cases and handlers                                       |
| `src/entities/`       | The SeaORM entities, generated from the domain migrations by `codegen`; committed, never edited by hand                                          |
| `src/system/grpc.rs`  | `PingApi`, the gRPC adapter of the `system` context's ping use case                                                                              |
| `src/<context>/`      | The adapters of one bounded context: `grpc.rs` (driving), `persistence.rs` and adapters to other contexts (driven)                               |
| `crates/core/`        | `backend-core`, the shared kernel: IDs, `Actor`, time; empty until a context needs a shared type                                                 |
| `crates/deny.toml`    | The cargo-deny bans for the crates in `crates/`: no infrastructure crate                                                                         |
| `crates/system/`      | `backend-system`, the `system` context: the ping use case behind its inbound port                                                                |
| `crates/<context>/`   | `backend-<context>`, one bounded context: its `CONTEXT.md`, and its `domain` and `application` layers, free of infrastructure crates, like tonic |
| `tests/health.rs`     | Health checks with a reachable and an unreachable database                                                                                       |
| `tests/ping.rs`       | The ping RPC returns the backend's version                                                                                                       |
| `tests/common/mod.rs` | Test helpers: a PostgreSQL container and a server on a free port                                                                                 |
| `Cargo.toml`          | Crate manifest; version and edition come from the workspace                                                                                      |

The workspace files live at the repository root: `Cargo.toml`, `Cargo.lock` and `rust-toolchain.toml`.
The layers and contexts follow [`docs/architecture/`](../../docs/architecture/README.md): the context crates hold the domain and application layers, and this crate the adapters and the infrastructure.

## Configuration

| Variable       | Default           | Meaning                                                                                                        |
| -------------- | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | required          | PostgreSQL URL as `evie_backend`, e.g. `postgres://evie_backend:evie_backend@127.0.0.1:5432/evie` in local dev |
| `GRPC_ADDR`    | `127.0.0.1:50051` | Address the gRPC server listens on; containers set `0.0.0.0:50051`                                             |
| `LOG_FORMAT`   | `json`            | `json` for one object per line, `pretty` for local reading                                                     |
| `RUST_LOG`     | `info`            | Log filter, e.g. `backend=debug,info`; an invalid one stops the start                                          |

## Commands

The tasks come from [`.moon/tasks/rust.yml`](../../.moon/tasks/rust.yml), shared by every Rust crate, and `docker/build` and `docker/up` from [`.moon/tasks/docker.yml`](../../.moon/tasks/docker.yml), shared by every app. [`moon.yml`](moon.yml) runs `build`, `lint`, `check`, `test` and `format` for every `backend*` crate: this one and those in `crates/`.

| Command                               | What it does                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `moon run backend:build`              | Compile the backend crates                                                                                 |
| `moon run backend:lint`               | Lint with clippy                                                                                           |
| `moon run backend:check`              | Run `lint` (clippy checks the types too), `check-architecture` and `check-codegen`, then the rustfmt check |
| `moon run backend:check-architecture` | Check the crates in `crates/` with cargo-deny: no infrastructure crate, no other context                   |
| `moon run backend:codegen`            | Regenerate `src/entities/` from the migrations with `tools/entity-codegen`; Docker must run                |
| `moon run backend:check-codegen`      | Fail when `src/entities/` differs from what `codegen` writes; writes nothing                               |
| `moon run backend:test`               | Run the unit and integration tests; Docker must run for the PostgreSQL container                           |
| `moon run backend:format`             | Format the backend crates with rustfmt                                                                     |
| `moon run backend:docker/build`       | Build the `backend` and `migrate` Docker images                                                            |
| `moon run backend:docker/up`          | Start PostgreSQL, Mailpit, the migrations and the backend in Docker                                        |

## Local rules

- Put code in its bounded context and layer with the `clean-architecture` skill; `moon run backend:check-architecture` checks the crates' dependencies with cargo-deny; it is part of `backend:check`. Follow the `rust-conventions` skill for style.
- Add or change an RPC end to end with the `grpc-e2e` skill.
- Never edit `src/entities/`. Change the schema with a migration and the `seaorm-migration` skill, then run `moon run backend:codegen`; `check-codegen` fails on stale or hand-edited entities.
- Run the backend locally with `cargo run` in `apps/backend/`, with `DATABASE_URL` set. Apply the migrations first with `moon run :migrate`, with `AUTH_DATABASE_URL` set too.
- Or run it in Docker with `moon run backend:docker/up`, or the whole stack with `docker compose --profile '*' up` at the repository root. The `migrate` service applies the migrations, then the backend starts on the stack's network only, with no host port.
- The root `Dockerfile` builds the images: the `backend` target for the backend and `migrate` for the one-shot migrations, both in the `backend` profile of `compose.yaml` and the `backend` group of `docker-bake.hcl`: `docker buildx bake backend` builds both. They are built from a moon scaffold: keep `dependsOn` in `moon.yml` complete, since `moon docker scaffold` copies only the sources of the backend and its `dependsOn`.
- Integration tests start PostgreSQL with `testcontainers`. Use the same image tag as `libs/domain-migrations/tests/migrate.rs`.
- Add crates with `cargo add <crate>` inside `apps/backend/`. Commit `Cargo.lock`, since every task runs with `--locked`.

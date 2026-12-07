# The backend entity

The backend reads and writes a table through a SeaORM entity: a persistence model, not a domain entity (see `docs/architecture/glossary.md`). Entities will be generated from the migrations by a `codegen` task, never written by hand; #127 adds that task and fills in this reference. Until #127 lands, a change that needs a backend entity waits for it.

What holds however the entity is made:

## First table the backend uses

Once, the first time the backend touches a domain table:

1. Turn on the column types the backend needs, e.g. in `apps/backend/`: `cargo add sea-orm --features with-uuid,with-chrono` and `cargo add uuid --features v4`.
2. Add the migrations as a dev dependency, so integration tests can migrate their database: `cargo add --dev --path ../../libs/domain-migrations`. The backend itself never migrates.
3. Update the sentence about `domain-migrations` under Purpose in `apps/backend/AGENTS.md`, so it names the dev dependency.
4. Commit `Cargo.lock` with the change.

## Using it

- Entities live in the backend app crate, never in a context crate: context crates don't depend on SeaORM.
- Only the driven adapter of the context that owns the table uses its entity, such as the repository in `apps/backend/src/<context>/persistence.rs`. Other contexts go through that context's inbound ports, and never read its tables.
- The repository holds the `DatabaseConnection`, implements the context's repository port and maps between the entity's `Model` and the domain entity. The `Model` never leaves the adapter.
- The repository turns `sea_orm::DbErr` into the port's error, such as `Unavailable`, and logs it there. Domain and use case errors never wrap `DbErr`. The `clean-architecture` skill shows the repository.
- Integration tests that read or write domain tables apply `Migrator::up` to their container before the test. The first such test adds `start_migrated_postgres()` next to `start_postgres` in `apps/backend/tests/common/mod.rs`: it starts PostgreSQL, applies every migration and returns the container and URL; every later test reuses it.

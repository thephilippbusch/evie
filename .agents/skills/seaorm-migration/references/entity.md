# The backend entity

The backend reads and writes a table through a SeaORM entity: a persistence model, not a domain entity (see `docs/architecture/glossary.md`). The entities in `apps/backend/src/entities/` are generated from the migrations; never write or edit them by hand.

## Generate the entities

After every migration change:

1. Run `moon run backend:codegen`. Docker must run: the `entity-codegen` tool in `tools/` starts an empty PostgreSQL, applies every migration and runs `sea-orm-cli generate entity` on the result. It rewrites `apps/backend/src/entities/`: one `<table>.rs` per table, `mod.rs` and `prelude.rs`.
2. Commit the output with the migration.
3. Check it with `moon run backend:check-codegen`. CI runs it as part of `backend:check` and fails when the committed entities differ from fresh output.

The entities are protected from hand edits. A change to an entity is a change to the migration: add a migration, then generate again.

## First table the backend uses

Once, the first time the backend reads or writes a table:

1. Turn on the column types the backend needs, e.g. in `apps/backend/`: `cargo add sea-orm --features with-uuid,with-chrono` and `cargo add uuid --features v4`. Without them, the generated entity of a `uuid` or `timestamptz` column doesn't compile.
2. Add the migrations as a dev dependency, so integration tests can migrate their database: in `apps/backend/`, `cargo add --dev --path migrations`. The backend itself never migrates.
3. Update the sentence about the `backend-migrations` dev dependency under Purpose in `apps/backend/AGENTS.md`, so it says the backend has it.
4. Commit `Cargo.lock` with the change.

## Using it

- Entities live in the backend app crate, never in a context crate: context crates don't depend on SeaORM.
- Only the driven adapter of the context that owns the table uses its entity, such as the repository in `apps/backend/src/<context>/persistence.rs`, through `crate::entities::<table>`. Other contexts go through that context's inbound ports, and never read its tables.
- The repository holds the `DatabaseConnection`, implements the context's repository port and maps between the entity's `Model` and the domain entity. The `Model` never leaves the adapter.
- Keep custom logic in the domain and the repository, never in `ActiveModelBehavior`: regeneration overwrites the entity files.
- The repository turns `sea_orm::DbErr` into the port's error, such as `Unavailable`, and logs it there. Domain and use case errors never wrap `DbErr`. The `clean-architecture` skill shows the repository.
- Integration tests that read or write backend tables apply `Migrator::up` to their container before the test. The first such test adds `start_migrated_postgres()` next to `start_postgres` in `apps/backend/tests/common/mod.rs`: it starts PostgreSQL, applies every migration and returns the container and URL; every later test reuses it.

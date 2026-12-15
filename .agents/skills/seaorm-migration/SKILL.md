---
name: seaorm-migration
description: Adds a SeaORM migration to evie's backend schema in apps/backend/migrations, with a working down and its tests, regenerates the backend's SeaORM entities and prepares the backend to read the table. Use when adding or changing a backend table, column, index or enum, or when asked to write, apply or roll back a database migration or generate the entities.
---

# SeaORM migration

The `backend-migrations` crate in `apps/backend/migrations/` owns the backend schema (`public`); the backend never migrates on start. Read `apps/backend/AGENTS.md` first.
Not for the `auth` schema: Drizzle in the frontend owns it.

| Read                                               | When you                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| [references/migration.md](references/migration.md) | write the migration file: create, alter, index, enum, `down`       |
| [references/testing.md](references/testing.md)     | extend `migrations/tests/migrate.rs`                               |
| [references/entity.md](references/entity.md)       | generate the entities and read or write the table from the backend |

## Steps

1. Name the migration `m<YYYYMMDD>_<HHMMSS>_<change>`, with the current UTC time from `date -u +%Y%m%d_%H%M%S`. `<change>` is snake_case and starts with a verb: `create_place`, `add_place_capacity`.
2. Create `apps/backend/migrations/src/<name>.rs` with one `Migration`: `up` makes the change, `down` undoes it. Write it by hand from [references/migration.md](references/migration.md); the CLI's `generate` template doesn't match this crate.
3. Register it in `apps/backend/migrations/src/lib.rs`: a `mod <name>;` line, and `Box::new(<name>::Migration)` as the last entry of `Migrator::migrations`.
4. Extend `apps/backend/migrations/tests/migrate.rs` with [references/testing.md](references/testing.md).
5. Run the tests with `moon run backend:test`. They start PostgreSQL with testcontainers, so Docker must run. Use the `moon-run` skill.
6. Apply it to your local database: `moon run backend:migrate`, with `DATABASE_URL` set in the environment.
7. Check `down` against the same database: in `apps/backend/`, run `cargo run -p backend-migrations -- down`, then `moon run backend:migrate` again.
8. Generate the backend's entities: `moon run backend:codegen`, then commit `apps/backend/src/entities/` with the migration. Never edit the entities by hand. If the backend reads or writes the table, follow the rest of [references/entity.md](references/entity.md).
9. Check with `moon run backend:check backend:test`. `backend:check` includes `check-codegen`, which fails until step 8 is done.

## Schema conventions

- Table names are singular snake_case (`place`, `booking`); column names snake_case.
- Name tables and columns through a `DeriveIden` enum, not string literals, so a typo fails to compile.
- Primary keys are `id uuid`, set by the backend.
- Points in time are `timestamptz` (`timestamp_with_time_zone`).
- A BetterAuth user ID is an opaque `text` column, such as `host_user_id`, with no foreign key: the `auth` tables belong to Drizzle.
- Foreign keys between backend tables are fine; name them `fk_<table>_<column>`. Indexes are `idx_<table>_<column>`.
- One schema change per migration. On PostgreSQL, SeaORM runs each migration in a transaction, so a failing `up` leaves nothing behind.

## Rules

- Never edit, rename or delete a migration that is merged to `main`; add a new one that changes the schema further.
- Never touch the `auth` schema or its tables.
- `down` restores the schema as it was before `up`. When `up` drops data, `down` recreates the structure empty.
- Never read or write `.env` files; pass `DATABASE_URL` in the environment.
- Follow the `rust-conventions` skill.

## Output

The new migration file, its line in `migrations/src/lib.rs`, the extended `migrations/tests/migrate.rs`, the regenerated `apps/backend/src/entities/` and, if the backend uses the table, the steps of [references/entity.md](references/entity.md), with `moon run backend:check backend:test` passing.

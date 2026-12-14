//! Generates the backend's SeaORM entities from the backend migrations.
//!
//! Usage, from the repository root: `cargo run -p entity-codegen -- <out dir>`.
//! `sea-orm-cli generate entity` reads a live database, not the migration
//! files, so the tool starts an empty PostgreSQL in a container, applies every
//! migration and generates the entities from the resulting schema. The
//! `backend:codegen` task passes `apps/backend/src/entities`, and
//! `apps/backend/scripts/check-codegen.sh` a temporary folder to compare with it.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

use anyhow::{Context, anyhow, bail, ensure};
use backend_migrations::{Migrator, MigratorTrait};
use clap::Parser;
use sea_orm::Database;
use sea_orm_cli::{Cli, Commands, run_generate_command};
use testcontainers_modules::{
    postgres::Postgres,
    testcontainers::{ImageExt, runners::AsyncRunner},
};

/// The PostgreSQL image the schema is built on. Keep it equal to the one in
/// `apps/backend/migrations/tests/migrate.rs`.
const POSTGRES_TAG: &str = "19-alpine";

/// The edition rustfmt formats the output with. Keep it equal to the
/// workspace's, so `cargo fmt --check` accepts the output.
const RUST_EDITION: &str = "2024";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let mut args = std::env::args_os().skip(1);
    let (Some(out_dir), None) = (args.next(), args.next()) else {
        bail!("usage: entity-codegen <out dir>");
    };
    let out_dir = PathBuf::from(out_dir);

    let postgres = Postgres::default()
        .with_tag(POSTGRES_TAG)
        .start()
        .await
        .context("failed to start PostgreSQL; is Docker running?")?;
    let port = postgres.get_host_port_ipv4(5432).await?;
    let url = format!("postgres://postgres:postgres@127.0.0.1:{port}/postgres");

    let db = Database::connect(&url)
        .await
        .context("failed to connect to PostgreSQL")?;
    Migrator::up(&db, None)
        .await
        .context("failed to apply the migrations")?;
    db.close().await?;

    // Start from an empty folder, so a dropped table leaves no stale entity
    // behind.
    if out_dir.exists() {
        fs::remove_dir_all(&out_dir)
            .with_context(|| format!("failed to clear {}", out_dir.display()))?;
    }
    fs::create_dir_all(&out_dir)
        .with_context(|| format!("failed to create {}", out_dir.display()))?;

    generate(&url, &out_dir).await?;
    format(&out_dir)
}

/// Runs `sea-orm-cli generate entity` against the database in `url`. The
/// schema is passed explicitly, so a `DATABASE_SCHEMA` in the environment
/// can't change the output.
async fn generate(url: &str, out_dir: &Path) -> anyhow::Result<()> {
    let out_dir = out_dir
        .to_str()
        .context("the output folder must be valid UTF-8")?;
    let cli = Cli::try_parse_from([
        "sea-orm-cli",
        "generate",
        "entity",
        "--entity-format",
        "dense",
        "--database-url",
        url,
        "--database-schema",
        "public",
        "--output-dir",
        out_dir,
    ])?;
    let Commands::Generate { command } = cli.command else {
        bail!("expected the generate command");
    };
    run_generate_command(command, false)
        .await
        .map_err(|err| anyhow!("sea-orm-cli failed to generate the entities: {err}"))
}

/// Formats every generated file with the workspace's edition. sea-orm-cli runs
/// rustfmt too, but with rustfmt's default edition, which `cargo fmt` may
/// format differently.
fn format(out_dir: &Path) -> anyhow::Result<()> {
    let mut files = Vec::new();
    for entry in fs::read_dir(out_dir)? {
        let path = entry?.path();
        if path.extension().is_some_and(|ext| ext == "rs") {
            files.push(path);
        }
    }
    if files.is_empty() {
        return Ok(());
    }
    files.sort();

    let status = Command::new("rustfmt")
        .args(["--edition", RUST_EDITION])
        .args(&files)
        .status()
        .context("failed to run rustfmt")?;
    ensure!(status.success(), "rustfmt failed with {status}");
    Ok(())
}

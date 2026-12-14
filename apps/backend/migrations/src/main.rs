//! The SeaORM migration CLI, e.g. `cargo run -p backend-migrations -- up`. It
//! reads the database from `DATABASE_URL`.
use sea_orm_migration::cli;

#[tokio::main]
async fn main() {
    cli::run_cli(backend_migrations::Migrator).await;
}

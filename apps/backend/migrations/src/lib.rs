//! SeaORM migrations for evie's backend schema. The backend never migrates on
//! its own; `moon run backend:migrate` applies the pending migrations.
use sea_orm_migration::{MigrationTrait, async_trait};

pub use sea_orm_migration::MigratorTrait;

/// Lists every migration of the backend schema, oldest first.
pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        // The backend tables come with the features that need them.
        vec![]
    }
}

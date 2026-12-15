//! evie's gRPC backend. It serves evie's API from `evie-proto`, and the gRPC
//! health service, which reports whether PostgreSQL is reachable. Every call
//! but those to ping and health needs a verified user. `main.rs` only reads
//! the config and wires these parts together.
mod config;
mod db;
// Generated from the backend migrations by `moon run backend:codegen`. Every
// table gets an entity, a prelude export and SeaORM's `ModelEx`, used or not.
#[allow(dead_code, unused_imports)]
mod entities;
mod grpc;
mod health;
mod identity;
mod system;
mod telemetry;

pub use config::{Config, ConfigError, LogFormat};
pub use db::connect;
pub use grpc::{ServeError, serve};
pub use health::HealthSettings;
pub use identity::{
    AUDIENCE, Jwks, JwksError, JwksSource, KeySource, KeySourceError, StaticKeys, Verifier,
    VerifyError,
};
pub use telemetry::init_tracing;

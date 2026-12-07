# Modules

## Layout

Group by bounded context first, as the `clean-architecture` skill lays out: one crate per context in `apps/backend/crates/`, and one module per context for its adapters in the app crate. Inside a context crate, the layer modules `domain` and `application`. A module with children is `name.rs` plus a `name/` folder; never `name/mod.rs`. The exceptions are `tests/common/mod.rs` and the generated `libs/proto/gen/rust/mod.rs` and `apps/backend/src/entities/mod.rs`.

```text
apps/backend/
├── crates/
│   └── accommodations/          # backend-accommodations: one bounded context
│       └── src/
│           ├── lib.rs           # pub mod application; pub mod domain;
│           ├── domain.rs        # declares the domain's children, re-exports its API
│           ├── domain/
│           │   ├── booking.rs
│           │   └── error.rs
│           ├── application.rs
│           └── application/
│               ├── ports.rs
│               ├── ports/
│               └── book_unit.rs
├── src/
│   ├── main.rs                  # wiring and startup only
│   ├── lib.rs                   # module tree and the crate's public API
│   ├── grpc.rs                  # the Tonic server and the composition root
│   ├── accommodations.rs        # declares the context's adapters
│   └── accommodations/
│       ├── grpc.rs              # driving adapter, with its error -> Status mappers
│       └── persistence.rs       # driven adapter on SeaORM
└── tests/
    ├── common/
    │   └── mod.rs               # shared test helpers; mod.rs is allowed here
    └── accommodations.rs        # integration tests through the gRPC client
```

Not this:

```text
src/
├── models/
├── services/
└── booking/
    └── mod.rs
```

## `main.rs` stays thin

`main.rs` reads config, wires dependencies and starts the server. Everything else lives behind `lib.rs`, so integration tests can call it.

```rust
// src/lib.rs
mod accommodations;
mod config;
mod db;
mod grpc;

pub use config::Config;
pub use db::connect;
pub use grpc::serve;
```

## Visibility

Private by default. `pub(crate)` for items other modules in the crate need, `pub` only for the crate's API. A context crate's API is its `domain` and `application` modules; the app crate's adapters are `pub(crate)`.

```rust
// src/accommodations/persistence.rs
pub(crate) struct SeaBookingRepository {
    db: sea_orm::DatabaseConnection, // private field: only this adapter touches the database
}

impl SeaBookingRepository {
    pub(crate) fn new(db: sea_orm::DatabaseConnection) -> Self {
        Self { db }
    }
}
```

## Re-exports

The parent module declares its children privately and re-exports what callers need. Callers write `backend_accommodations::domain::Booking`, never `backend_accommodations::domain::booking::Booking`.

```rust
// crates/accommodations/src/domain.rs
mod booking;
mod error;

pub use booking::Booking;
pub use error::BookingError;
```

Name each item you re-export. No `pub use booking::*;`: it hides where names come from and leaks new items by accident.

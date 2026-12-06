# Errors

## One `thiserror` enum per module, port and use case

Name it for what it belongs to and give each failure its own variant. Wrap lower-level errors with `#[from]` (converts with `?`) or `#[source]` (converts by hand), but only errors of the same or an inner layer: a domain error never wraps `sea_orm::DbErr`, and a use case error never wraps `tonic::Status`.

```rust
// crates/accommodations/src/domain/error.rs
use thiserror::Error;

#[derive(Debug, Error)]
pub enum BookingError {
    #[error("the unit has {free} free places")]
    UnitFull { free: u32 },

    #[error("the nights are outside the event")]
    OutsideEvent,
}
```

```rust
// crates/accommodations/src/application/ports/book_unit.rs
#[derive(Debug, Error)]
pub enum BookUnitError {
    #[error("the booking breaks a rule")]
    Rejected(#[from] BookingError),

    #[error("unit {0} not found")]
    NotFound(UnitId),

    #[error("the booking store is unavailable")]
    Unavailable,
}
```

The adapter that talks to the database turns `DbErr` into the port's `Unavailable` and logs it there; the `clean-architecture` skill shows the repository.

Not this:

```rust
pub async fn book(place_id: Uuid) -> Result<Booking, String> {
    Err(format!("place {place_id} is full"))
}
```

## Messages

Lowercase, no trailing period, and no copy of the source's message. Reporters walk the `source()` chain, so `{0}` in the message would print it twice.

```rust
#[error("calendar export task failed")]          // right
Task(#[from] tokio::task::JoinError),

#[error("Calendar export task failed: {0}.")]    // wrong: capitalised, period, repeats the source
Task(#[from] tokio::task::JoinError),
```

## `anyhow` only at startup

`main.rs` and the startup code it calls may return `anyhow::Result` and add `.context(...)`. Everything a request runs through returns a typed error, so the gRPC edge can map it.

```rust
// src/main.rs
use anyhow::Context;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let config = backend::Config::from_env().context("reading the config")?;
    let db = backend::connect(&config.database_url)
        .await
        .context("connecting to PostgreSQL")?;
    backend::serve(config, db).await.context("serving gRPC")
}
```

## Map to `tonic::Status` in one place

One mapper function per use case error, in the context's gRPC adapter in `apps/backend/src/<context>/grpc.rs`. The use case error comes from a context crate and `Status` from tonic, so Rust's orphan rule forbids a `From` impl in the app crate. Pick the status code by what the client can do about it.

```rust
// apps/backend/src/accommodations/grpc.rs
use backend_accommodations::application::ports::BookUnitError;
use tonic::Status;

fn book_unit_status(err: BookUnitError) -> Status {
    match err {
        BookUnitError::Rejected(_) => Status::failed_precondition(err.to_string()),
        BookUnitError::NotFound(_) => Status::not_found(err.to_string()),
        BookUnitError::Unavailable => Status::unavailable("try again later"),
    }
}
```

```rust
// in the handler
let booked = self.book_unit.execute(command).await.map_err(book_unit_status)?;
```

Internal details (SQL, hostnames, stack traces) stay in the log. Log an error once, in the adapter that drops the details, not at every `?`.

## No `unwrap` or `expect` outside tests and startup

Return an error instead. At startup, prefer `.context(...)?`. The one exception is a poisoned `Mutex`, which means another thread already panicked:

```rust
let mut hits = self.hits.lock().expect("rate limiter lock poisoned");
```

Not this:

```rust
let unit = units.iter().find(|u| u.id == unit_id).unwrap();
```

But this:

```rust
let unit = units
    .iter()
    .find(|u| u.id == unit_id)
    .ok_or(BookUnitError::NotFound(unit_id))?;
```

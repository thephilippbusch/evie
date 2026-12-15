# The backend in Rust

The layers of `docs/architecture/README.md`, applied to `apps/backend`. Follow the `rust-conventions` skill for style. The example is one use case, "create a draft event", in the `events` context.

## Crates

| Crate                                                 | Holds                                                                                   | May depend on                                                           |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `backend-core`, `apps/backend/crates/core/`           | the shared kernel: `UserId`, `EventId` and other IDs that cross contexts, `Actor`, time | no workspace crate                                                      |
| `backend-<context>`, `apps/backend/crates/<context>/` | one bounded context: `domain` and `application` modules                                 | `backend-core`, and plain libraries such as `thiserror`, `uuid`, `jiff` |
| `backend`, `apps/backend/`                            | the adapters of every context, and the infrastructure                                   | everything                                                              |

- Name a context crate `backend-<context>` (used as `backend_<context>`), so `cargo -p 'backend*'` selects every backend crate.
- Add each new crate to `members` in the root `Cargo.toml`, and to the backend's `Cargo.toml` as `backend-<context> = { path = "crates/<context>" }`. Give a context crate its `CONTEXT.md` from `docs/templates/context.md`.
- A context crate never depends on another context crate, or on infrastructure crates: `tonic*`, `prost*`, `sea-orm*`, `sea-query*`, `sqlx*`, `evie-proto`, `tokio*`, `tower*`, `hyper*`, `axum*`, `reqwest*`, `testcontainers*`. They may appear under `[dev-dependencies]`. `moon run backend:check-architecture` checks it: cargo-deny with `apps/backend/crates/deny.toml`, which also catches a crate that comes in through another one, and a jq check against other workspace crates. A new family of infrastructure crates goes in that file's `deny` list.
- tokio counts as infrastructure: the runtime, timers and locks held across `.await` belong to adapters. A use case needs only `std::future`; it gets time from a clock port and does I/O through its driven ports. A short critical section uses `std::sync::Mutex`.
- The backend's moon tasks run cargo in `apps/backend/` for every `backend*` package, so they cover a new crate. `cargo fmt` takes no glob: add the new package to the `check` and `format` commands in `apps/backend/moon.yml`, and its `Cargo.lock` entry to `extra-files` in `release-please-config.json`.
- The `system` context, `apps/backend/crates/system/`, is the smallest working example: one use case behind an inbound port, and its gRPC adapter in `apps/backend/src/system/`.

```toml
# apps/backend/crates/events/Cargo.toml
[package]
name = "backend-events"
version.workspace = true
edition.workspace = true
publish.workspace = true

[dependencies]
backend-core = { path = "../core" }
thiserror = "2"

[dev-dependencies]
tokio = { version = "1", features = ["macros", "rt"] }
```

## Modules of a context crate

```text
src/
├── lib.rs                    # pub mod application; pub mod domain;
├── domain.rs                 # declares the children, re-exports Event, EventTitle, EventError
├── domain/
│   ├── event.rs              # the Event aggregate and its value objects
│   └── error.rs              # EventError
├── application.rs            # pub mod ports; mod create_event; pub use create_event::CreateEvent;
└── application/
    ├── ports.rs              # re-exports every port and its DTOs
    ├── ports/
    │   ├── create_event.rs   # inbound: CreateEventUseCase, its command, result and error
    │   └── event_repository.rs   # driven: EventRepository and its error
    └── create_event.rs       # CreateEvent<R>, which implements CreateEventUseCase
```

`domain` never names `application`; the check fails on `crate::application` or `super::application` in `src/domain*`.

## Domain

Rules and their errors, without I/O. Constructors check the invariants, so an invalid value can't exist.

```rust
// crates/events/src/domain/event.rs
use backend_core::{EventId, UserId};

use super::EventError;

const MAX_TITLE_CHARS: usize = 120;

/// A title people can read: trimmed, not empty, at most 120 characters.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventTitle(String);

impl EventTitle {
    pub fn parse(title: &str) -> Result<Self, EventError> {
        let title = title.trim();
        if title.is_empty() {
            return Err(EventError::EmptyTitle);
        }
        if title.chars().count() > MAX_TITLE_CHARS {
            return Err(EventError::TitleTooLong { max: MAX_TITLE_CHARS });
        }
        Ok(Self(title.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventStatus {
    Draft,
    Published,
    Cancelled,
}

/// An event and its lifecycle. Fields are private, so only its methods change it.
#[derive(Debug, Clone)]
pub struct Event {
    id: EventId,
    title: EventTitle,
    organizer: UserId,
    status: EventStatus,
}

impl Event {
    pub fn draft(title: EventTitle, organizer: UserId) -> Self {
        Self { id: EventId::new(), title, organizer, status: EventStatus::Draft }
    }

    /// Rebuilds a stored event. Only repositories call it.
    pub fn restore(id: EventId, title: EventTitle, organizer: UserId, status: EventStatus) -> Self {
        Self { id, title, organizer, status }
    }

    pub fn id(&self) -> EventId {
        self.id
    }

    pub fn title(&self) -> &EventTitle {
        &self.title
    }

    // organizer(), status() and the lifecycle methods (publish, cancel) follow the same shape.
}
```

## Ports

Ports are traits in `application/ports/`. Declare async methods as `fn … -> impl Future<Output = …> + Send`: a plain `async fn` in a public trait can't promise `Send`, which tonic needs. Implementations still write `async fn`.

An inbound port's file also holds its DTOs and its error. The DTOs hold primitives and kernel types, never a domain type.

```rust
// crates/events/src/application/ports/create_event.rs
use std::future::Future;

use backend_core::{Actor, EventId};

/// Input of [`CreateEventUseCase`].
#[derive(Debug, Clone)]
pub struct CreateEventCommand {
    pub actor: Actor,
    pub title: String,
}

/// Output of [`CreateEventUseCase`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventCreated {
    pub event_id: EventId,
}

#[derive(Debug, thiserror::Error)]
pub enum CreateEventError {
    #[error("the title is empty")]
    EmptyTitle,
    #[error("the title is longer than {max} characters")]
    TitleTooLong { max: usize },
    #[error("the event store is unavailable")]
    Unavailable,
}

/// Creates a draft event for the actor.
pub trait CreateEventUseCase: Send + Sync {
    fn execute(
        &self,
        command: CreateEventCommand,
    ) -> impl Future<Output = Result<EventCreated, CreateEventError>> + Send;
}
```

A driven port names what the use case needs, in the domain's words. Repository ports take and return domain entities; "not found" is an `Option`, not an error.

```rust
// crates/events/src/application/ports/event_repository.rs
use std::future::Future;

use backend_core::EventId;

use crate::domain::Event;

#[derive(Debug, thiserror::Error)]
pub enum EventRepositoryError {
    #[error("the event store is unavailable")]
    Unavailable,
}

/// Loads and saves events.
pub trait EventRepository: Send + Sync {
    fn save(&self, event: &Event) -> impl Future<Output = Result<(), EventRepositoryError>> + Send;
    fn find(&self, id: EventId) -> impl Future<Output = Result<Option<Event>, EventRepositoryError>> + Send;
}
```

## Use case

A struct generic over its driven ports, implementing its inbound port. It maps domain and port errors into its own error, so no domain type leaves.

```rust
// crates/events/src/application/create_event.rs
use super::ports::{
    CreateEventCommand, CreateEventError, CreateEventUseCase, EventCreated, EventRepository,
    EventRepositoryError,
};
use crate::domain::{Event, EventError, EventTitle};

pub struct CreateEvent<R> {
    events: R,
}

impl<R: EventRepository> CreateEvent<R> {
    pub fn new(events: R) -> Self {
        Self { events }
    }
}

impl<R: EventRepository> CreateEventUseCase for CreateEvent<R> {
    async fn execute(&self, command: CreateEventCommand) -> Result<EventCreated, CreateEventError> {
        let title = EventTitle::parse(&command.title)?;
        let event = Event::draft(title, command.actor.user_id().clone());
        self.events.save(&event).await?;
        Ok(EventCreated { event_id: event.id() })
    }
}

impl From<EventError> for CreateEventError {
    fn from(err: EventError) -> Self {
        match err {
            EventError::EmptyTitle => Self::EmptyTitle,
            EventError::TitleTooLong { max } => Self::TitleTooLong { max },
        }
    }
}

impl From<EventRepositoryError> for CreateEventError {
    fn from(err: EventRepositoryError) -> Self {
        match err {
            EventRepositoryError::Unavailable => Self::Unavailable,
        }
    }
}
```

Test it in the same file, through the port, with an in-memory repository:

```rust
#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use backend_core::{Actor, EventId, UserId};

    use super::*;

    #[derive(Default)]
    struct InMemoryEvents(Mutex<Vec<Event>>);

    impl EventRepository for InMemoryEvents {
        async fn save(&self, event: &Event) -> Result<(), EventRepositoryError> {
            self.0.lock().expect("events lock poisoned").push(event.clone());
            Ok(())
        }

        async fn find(&self, id: EventId) -> Result<Option<Event>, EventRepositoryError> {
            let events = self.0.lock().expect("events lock poisoned");
            Ok(events.iter().find(|event| event.id() == id).cloned())
        }
    }

    fn command(title: &str) -> CreateEventCommand {
        CreateEventCommand { actor: Actor::user(UserId::new("user-1").unwrap()), title: title.to_owned() }
    }

    #[tokio::test]
    async fn execute_saves_a_draft() {
        let create = CreateEvent::new(InMemoryEvents::default());

        let created = create.execute(command("Summer party")).await.unwrap();

        assert!(create.events.find(created.event_id).await.unwrap().is_some());
    }

    #[tokio::test]
    async fn execute_rejects_an_empty_title() {
        let create = CreateEvent::new(InMemoryEvents::default());

        let err = create.execute(command("  ")).await.unwrap_err();

        assert!(matches!(err, CreateEventError::EmptyTitle));
    }
}
```

A fake that tests outside the crate need goes in a `testing` module behind a `testing` feature, which the backend enables in its `[dev-dependencies]`.

The adapters, the wiring and the error mapping continue in [rust-adapters.md](rust-adapters.md).

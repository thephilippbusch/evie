# Backend adapters and wiring in Rust

The app crate side of the `events` example in [rust.md](rust.md): the adapters in `apps/backend/src/<context>/`, the composition root and the error mapping.

## Where adapters live

A context's adapters live in `apps/backend/src/<context>/`. Rust's orphan rule forbids `impl From<CreateEventError> for Status` there, since both types come from other crates: mappers are plain functions in the adapter.

### Driving: the gRPC handler

Generic over the inbound port, so tests can pass a stub. With more than four use cases, group them in one `EventsUseCases` trait with an associated type per use case.

```rust
// apps/backend/src/events/grpc.rs
use backend_events::application::ports::{CreateEventCommand, CreateEventError, CreateEventUseCase};
use evie_proto::evie::events::v1::{self as proto, event_service_server};
use tonic::{Request, Response, Status};

/// Serves `evie.events.v1.EventService`.
pub(crate) struct EventsApi<C> {
    create_event: C,
}

impl<C> EventsApi<C> {
    pub(crate) fn new(create_event: C) -> Self {
        Self { create_event }
    }
}

#[tonic::async_trait]
impl<C: CreateEventUseCase + 'static> event_service_server::EventService for EventsApi<C> {
    async fn create_event(
        &self,
        request: Request<proto::CreateEventRequest>,
    ) -> Result<Response<proto::CreateEventResponse>, Status> {
        let actor = crate::identity::actor(&request)?; // the user identity::IdentityLayer verified
        let command = CreateEventCommand { actor, title: request.into_inner().title };

        let created = self.create_event.execute(command).await.map_err(create_event_status)?;

        Ok(Response::new(proto::CreateEventResponse { event_id: created.event_id.to_string() }))
    }
}

fn create_event_status(err: CreateEventError) -> Status {
    match err {
        CreateEventError::EmptyTitle | CreateEventError::TitleTooLong { .. } => {
            Status::invalid_argument(err.to_string())
        }
        CreateEventError::Unavailable => Status::unavailable("try again later"),
    }
}
```

Test the mapping with a stub use case, without a server or a database:

```rust
#[cfg(test)]
mod tests {
    use backend_events::application::ports::EventCreated;
    use event_service_server::EventService;

    use super::*;

    struct Rejects;

    impl CreateEventUseCase for Rejects {
        async fn execute(&self, _: CreateEventCommand) -> Result<EventCreated, CreateEventError> {
            Err(CreateEventError::EmptyTitle)
        }
    }

    /// A request from a verified user, as the identity layer passes it on.
    fn test_request(title: &str) -> Request<proto::CreateEventRequest> {
        crate::identity::testing::request(proto::CreateEventRequest { title: title.to_owned() })
    }

    #[tokio::test]
    async fn create_event_answers_invalid_argument_for_an_empty_title() {
        let api = EventsApi::new(Rejects);

        let err = api.create_event(test_request("")).await.unwrap_err();

        assert_eq!(err.code(), tonic::Code::InvalidArgument);
    }
}
```

### Driven: the repository on SeaORM

Maps between the domain entity and the generated persistence model, and turns `DbErr` into the port error, logged once here. The entities in `src/entities/` are generated from the migrations by `moon run backend:codegen`, as the `seaorm-migration` skill describes; only the owning context's adapter uses them.

```rust
// apps/backend/src/events/persistence.rs
use backend_core::EventId;
use backend_events::application::ports::{EventRepository, EventRepositoryError};
use backend_events::domain::{Event, EventTitle};
use sea_orm::{ActiveValue::Set, DatabaseConnection, DbErr, EntityTrait};

use crate::entities::event;

pub(crate) struct SeaEventRepository {
    db: DatabaseConnection,
}

impl SeaEventRepository {
    pub(crate) fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }
}

impl EventRepository for SeaEventRepository {
    async fn save(&self, event: &Event) -> Result<(), EventRepositoryError> {
        let model = event::ActiveModel {
            id: Set(event.id().into()),
            title: Set(event.title().as_str().to_owned()),
            ..Default::default()
        };
        event::Entity::insert(model).exec(&self.db).await.map_err(unavailable)?;
        Ok(())
    }

    async fn find(&self, id: EventId) -> Result<Option<Event>, EventRepositoryError> {
        let model = event::Entity::find_by_id(id.into()).one(&self.db).await.map_err(unavailable)?;
        model.map(to_event).transpose()
    }
}

/// Rebuilds the domain entity from a row. A row that breaks a domain rule is a bug: logged, and reported as unavailable.
fn to_event(model: event::Model) -> Result<Event, EventRepositoryError> {
    let title = EventTitle::parse(&model.title).map_err(|err| {
        tracing::error!(error = ?err, event_id = %model.id, "stored event breaks a domain rule");
        EventRepositoryError::Unavailable
    })?;
    Ok(Event::restore(model.id.into(), title, model.organizer_id.into(), status(&model.status)))
}

fn unavailable(err: DbErr) -> EventRepositoryError {
    tracing::error!(error = ?err, "event store failed");
    EventRepositoryError::Unavailable
}
```

Test it in `apps/backend/tests/` against a migrated PostgreSQL container, as the `seaorm-migration` skill sets up.

### Driven: another context

`attendance` needs event dates. It declares the port `EventFacts` in its own crate. The app crate implements it on `events`' inbound port and maps DTO to DTO, so neither crate knows the other.

```rust
// apps/backend/src/attendance/events.rs
use backend_attendance::application::ports::{EventDates, EventFacts, EventFactsError};
use backend_core::EventId;
use backend_events::application::ports::{GetEventError, GetEventQuery, GetEventUseCase};

pub(crate) struct EventFactsFromEvents<Q> {
    get_event: Q,
}

impl<Q: GetEventUseCase> EventFacts for EventFactsFromEvents<Q> {
    async fn dates(&self, event_id: EventId) -> Result<Option<EventDates>, EventFactsError> {
        match self.get_event.execute(GetEventQuery { event_id }).await {
            Ok(event) => Ok(Some(EventDates { starts_on: event.starts_on, ends_on: event.ends_on })),
            Err(GetEventError::NotFound) => Ok(None),
            Err(GetEventError::Unavailable) => Err(EventFactsError::Unavailable),
        }
    }
}
```

## Wiring

`serve` in `apps/backend/src/grpc.rs` is the composition root. It builds the driven adapters, the use cases on them, and the handlers on the use cases.

```rust
// in `serve`, before `db` moves into the health watcher
let create_event = CreateEvent::new(SeaEventRepository::new(db.clone()));

Server::builder()
    .add_service(health_service)
    .add_service(EventServiceServer::new(events::EventsApi::new(create_event)))
```

## Errors at a glance

| Layer           | Error                                 | Built from                              |
| --------------- | ------------------------------------- | --------------------------------------- |
| domain          | `EventError`: a broken rule           | the rule                                |
| driven port     | `EventRepositoryError`: `Unavailable` | the adapter, from `DbErr`, logged there |
| use case        | `CreateEventError`                    | `From` the domain and port errors       |
| driving adapter | `tonic::Status`                       | a mapper function in the adapter        |

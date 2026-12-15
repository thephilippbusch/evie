# Steps 4 and 5: the backend

Read `apps/backend/AGENTS.md` and follow the `clean-architecture` skill for the layers and the `rust-conventions` skill for style. Step 4 builds the context crate: the domain, the inbound port with its DTOs, the driven ports and the use case, as the `clean-architecture` skill shows. Step 5 adds the adapters in the app crate. The handler is the gRPC edge, a driving adapter: it maps the request to the context's command or query, calls the inbound port and maps the result or error to the response. Even with no domain logic, as for ping, the handler calls a use case: the context crate's application layer holds it without a `domain` module.

## Files

Paths are under `apps/backend/`.

| File                           | Holds                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `crates/<context>/`            | the context crate: domain, inbound and driven ports with their DTOs, use cases (step 4)                                  |
| `src/<context>/grpc.rs`        | `<Area>Api`, generic over the inbound ports, which implements the generated `<Area>Service` trait, and its error mappers |
| `src/<context>/persistence.rs` | the repository adapter on SeaORM                                                                                         |
| `src/<context>.rs`             | `mod` lines for the context's adapters                                                                                   |
| `src/grpc.rs`                  | `add_service` in `serve`, the composition root                                                                           |
| `tests/<context>.rs`           | integration tests through the generated client                                                                           |
| `tests/common/mod.rs`          | `TestServer::channel`, so tests can build any client                                                                     |

The ping scaffold is the `system` context: the crate `crates/system/` and its handler in `src/system/grpc.rs`.

## First RPC

1. In `apps/backend/`: `cargo add --path ../../libs/proto`. The crate is `evie-proto`, used as `evie_proto`.
2. Add `'proto'` to `dependsOn` in `apps/backend/moon.yml`, so a change to the definitions reruns the backend's checks.
3. Declare the context's adapters in `src/lib.rs` with `mod <context>;`, and add the context crate to the backend's `Cargo.toml` and to `members` in the root `Cargo.toml`, as the `clean-architecture` skill shows.
4. Give `TestServer` in `tests/common/mod.rs` a `channel: Channel` field, cloned from the one it connects, and:

   ```rust
   /// A channel to the server, for the client of the service under test.
   /// Drop every client built on it before `stop`.
   pub fn channel(&self) -> Channel {
       self.channel.clone()
   }
   ```

   In `stop`, drop `self.channel` next to `self.client`, so the shutdown doesn't wait for an open connection.
   With a second test file, each file leaves some helpers unused, and clippy fails on dead code: start `tests/common/mod.rs` with `#![allow(dead_code)]`.
5. Update the Purpose and Structure of `apps/backend/AGENTS.md`: the backend now serves more than the health service.

## Handler

The handler is generic over its inbound port, so tests can pass a stub. Implement the trait through its module path, so its name can't clash with the use case or port:

```rust
// src/system/grpc.rs
use backend_system::application::ports::PingUseCase;
use evie_proto::evie::ping::v1::{PingRequest, PingResponse, ping_service_server};
use tonic::{Request, Response, Status};

/// Serves `evie.ping.v1.PingService`.
pub(crate) struct PingApi<P> {
    ping: P,
}

impl<P> PingApi<P> {
    pub(crate) fn new(ping: P) -> Self {
        Self { ping }
    }
}

#[tonic::async_trait]
impl<P: PingUseCase + 'static> ping_service_server::PingService for PingApi<P> {
    async fn ping(&self, _request: Request<PingRequest>) -> Result<Response<PingResponse>, Status> {
        let result = self.ping.ping().await;

        Ok(Response::new(PingResponse { version: result.version }))
    }
}
```

With input and errors, the handler does more. It reads the verified user, checks the input, maps it to the query, calls the port and maps the result and the error. The use case answers `permission_denied` or `not_found` when the user has no access.

`IdentityLayer` in `src/identity/` checks the BFF's user token before any handler of a non-public service runs, and answers `unauthenticated` without one. The handler reads the user with `crate::identity::actor(&request)?` and puts the `Actor` in the command or query. Handler tests build the request with `crate::identity::testing::request(message)`, which carries a test actor.

```rust
// src/accommodations/grpc.rs
use backend_accommodations::application::ports::{GetUnitError, GetUnitQuery, GetUnitUseCase};
use evie_proto::evie::accommodations::v1::{self as proto, unit_service_server};
use tonic::{Request, Response, Status};
use uuid::Uuid;

/// Serves `evie.accommodations.v1.UnitService`.
pub(crate) struct UnitApi<G> {
    get_unit: G,
}

impl<G> UnitApi<G> {
    pub(crate) fn new(get_unit: G) -> Self {
        Self { get_unit }
    }
}

#[tonic::async_trait]
impl<G: GetUnitUseCase + 'static> unit_service_server::UnitService for UnitApi<G> {
    async fn get_unit(
        &self,
        request: Request<proto::GetUnitRequest>,
    ) -> Result<Response<proto::GetUnitResponse>, Status> {
        let actor = crate::identity::actor(&request)?;
        // Malformed input is the adapter's own error; use case errors go
        // through the mapper below.
        let unit_id = Uuid::parse_str(&request.get_ref().unit_id)
            .map_err(|_| Status::invalid_argument("unit_id is not a UUID"))?;

        let unit = self
            .get_unit
            .execute(GetUnitQuery { actor, unit_id: unit_id.into() })
            .await
            .map_err(get_unit_status)?;

        Ok(Response::new(proto::GetUnitResponse {
            unit: Some(proto::Unit {
                unit_id: unit.unit_id.to_string(),
                name: unit.name,
                capacity: unit.capacity,
            }),
        }))
    }
}

fn get_unit_status(err: GetUnitError) -> Status {
    match err {
        GetUnitError::NotFound => Status::not_found(err.to_string()),
        GetUnitError::Unavailable => Status::unavailable("try again later"),
    }
}
```

## Errors to status codes

Each use case error gets a mapper function next to the handler, in the shape the `rust-conventions` skill shows. Pick the code by what the client can do about it; the BFF's backend adapter turns each code it handles into a port error.

| Domain situation                      | `tonic::Status`                      |
| ------------------------------------- | ------------------------------------ |
| malformed input, such as a bad UUID   | `invalid_argument`                   |
| the thing doesn't exist               | `not_found`                          |
| it exists already                     | `already_exists`                     |
| a rule forbids it now, e.g. unit full | `failed_precondition`                |
| the caller may not do it              | `permission_denied`                  |
| a driven port is `Unavailable`        | `unavailable`                        |
| any other internal failure            | `internal("internal error")`, logged |

## Registration

`serve` in `src/grpc.rs` is the composition root: it builds the driven adapters, the use cases on them and the handlers on the use cases, and adds each service next to the health service. `db` moves into the health watcher, so clone it for the adapters first:

```rust
use backend_accommodations::application::GetUnit;
use backend_system::application::Ping;
use evie_proto::evie::{
    accommodations::v1::unit_service_server::UnitServiceServer,
    ping::v1::ping_service_server::PingServiceServer,
};

use crate::{
    accommodations::{SeaUnitRepository, UnitApi},
    system::PingApi,
};

// in `serve`, before `tokio::spawn(health::watch_database(db, …))`
let ping = PingApi::new(Ping::new(env!("CARGO_PKG_VERSION")));
let get_unit = GetUnit::new(SeaUnitRepository::new(db.clone()));

// in the builder
Server::builder()
    .add_service(health_service)
    .add_service(PingServiceServer::new(ping))
    .add_service(UnitServiceServer::new(UnitApi::new(get_unit)))
```

## Integration test

One file per area, through the generated client on the test server's channel:

```rust
// tests/ping.rs
mod common;

use common::TestServer;
use evie_proto::evie::ping::v1::{PingRequest, ping_service_client::PingServiceClient};

#[tokio::test]
async fn ping_returns_the_backend_version() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;
    let mut client = PingServiceClient::new(server.channel());

    let response = client.ping(PingRequest {}).await.unwrap().into_inner();

    assert_eq!(response.version, env!("CARGO_PKG_VERSION"));
    drop(client);
    server.stop().await;
}
```

- An RPC that needs no database runs against `unreachable_database_url`, which needs no Docker.
- An RPC that reads tables starts a migrated database with `start_migrated_postgres`, which the `seaorm-migration` skill adds to `tests/common/mod.rs` with the first table.
- The test server accepts the tokens of `common::user_token(user_id)`. A call to a non-public service sends one as `authorization: Bearer <token>` metadata; `tests/identity.rs` shows the rejected calls.
- Test each status code the RPC's comment names, and assert on the code, not the message:

```rust
// tests/accommodations.rs
mod common;

use common::TestServer;
use evie_proto::evie::accommodations::v1::{GetUnitRequest, unit_service_client::UnitServiceClient};
use tonic::Request;
use uuid::Uuid;

#[tokio::test]
async fn get_unit_returns_not_found_for_an_unknown_id() {
    let (_postgres, database_url) = common::start_migrated_postgres().await;
    let server = TestServer::start(&database_url).await;
    let mut client = UnitServiceClient::new(server.channel());
    let mut request = Request::new(GetUnitRequest { unit_id: Uuid::new_v4().to_string() });
    let token = format!("Bearer {}", common::user_token("user-1"));
    request.metadata_mut().insert("authorization", token.parse().unwrap());

    let err = client.get_unit(request).await.unwrap_err();

    assert_eq!(err.code(), tonic::Code::NotFound);
    drop(client);
    server.stop().await;
}
```

Run with `moon run backend:test`, or one test with `moon run backend:test -- ping_returns`. Docker must run for the PostgreSQL container.

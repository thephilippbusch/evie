use backend_system::application::Ping;
use evie_proto::evie::ping::v1::ping_service_server::PingServiceServer;
use sea_orm::DatabaseConnection;
use thiserror::Error;
use tokio::{net::TcpListener, task::JoinError};
use tokio_util::sync::CancellationToken;
use tonic::{
    server::NamedService,
    transport::{Server, server::TcpIncoming},
};
use tonic_health::ServingStatus;

use crate::{
    health::{self, HealthSettings},
    identity::{IdentityLayer, KeySource, Verifier},
    system::PingApi,
};

#[derive(Debug, Error)]
pub enum ServeError {
    #[error("grpc server failed")]
    Transport(#[from] tonic::transport::Error),

    #[error("database health check task failed")]
    HealthCheck(#[from] JoinError),
}

/// Serves gRPC on `listener` until `shutdown` fires, then lets the open
/// requests finish. The health service reports the server as not serving until
/// a database ping succeeds. Every call but those to health and ping needs a
/// user token that `verifier` accepts.
pub async fn serve<K: KeySource>(
    listener: TcpListener,
    db: DatabaseConnection,
    health: HealthSettings,
    verifier: Verifier<K>,
    shutdown: CancellationToken,
) -> Result<(), ServeError> {
    // The app crate's version: a ping reports the backend's release.
    let ping = PingServiceServer::new(PingApi::new(Ping::new(env!("CARGO_PKG_VERSION"))));

    let (reporter, health_service) = tonic_health::server::health_reporter();
    // The reporter starts as serving; nothing is known about the database yet.
    reporter
        .set_service_status(health::SERVER, ServingStatus::NotServing)
        .await;
    let watcher = tokio::spawn(health::watch_database(
        db,
        reporter,
        health,
        shutdown.clone(),
    ));

    // Health answers probes, and ping shows the version to signed-out pages.
    let public_services = [service_name(&health_service), service_name(&ping)];

    let served = Server::builder()
        .layer(IdentityLayer::new(verifier, &public_services))
        .add_service(health_service)
        .add_service(ping)
        .serve_with_incoming_shutdown(
            TcpIncoming::from(listener),
            shutdown.clone().cancelled_owned(),
        )
        .await;

    // Stops the watcher also when the server failed on its own. The server's
    // error comes first: it is the cause, a watcher failure at most a symptom.
    shutdown.cancel();
    let watched = watcher.await;
    served?;
    Ok(watched?)
}

/// The full gRPC name of `service`, such as `grpc.health.v1.Health`.
fn service_name<S: NamedService>(_service: &S) -> &'static str {
    S::NAME
}

mod common;

use common::TestServer;
use evie_proto::evie::ping::v1::{PingRequest, ping_service_client::PingServiceClient};
use http::uri::PathAndQuery;
use tonic::{Code, Request, Status, client::Grpc, transport::Channel};
use tonic_health::pb::{HealthCheckRequest, health_client::HealthClient};
use tonic_prost::ProstCodec;

/// A method of a made-up service, which needs a verified user like every
/// service but health and ping. The server has no such service, so a call
/// that gets past the identity check answers `unimplemented`.
const PRIVATE_METHOD: &str = "/evie.test.v1.PrivateService/Get";

async fn call_private(channel: Channel, authorization: Option<&str>) -> Status {
    let mut grpc = Grpc::new(channel);
    grpc.ready().await.unwrap();
    let mut request = Request::new(());
    if let Some(value) = authorization {
        request
            .metadata_mut()
            .insert("authorization", value.parse().unwrap());
    }
    grpc.unary::<(), (), _>(
        request,
        PathAndQuery::from_static(PRIVATE_METHOD),
        ProstCodec::default(),
    )
    .await
    .unwrap_err()
}

#[tokio::test]
async fn a_call_without_a_token_is_unauthenticated() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;

    let status = call_private(server.channel(), None).await;

    assert_eq!(status.code(), Code::Unauthenticated);
    server.stop().await;
}

#[tokio::test]
async fn a_call_with_an_invalid_token_is_unauthenticated() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;

    let status = call_private(server.channel(), Some("Bearer not-a-token")).await;

    assert_eq!(status.code(), Code::Unauthenticated);
    server.stop().await;
}

#[tokio::test]
async fn a_call_with_a_valid_token_reaches_the_service() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;
    let token = common::user_token("user-1");

    let status = call_private(server.channel(), Some(&format!("Bearer {token}"))).await;

    assert_eq!(status.code(), Code::Unimplemented);
    server.stop().await;
}

#[tokio::test]
async fn ping_answers_without_a_token() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;
    let mut client = PingServiceClient::new(server.channel());

    let response = client.ping(PingRequest {}).await;

    assert!(response.is_ok());
    drop(client);
    server.stop().await;
}

#[tokio::test]
async fn health_answers_without_a_token() {
    let database_url = common::unreachable_database_url().await;
    let server = TestServer::start(&database_url).await;
    let mut client = HealthClient::new(server.channel());

    let response = client
        .check(HealthCheckRequest {
            service: String::new(),
        })
        .await;

    assert!(response.is_ok());
    drop(client);
    server.stop().await;
}

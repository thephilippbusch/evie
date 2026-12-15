// Each test file compiles this module on its own and uses only some of the
// helpers, so the rest would be dead code there.
#![allow(dead_code)]

use std::{
    net::SocketAddr,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use backend::{HealthSettings, Jwks, StaticKeys, Verifier};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ed25519_dalek::{SigningKey, pkcs8::EncodePrivateKey};
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use serde_json::json;
use testcontainers_modules::{
    postgres::Postgres,
    testcontainers::{ContainerAsync, ImageExt, runners::AsyncRunner},
};
use tokio::{
    net::{TcpListener, TcpStream},
    task::JoinHandle,
};
use tokio_util::sync::CancellationToken;
use tonic::transport::Channel;
use tonic_health::pb::{
    HealthCheckRequest, health_check_response::ServingStatus, health_client::HealthClient,
};

/// The PostgreSQL image the tests run against. Keep it equal to the one in
/// `apps/backend/migrations/tests/migrate.rs`.
const POSTGRES_TAG: &str = "19-alpine";

/// Fast checks, so the tests see a status change quickly. A failed ping takes
/// the whole timeout, since the pool retries the connection until then.
pub const HEALTH: HealthSettings = HealthSettings {
    interval: Duration::from_millis(100),
    timeout: Duration::from_millis(300),
};

/// How long a test waits for an expected status or for the shutdown.
const STATUS_TIMEOUT: Duration = Duration::from_secs(10);

/// The `iss` of the user tokens the test server accepts.
const ISSUER: &str = "https://evie.test";

/// The ID of the test server's only signing key.
const KID: &str = "test-key";

/// The Ed25519 key that signs the user tokens the test server accepts, in
/// place of BetterAuth's.
fn signing_key() -> SigningKey {
    SigningKey::from_bytes(&[7; 32])
}

/// A verifier that trusts only [`signing_key`], as the test server uses it.
fn verifier() -> Verifier<StaticKeys> {
    let jwks = json!({ "keys": [{
        "kid": KID,
        "kty": "OKP",
        "crv": "Ed25519",
        "alg": "EdDSA",
        "x": URL_SAFE_NO_PAD.encode(signing_key().verifying_key().as_bytes()),
    }] });
    let keys = Jwks::from_json(jwks.to_string().as_bytes()).unwrap();
    Verifier::new(StaticKeys::new(keys), ISSUER)
}

/// A token for `user_id` that the test server accepts, valid for 5 minutes.
pub fn user_token(user_id: &str) -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let claims = json!({
        "sub": user_id,
        "iss": ISSUER,
        "aud": backend::AUDIENCE,
        "exp": now + 300,
    });
    let mut header = Header::new(Algorithm::EdDSA);
    header.kid = Some(KID.to_owned());
    let der = signing_key().to_pkcs8_der().unwrap();
    jsonwebtoken::encode(&header, &claims, &EncodingKey::from_ed_der(der.as_bytes())).unwrap()
}

/// Starts PostgreSQL in a container. Keep the container alive while you use
/// the URL; dropping it removes the container.
pub async fn start_postgres() -> (ContainerAsync<Postgres>, String) {
    let container = Postgres::default()
        .with_tag(POSTGRES_TAG)
        .start()
        .await
        .unwrap();
    let port = container.get_host_port_ipv4(5432).await.unwrap();
    let url = format!("postgres://postgres:postgres@127.0.0.1:{port}/postgres");
    (container, url)
}

/// A URL to a local port that nothing listens on.
pub async fn unreachable_database_url() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    drop(listener);
    format!("postgres://postgres:postgres@127.0.0.1:{port}/postgres")
}

/// The backend, served on a free local port. It accepts the tokens of
/// [`user_token`].
pub struct TestServer {
    addr: SocketAddr,
    channel: Channel,
    client: HealthClient<Channel>,
    shutdown: CancellationToken,
    served: JoinHandle<Result<(), backend::ServeError>>,
}

impl TestServer {
    pub async fn start(database_url: &str) -> Self {
        let db = backend::connect(database_url).await.unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let shutdown = CancellationToken::new();
        let served = tokio::spawn(backend::serve(
            listener,
            db,
            HEALTH,
            verifier(),
            shutdown.clone(),
        ));
        let channel = Channel::from_shared(format!("http://{addr}"))
            .unwrap()
            .connect()
            .await
            .unwrap();
        let client = HealthClient::new(channel.clone());
        Self {
            addr,
            channel,
            client,
            shutdown,
            served,
        }
    }

    /// A channel to the server, for the client of the service under test.
    /// Drop every client built on it before `stop`.
    pub fn channel(&self) -> Channel {
        self.channel.clone()
    }

    /// The server's status, from the health service's `Check` RPC.
    pub async fn status(&mut self) -> ServingStatus {
        let response = self
            .client
            .check(HealthCheckRequest {
                service: String::new(),
            })
            .await
            .unwrap();
        response.into_inner().status()
    }

    /// Waits until the health service's `Watch` stream reports `expected`.
    /// Panics after `STATUS_TIMEOUT`.
    pub async fn wait_for(&mut self, expected: ServingStatus) {
        let mut updates = self
            .client
            .watch(HealthCheckRequest {
                service: String::new(),
            })
            .await
            .unwrap()
            .into_inner();
        let reached = async {
            while let Some(update) = updates.message().await.unwrap() {
                if update.status() == expected {
                    return;
                }
            }
            panic!("the watch stream ended before reporting {expected:?}");
        };
        tokio::time::timeout(STATUS_TIMEOUT, reached)
            .await
            .unwrap_or_else(|_| panic!("the server didn't report {expected:?} in time"));
    }

    /// Stops the server and checks the graceful shutdown: `serve` returns
    /// without an error in time, and the port no longer accepts connections.
    pub async fn stop(self) {
        drop(self.client);
        drop(self.channel);
        self.shutdown.cancel();

        tokio::time::timeout(STATUS_TIMEOUT, self.served)
            .await
            .expect("the server didn't stop in time")
            .unwrap()
            .unwrap();
        assert!(TcpStream::connect(self.addr).await.is_err());
    }
}

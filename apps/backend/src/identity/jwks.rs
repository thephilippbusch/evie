use std::{
    collections::HashMap,
    fmt,
    future::Future,
    time::{Duration, Instant},
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use jsonwebtoken::DecodingKey;
use reqwest::Url;
use serde::Deserialize;
use thiserror::Error;

/// How long a fetch of the key set may take.
const FETCH_TIMEOUT: Duration = Duration::from_secs(5);

/// The shortest time between two fetches, so tokens with made-up key IDs
/// can't make the backend hammer the frontend.
const REFETCH_AFTER: Duration = Duration::from_secs(30);

/// Finds the public key that signed a token, by the token's key ID (`kid`).
pub trait KeySource: Send + Sync + 'static {
    /// `None` when no key has that ID.
    fn key(
        &self,
        kid: &str,
    ) -> impl Future<Output = Result<Option<DecodingKey>, KeySourceError>> + Send;
}

#[derive(Debug, Error)]
pub enum KeySourceError {
    #[error("the key set is unavailable")]
    Unavailable,
}

#[derive(Debug, Error)]
pub enum JwksError {
    #[error("the key set is not a JSON Web Key Set")]
    Malformed(#[from] serde_json::Error),
}

/// The Ed25519 keys of a JSON Web Key Set, by key ID. Keys of other types are
/// left out: the backend accepts EdDSA tokens only.
#[derive(Default)]
pub struct Jwks {
    keys: HashMap<String, DecodingKey>,
}

#[derive(Deserialize)]
struct JwkSet {
    keys: Vec<Jwk>,
}

#[derive(Deserialize)]
struct Jwk {
    kid: Option<String>,
    kty: String,
    crv: Option<String>,
    alg: Option<String>,
    x: Option<String>,
}

impl Jwks {
    /// Reads a key set in the JSON format of RFC 7517, as BetterAuth serves it.
    pub fn from_json(json: &[u8]) -> Result<Self, JwksError> {
        let set: JwkSet = serde_json::from_slice(json)?;
        let keys = set.keys.into_iter().filter_map(ed25519_key).collect();
        Ok(Self { keys })
    }

    fn get(&self, kid: &str) -> Option<DecodingKey> {
        self.keys.get(kid).cloned()
    }
}

/// Lists the key IDs; the keys themselves have no `Debug`.
impl fmt::Debug for Jwks {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_set().entries(self.keys.keys()).finish()
    }
}

/// The key ID and the decoded key of an Ed25519 JWK. The public key must be 32
/// bytes: jsonwebtoken doesn't check the length of a raw key.
fn ed25519_key(jwk: Jwk) -> Option<(String, DecodingKey)> {
    let is_ed25519 = jwk.kty == "OKP"
        && jwk.crv.as_deref() == Some("Ed25519")
        && jwk.alg.as_deref().is_none_or(|alg| alg == "EdDSA");
    if !is_ed25519 {
        return None;
    }
    let x = jwk.x?;
    if URL_SAFE_NO_PAD.decode(&x).ok()?.len() != 32 {
        return None;
    }
    let key = DecodingKey::from_ed_components(&x).ok()?;
    Some((jwk.kid?, key))
}

/// A key set that never changes, for tests and tools.
pub struct StaticKeys(Jwks);

impl StaticKeys {
    pub fn new(keys: Jwks) -> Self {
        Self(keys)
    }
}

impl KeySource for StaticKeys {
    async fn key(&self, kid: &str) -> Result<Option<DecodingKey>, KeySourceError> {
        Ok(self.0.get(kid))
    }
}

/// The key set BetterAuth serves at `/api/auth/jwks`. It fetches the set on
/// the first lookup, not at start, so the backend starts before the frontend.
/// It fetches again when a token names an unknown key, such as after a key
/// rotation, but at most once per 30 seconds.
pub struct JwksSource {
    client: reqwest::Client,
    url: Url,
    refetch_after: Duration,
    // A tokio mutex: the lock spans the fetch, so concurrent lookups of an
    // unknown key share one fetch.
    cache: tokio::sync::Mutex<Cache>,
}

#[derive(Default)]
struct Cache {
    keys: Jwks,
    fetched_at: Option<Instant>,
}

#[derive(Debug, Error)]
enum FetchError {
    #[error("the key set request took longer than {FETCH_TIMEOUT:?}")]
    Timeout,

    #[error("the key set request failed")]
    Request(#[from] reqwest::Error),

    #[error("the key set response is invalid")]
    Invalid(#[from] JwksError),
}

impl JwksSource {
    pub fn new(url: Url) -> Result<Self, reqwest::Error> {
        Ok(Self {
            client: reqwest::Client::builder().build()?,
            url,
            refetch_after: REFETCH_AFTER,
            cache: tokio::sync::Mutex::default(),
        })
    }

    #[cfg(test)]
    fn with_refetch_after(self, refetch_after: Duration) -> Self {
        Self {
            refetch_after,
            ..self
        }
    }

    async fn fetch(&self) -> Result<Jwks, FetchError> {
        let request = async {
            let response = self
                .client
                .get(self.url.clone())
                .send()
                .await?
                .error_for_status()?;
            response.bytes().await
        };
        let body = tokio::time::timeout(FETCH_TIMEOUT, request)
            .await
            .map_err(|_| FetchError::Timeout)??;
        Ok(Jwks::from_json(&body)?)
    }
}

impl KeySource for JwksSource {
    async fn key(&self, kid: &str) -> Result<Option<DecodingKey>, KeySourceError> {
        let mut cache = self.cache.lock().await;
        if let Some(key) = cache.keys.get(kid) {
            return Ok(Some(key));
        }
        if cache
            .fetched_at
            .is_some_and(|at| at.elapsed() < self.refetch_after)
        {
            return Ok(None);
        }

        // A failed fetch doesn't count towards the limit: the next lookup tries
        // again, since only the frontend, which serves the key set, sends tokens.
        let keys = self.fetch().await.map_err(|err| {
            tracing::error!(error = ?err, url = %self.url, "couldn't fetch the token signing keys");
            KeySourceError::Unavailable
        })?;
        cache.keys = keys;
        cache.fetched_at = Some(Instant::now());
        Ok(cache.keys.get(kid))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };

    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    use super::*;
    use crate::identity::testing::TestKey;

    /// An HTTP server on a free local port that answers every request with
    /// `body` and counts the requests.
    async fn serve_jwks(body: String) -> (Url, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = Url::parse(&format!("http://{}/jwks", listener.local_addr().unwrap())).unwrap();
        let requests = Arc::new(AtomicUsize::new(0));
        let counted = requests.clone();
        tokio::spawn(async move {
            loop {
                let (mut stream, _) = listener.accept().await.unwrap();
                let mut request = [0; 1024];
                let _ = stream.read(&mut request).await.unwrap();
                counted.fetch_add(1, Ordering::SeqCst);
                let response = format!(
                    "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                    body.len(),
                );
                stream.write_all(response.as_bytes()).await.unwrap();
            }
        });
        (url, requests)
    }

    #[test]
    fn from_json_keeps_only_ed25519_keys() {
        let key = TestKey::new("ed");
        let json = format!(
            r#"{{"keys":[{},{{"kid":"rsa","kty":"RSA","alg":"RS256","n":"AQAB","e":"AQAB"}},{{"kid":"hmac","kty":"oct","k":"c2VjcmV0"}}]}}"#,
            key.jwk()
        );

        let jwks = Jwks::from_json(json.as_bytes()).unwrap();

        assert!(jwks.get("ed").is_some());
        assert!(jwks.get("rsa").is_none());
        assert!(jwks.get("hmac").is_none());
    }

    #[test]
    fn from_json_skips_a_key_of_the_wrong_length() {
        let json = r#"{"keys":[{"kid":"short","kty":"OKP","crv":"Ed25519","x":"AAAA"}]}"#;

        let jwks = Jwks::from_json(json.as_bytes()).unwrap();

        assert!(jwks.get("short").is_none());
    }

    #[test]
    fn from_json_rejects_a_document_without_keys() {
        let err = Jwks::from_json(b"{}").unwrap_err();

        assert!(matches!(err, JwksError::Malformed(_)));
    }

    #[tokio::test]
    async fn jwks_source_fetches_on_the_first_lookup_only() {
        let key = TestKey::new("k1");
        let (url, requests) = serve_jwks(key.jwks()).await;
        let source = JwksSource::new(url).unwrap();

        assert!(source.key("k1").await.unwrap().is_some());
        assert!(source.key("k1").await.unwrap().is_some());

        assert_eq!(requests.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn jwks_source_fetches_again_for_an_unknown_key() {
        let (url, requests) = serve_jwks(TestKey::new("k1").jwks()).await;
        let source = JwksSource::new(url)
            .unwrap()
            .with_refetch_after(Duration::ZERO);
        source.key("k1").await.unwrap();

        let found = source.key("rotated").await.unwrap();

        assert!(found.is_none());
        assert_eq!(requests.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn jwks_source_fetches_at_most_once_per_interval() {
        let (url, requests) = serve_jwks(TestKey::new("k1").jwks()).await;
        let source = JwksSource::new(url).unwrap();
        source.key("k1").await.unwrap();

        source.key("unknown-1").await.unwrap();
        source.key("unknown-2").await.unwrap();

        assert_eq!(requests.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn jwks_source_is_unavailable_when_the_key_set_is_unreachable() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = Url::parse(&format!("http://{}/jwks", listener.local_addr().unwrap())).unwrap();
        drop(listener);
        let source = JwksSource::new(url).unwrap();

        let err = source.key("k1").await.unwrap_err();

        assert!(matches!(err, KeySourceError::Unavailable));
    }
}

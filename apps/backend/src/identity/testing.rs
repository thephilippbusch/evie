//! Test helpers: a verified request for handler tests, and a signing key for
//! the verifier and the layer.
use std::time::{SystemTime, UNIX_EPOCH};

use backend_core::{Actor, UserId};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ed25519_dalek::{SigningKey, pkcs8::EncodePrivateKey};
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use serde_json::{Value, json};
use tonic::Request;

use super::{AUDIENCE, Jwks, StaticKeys, Verifier};

pub(crate) const ISSUER: &str = "https://evie.test";
pub(crate) const USER_ID: &str = "user-1";

/// The actor of [`request`].
pub(crate) fn actor() -> Actor {
    Actor::user(UserId::new(USER_ID).unwrap())
}

/// A request from a verified user, as the identity layer passes it to a
/// handler.
pub(crate) fn request<T>(message: T) -> Request<T> {
    let mut request = Request::new(message);
    request.extensions_mut().insert(actor());
    request
}

/// An Ed25519 key pair with a key ID, which signs tokens like BetterAuth.
pub(crate) struct TestKey {
    kid: String,
    signing: SigningKey,
}

impl TestKey {
    /// A key derived from `kid`, so two keys with different IDs differ.
    pub(crate) fn new(kid: &str) -> Self {
        let mut seed = [0; 32];
        for (byte, source) in seed.iter_mut().zip(kid.bytes().cycle()) {
            *byte = source;
        }
        Self {
            kid: kid.to_owned(),
            signing: SigningKey::from_bytes(&seed),
        }
    }

    /// Another key under the same key ID, for forged signatures.
    pub(crate) fn impostor(&self) -> Self {
        let seed = self.signing.to_bytes().map(|byte| !byte);
        Self {
            kid: self.kid.clone(),
            signing: SigningKey::from_bytes(&seed),
        }
    }

    /// The public key as a JWK, in the shape BetterAuth serves it.
    pub(crate) fn jwk(&self) -> Value {
        json!({
            "kid": self.kid,
            "kty": "OKP",
            "crv": "Ed25519",
            "alg": "EdDSA",
            "x": URL_SAFE_NO_PAD.encode(self.signing.verifying_key().as_bytes()),
        })
    }

    /// A key set with only this key, as JSON.
    pub(crate) fn jwks(&self) -> String {
        json!({ "keys": [self.jwk()] }).to_string()
    }

    /// A verifier that trusts only this key, for tokens from [`ISSUER`].
    pub(crate) fn verifier(&self) -> Verifier<StaticKeys> {
        let keys = Jwks::from_json(self.jwks().as_bytes()).unwrap();
        Verifier::new(StaticKeys::new(keys), ISSUER)
    }

    /// Signs `claims` with this key and its key ID.
    pub(crate) fn sign(&self, claims: &Value) -> String {
        let der = self.signing.to_pkcs8_der().unwrap();
        let mut header = Header::new(Algorithm::EdDSA);
        header.kid = Some(self.kid.clone());
        jsonwebtoken::encode(&header, claims, &EncodingKey::from_ed_der(der.as_bytes())).unwrap()
    }

    /// Signs the claims BetterAuth sets for [`USER_ID`], valid for 5 minutes.
    pub(crate) fn sign_valid(&self) -> String {
        self.sign(&claims())
    }
}

/// The claims of a valid token for [`USER_ID`]; tests change one of them.
pub(crate) fn claims() -> Value {
    json!({
        "sub": USER_ID,
        "iss": ISSUER,
        "aud": AUDIENCE,
        "exp": now() + 300,
    })
}

/// The current time in seconds since the Unix epoch, as JWTs count it.
pub(crate) fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs()
}

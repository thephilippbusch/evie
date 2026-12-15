use backend_core::{Actor, UserId};
use jsonwebtoken::{Algorithm, Validation, decode, decode_header};
use serde::Deserialize;
use thiserror::Error;

use super::{KeySource, KeySourceError};

/// The `aud` claim of the tokens the BFF signs for the backend. A fixed name on
/// both sides, in `apps/frontend/src/server/platform/auth/betterAuth.ts`.
pub const AUDIENCE: &str = "evie-backend";

#[derive(Debug, Error)]
pub enum VerifyError {
    #[error("the token header is malformed or names no key")]
    Malformed,

    #[error("the token isn't signed with EdDSA")]
    WrongAlgorithm,

    #[error("no signing key has the token's key id")]
    UnknownKey,

    #[error("the token is invalid")]
    Invalid(#[source] jsonwebtoken::errors::Error),

    #[error("the token has an empty subject")]
    EmptySubject,

    #[error("the signing keys are unavailable")]
    KeysUnavailable(#[from] KeySourceError),
}

#[derive(Deserialize)]
struct Claims {
    sub: String,
}

/// Checks the user JWTs the BFF signs with BetterAuth: an EdDSA signature by a
/// key from `keys`, the issuer, the audience [`AUDIENCE`], the expiry, and a
/// subject, which is the BetterAuth user ID.
pub struct Verifier<K> {
    keys: K,
    validation: Validation,
}

impl<K: KeySource> Verifier<K> {
    pub fn new(keys: K, issuer: &str) -> Self {
        let mut validation = Validation::new(Algorithm::EdDSA);
        validation.set_issuer(&[issuer]);
        validation.set_audience(&[AUDIENCE]);
        validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
        Self { keys, validation }
    }

    /// The actor the token was signed for.
    pub async fn verify(&self, token: &str) -> Result<Actor, VerifyError> {
        let header = decode_header(token).map_err(|_| VerifyError::Malformed)?;
        // Checked before the key lookup, so a forged header can't trigger a fetch.
        if header.alg != Algorithm::EdDSA {
            return Err(VerifyError::WrongAlgorithm);
        }
        let kid = header.kid.ok_or(VerifyError::Malformed)?;
        let key = self.keys.key(&kid).await?.ok_or(VerifyError::UnknownKey)?;

        let token =
            decode::<Claims>(token, &key, &self.validation).map_err(VerifyError::Invalid)?;

        let user_id = UserId::new(token.claims.sub).map_err(|_| VerifyError::EmptySubject)?;
        Ok(Actor::user(user_id))
    }
}

#[cfg(test)]
mod tests {
    use jsonwebtoken::{EncodingKey, Header};
    use serde_json::json;

    use super::*;
    use crate::identity::testing::{self, TestKey};

    /// Valid claims with one of them changed, signed with `key`.
    fn signed_with(key: &TestKey, name: &str, value: serde_json::Value) -> String {
        let mut claims = testing::claims();
        claims[name] = value;
        key.sign(&claims)
    }

    #[tokio::test]
    async fn verify_returns_the_user_of_a_valid_token() {
        let key = TestKey::new("k1");

        let actor = key.verifier().verify(&key.sign_valid()).await.unwrap();

        assert_eq!(actor, testing::actor());
    }

    #[tokio::test]
    async fn verify_rejects_an_expired_token() {
        let key = TestKey::new("k1");
        let token = signed_with(&key, "exp", json!(testing::now() - 3600));

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::Invalid(_)));
    }

    #[tokio::test]
    async fn verify_rejects_another_issuer() {
        let key = TestKey::new("k1");
        let token = signed_with(&key, "iss", json!("https://elsewhere.test"));

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::Invalid(_)));
    }

    #[tokio::test]
    async fn verify_rejects_another_audience() {
        let key = TestKey::new("k1");
        let token = signed_with(&key, "aud", json!("https://evie.test"));

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::Invalid(_)));
    }

    #[tokio::test]
    async fn verify_rejects_a_token_without_a_subject() {
        let key = TestKey::new("k1");
        let mut claims = testing::claims();
        claims.as_object_mut().unwrap().remove("sub");

        let err = key.verifier().verify(&key.sign(&claims)).await.unwrap_err();

        assert!(matches!(err, VerifyError::Invalid(_)));
    }

    #[tokio::test]
    async fn verify_rejects_an_empty_subject() {
        let key = TestKey::new("k1");
        let token = signed_with(&key, "sub", json!(""));

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::EmptySubject));
    }

    #[tokio::test]
    async fn verify_rejects_a_signature_by_another_key_with_the_same_id() {
        let trusted = TestKey::new("k1");
        let forged = trusted.impostor().sign_valid();

        let err = trusted.verifier().verify(&forged).await.unwrap_err();

        assert!(matches!(err, VerifyError::Invalid(_)));
    }

    #[tokio::test]
    async fn verify_rejects_an_unknown_key() {
        let trusted = TestKey::new("k1");
        let other = TestKey::new("k2");

        let err = trusted
            .verifier()
            .verify(&other.sign_valid())
            .await
            .unwrap_err();

        assert!(matches!(err, VerifyError::UnknownKey));
    }

    #[tokio::test]
    async fn verify_rejects_an_hs256_token() {
        let key = TestKey::new("k1");
        let mut header = Header::new(Algorithm::HS256);
        header.kid = Some("k1".to_owned());
        let token = jsonwebtoken::encode(
            &header,
            &testing::claims(),
            &EncodingKey::from_secret(b"a shared secret").unwrap(),
        )
        .unwrap();

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::WrongAlgorithm));
    }

    #[tokio::test]
    async fn verify_rejects_an_unsigned_token() {
        let key = TestKey::new("k1");
        let valid = key.sign_valid();
        let payload = valid.split('.').nth(1).unwrap();
        // {"alg":"none","kid":"k1"}, base64url-encoded, with no signature.
        let token = format!("eyJhbGciOiJub25lIiwia2lkIjoiazEifQ.{payload}.");

        let err = key.verifier().verify(&token).await.unwrap_err();

        assert!(matches!(err, VerifyError::Malformed));
    }

    #[tokio::test]
    async fn verify_rejects_garbage() {
        let key = TestKey::new("k1");

        let err = key.verifier().verify("not-a-token").await.unwrap_err();

        assert!(matches!(err, VerifyError::Malformed));
    }
}

//! The verified user behind each gRPC call. The BFF signs a short-lived JWT
//! for the signed-in user with BetterAuth and sends it as
//! `authorization: Bearer <jwt>`. [`IdentityLayer`] checks it against the
//! BetterAuth key set before any handler runs, and handlers read the user with
//! [`actor`].
mod jwks;
mod layer;
#[cfg(test)]
pub(crate) mod testing;
mod verifier;

use backend_core::Actor;
use tonic::{Request, Status};

pub use jwks::{Jwks, JwksError, JwksSource, KeySource, KeySourceError, StaticKeys};
pub(crate) use layer::IdentityLayer;
pub use verifier::{AUDIENCE, Verifier, VerifyError};

/// The verified user who sent `request`. Only public services lack one, so a
/// handler of a public service never calls this.
#[cfg_attr(
    not(test),
    expect(dead_code, reason = "the first user-scoped handler calls it")
)]
pub(crate) fn actor<T>(request: &Request<T>) -> Result<Actor, Status> {
    request
        .extensions()
        .get::<Actor>()
        .cloned()
        .ok_or_else(|| Status::unauthenticated("a valid user token is required"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn actor_reads_the_verified_user() {
        let actor = actor(&testing::request(())).unwrap();

        assert_eq!(actor, testing::actor());
    }

    #[test]
    fn actor_is_unauthenticated_without_a_verified_user() {
        let err = actor(&Request::new(())).unwrap_err();

        assert_eq!(err.code(), tonic::Code::Unauthenticated);
    }
}

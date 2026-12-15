use std::{
    future::Future,
    pin::Pin,
    sync::Arc,
    task::{Context, Poll},
};

use backend_core::Actor;
use http::{HeaderMap, header::AUTHORIZATION};
use tonic::Status;
use tower_layer::Layer;
use tower_service::Service;

use super::{KeySource, Verifier, VerifyError};

/// Requires a verified user on every gRPC call except those to the public
/// services. A call without a valid `authorization: Bearer <jwt>` header gets
/// `unauthenticated`, without the reason; a call with one reaches its handler
/// with the [`Actor`] in the request extensions, which `identity::actor` reads.
pub(crate) struct IdentityLayer<K> {
    verifier: Arc<Verifier<K>>,
    public_services: Arc<[&'static str]>,
}

impl<K> IdentityLayer<K> {
    /// `public_services` are full gRPC service names, such as
    /// `grpc.health.v1.Health`.
    pub(crate) fn new(verifier: Verifier<K>, public_services: &[&'static str]) -> Self {
        Self {
            verifier: Arc::new(verifier),
            public_services: public_services.into(),
        }
    }
}

impl<K> Clone for IdentityLayer<K> {
    fn clone(&self) -> Self {
        Self {
            verifier: self.verifier.clone(),
            public_services: self.public_services.clone(),
        }
    }
}

impl<S, K> Layer<S> for IdentityLayer<K> {
    type Service = RequireIdentity<S, K>;

    fn layer(&self, inner: S) -> Self::Service {
        RequireIdentity {
            inner,
            layer: self.clone(),
        }
    }
}

/// The service [`IdentityLayer`] wraps around the gRPC routes.
pub(crate) struct RequireIdentity<S, K> {
    inner: S,
    layer: IdentityLayer<K>,
}

impl<S: Clone, K> Clone for RequireIdentity<S, K> {
    fn clone(&self) -> Self {
        Self {
            inner: self.inner.clone(),
            layer: self.layer.clone(),
        }
    }
}

impl<S, K, ReqBody, ResBody> Service<http::Request<ReqBody>> for RequireIdentity<S, K>
where
    S: Service<http::Request<ReqBody>, Response = http::Response<ResBody>> + Clone + Send + 'static,
    S::Future: Send + 'static,
    K: KeySource,
    ReqBody: Send + 'static,
    ResBody: Default,
{
    type Response = S::Response;
    type Error = S::Error;
    type Future = Pin<Box<dyn Future<Output = Result<Self::Response, Self::Error>> + Send>>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.inner.poll_ready(cx)
    }

    fn call(&mut self, mut request: http::Request<ReqBody>) -> Self::Future {
        // `poll_ready` readied `self.inner`; the future takes that one and leaves a fresh clone.
        let clone = self.inner.clone();
        let mut inner = std::mem::replace(&mut self.inner, clone);

        if self.is_public(request.uri().path()) {
            return Box::pin(inner.call(request));
        }
        let verifier = self.layer.verifier.clone();
        Box::pin(async move {
            match authenticate(&verifier, request.headers()).await {
                Ok(actor) => {
                    request.extensions_mut().insert(actor);
                    inner.call(request).await
                }
                Err(status) => Ok(status.into_http()),
            }
        })
    }
}

impl<S, K> RequireIdentity<S, K> {
    /// Whether `path`, such as `/grpc.health.v1.Health/Check`, calls a public service.
    fn is_public(&self, path: &str) -> bool {
        let service = path
            .strip_prefix('/')
            .and_then(|path| path.split_once('/'))
            .map(|(service, _method)| service);
        service.is_some_and(|service| self.layer.public_services.contains(&service))
    }
}

async fn authenticate<K: KeySource>(
    verifier: &Verifier<K>,
    headers: &HeaderMap,
) -> Result<Actor, Status> {
    let token = headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .ok_or_else(unauthenticated)?;

    verifier.verify(token).await.map_err(|err| match err {
        VerifyError::KeysUnavailable(_) => Status::unavailable("try again later"),
        err => {
            tracing::debug!(error = %err, "rejected a call without a valid user token");
            unauthenticated()
        }
    })
}

/// The same answer for every rejected token, so callers learn nothing about why.
fn unauthenticated() -> Status {
    Status::unauthenticated("a valid user token is required")
}

#[cfg(test)]
mod tests {
    use std::{
        convert::Infallible,
        future::{Ready, ready},
    };

    use super::*;
    use crate::identity::testing::{self, TestKey};

    const PUBLIC: &str = "evie.ping.v1.PingService";

    /// The inner service: answers with the actor's user ID as the body, so
    /// tests see what reached it.
    #[derive(Clone)]
    struct EchoActor;

    impl Service<http::Request<()>> for EchoActor {
        type Response = http::Response<String>;
        type Error = Infallible;
        type Future = Ready<Result<Self::Response, Infallible>>;

        fn poll_ready(&mut self, _: &mut Context<'_>) -> Poll<Result<(), Infallible>> {
            Poll::Ready(Ok(()))
        }

        fn call(&mut self, request: http::Request<()>) -> Self::Future {
            let user = request
                .extensions()
                .get::<Actor>()
                .map(|actor| actor.user_id().to_string());
            ready(Ok(http::Response::new(user.unwrap_or_default())))
        }
    }

    async fn call(path: &str, authorization: Option<&str>) -> http::Response<String> {
        let key = TestKey::new("k1");
        let mut service = IdentityLayer::new(key.verifier(), &[PUBLIC]).layer(EchoActor);
        let mut request = http::Request::builder().uri(path);
        if let Some(value) = authorization {
            request = request.header(AUTHORIZATION, value);
        }
        service.call(request.body(()).unwrap()).await.unwrap()
    }

    fn grpc_status(response: &http::Response<String>) -> Option<tonic::Code> {
        Status::from_header_map(response.headers()).map(|status| status.code())
    }

    #[tokio::test]
    async fn passes_a_public_service_without_a_token() {
        let response = call("/evie.ping.v1.PingService/Ping", None).await;

        assert_eq!(grpc_status(&response), None);
        assert_eq!(response.body(), "");
    }

    #[tokio::test]
    async fn puts_the_actor_of_a_valid_token_into_the_extensions() {
        let token = TestKey::new("k1").sign_valid();

        let response = call("/evie.test.v1.Secret/Get", Some(&format!("Bearer {token}"))).await;

        assert_eq!(grpc_status(&response), None);
        assert_eq!(response.body(), testing::USER_ID);
    }

    #[tokio::test]
    async fn rejects_a_call_without_a_token() {
        let response = call("/evie.test.v1.Secret/Get", None).await;

        assert_eq!(grpc_status(&response), Some(tonic::Code::Unauthenticated));
    }

    #[tokio::test]
    async fn rejects_an_invalid_token() {
        let response = call("/evie.test.v1.Secret/Get", Some("Bearer not-a-token")).await;

        assert_eq!(grpc_status(&response), Some(tonic::Code::Unauthenticated));
    }

    #[tokio::test]
    async fn rejects_a_token_without_the_bearer_scheme() {
        let token = TestKey::new("k1").sign_valid();

        let response = call("/evie.test.v1.Secret/Get", Some(&token)).await;

        assert_eq!(grpc_status(&response), Some(tonic::Code::Unauthenticated));
    }

    #[tokio::test]
    async fn treats_a_service_name_prefix_as_not_public() {
        let response = call("/evie.ping.v1.PingServiceAdmin/Ping", None).await;

        assert_eq!(grpc_status(&response), Some(tonic::Code::Unauthenticated));
    }
}

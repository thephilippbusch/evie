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

        Ok(Response::new(PingResponse {
            version: result.version,
        }))
    }
}

#[cfg(test)]
mod tests {
    use backend_system::application::ports::PingResult;
    use ping_service_server::PingService;

    use super::*;

    struct Answers(&'static str);

    impl PingUseCase for Answers {
        async fn ping(&self) -> PingResult {
            PingResult {
                version: self.0.to_owned(),
            }
        }
    }

    #[tokio::test]
    async fn ping_answers_the_use_case_version() {
        let api = PingApi::new(Answers("1.2.3"));

        let response = api.ping(Request::new(PingRequest {})).await.unwrap();

        assert_eq!(response.into_inner().version, "1.2.3");
    }
}

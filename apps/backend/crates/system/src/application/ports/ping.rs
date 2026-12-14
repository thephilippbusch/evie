use std::future::Future;

/// Output of [`PingUseCase`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PingResult {
    pub version: String,
}

/// Answers that the backend runs, with its version.
pub trait PingUseCase: Send + Sync {
    fn ping(&self) -> impl Future<Output = PingResult> + Send;
}

use super::ports::{PingResult, PingUseCase};

/// Answers a ping with the version it was built with. The app crate passes its
/// own version, so a ping reports the backend's release, not this crate's.
pub struct Ping {
    version: String,
}

impl Ping {
    pub fn new(version: impl Into<String>) -> Self {
        Self {
            version: version.into(),
        }
    }
}

impl PingUseCase for Ping {
    async fn ping(&self) -> PingResult {
        PingResult {
            version: self.version.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn ping_returns_the_version_it_was_built_with() {
        let ping = Ping::new("1.2.3");

        let result = ping.ping().await;

        assert_eq!(
            result,
            PingResult {
                version: "1.2.3".to_owned()
            }
        );
    }
}

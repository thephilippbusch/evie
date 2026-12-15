use std::fmt;

use thiserror::Error;

/// The BetterAuth user ID. The backend stores it as an opaque value: it never
/// reads its format and keeps no foreign key to the `auth` schema.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct UserId(String);

#[derive(Debug, Error, PartialEq, Eq)]
pub enum UserIdError {
    #[error("the user id is empty")]
    Empty,
}

impl UserId {
    pub fn new(id: impl Into<String>) -> Result<Self, UserIdError> {
        let id = id.into();
        if id.is_empty() {
            return Err(UserIdError::Empty);
        }
        Ok(Self(id))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for UserId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_keeps_the_id_as_it_is() {
        let id = UserId::new("8Hq2xT0b").unwrap();

        assert_eq!(id.as_str(), "8Hq2xT0b");
    }

    #[test]
    fn new_rejects_an_empty_id() {
        let err = UserId::new("").unwrap_err();

        assert!(matches!(err, UserIdError::Empty));
    }
}

use crate::UserId;

/// Who performs a use case: for now always the signed-in user, verified by the
/// backend's gRPC adapter. Acting for someone else extends it later.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Actor {
    user_id: UserId,
}

impl Actor {
    /// The user acting for themselves.
    pub fn user(user_id: UserId) -> Self {
        Self { user_id }
    }

    /// The user who acts.
    pub fn user_id(&self) -> &UserId {
        &self.user_id
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_acts_as_the_given_user() {
        let user_id = UserId::new("user-1").unwrap();

        let actor = Actor::user(user_id.clone());

        assert_eq!(actor.user_id(), &user_id);
    }
}

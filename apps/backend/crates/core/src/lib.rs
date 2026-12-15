//! The shared kernel of the backend's bounded contexts: the types every
//! context uses, such as IDs, the `Actor` and time. It depends on no other
//! workspace crate. See `docs/architecture/README.md`.
mod actor;
mod user_id;

pub use actor::Actor;
pub use user_id::{UserId, UserIdError};

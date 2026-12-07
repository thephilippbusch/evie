//! The adapters of the `system` context, whose use cases live in the
//! `backend-system` crate.
mod grpc;

pub(crate) use grpc::PingApi;

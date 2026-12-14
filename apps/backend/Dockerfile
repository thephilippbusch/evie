# syntax=docker/dockerfile:1
# The backend's images, built from a moon scaffold of the backend. The build
# context is the repository root, since moon needs the whole workspace:
#   docker build -f apps/backend/Dockerfile --target serve .     # the gRPC server
#   docker build -f apps/backend/Dockerfile --target migrate .   # the backend migrations

#### BASE: proto and moon, for scaffolding and building. The Rust image has
#### rustup and every tool proto needs. moon comes at the version in
#### .prototools, and `moon docker setup` installs Rust from there too.
#### proto goes where moon looks for its own copy, so moon doesn't download it
#### again: keep PROTO_VERSION at the version moon installs.
FROM rust:1.99.1-trixie AS base
ARG PROTO_VERSION=0.62.2
WORKDIR /app
RUN mkdir -p "/root/.proto/tools/proto/${PROTO_VERSION}" \
    && curl -fsSL "https://github.com/moonrepo/proto/releases/download/v${PROTO_VERSION}/proto_cli-$(uname -m)-unknown-linux-gnu.tar.xz" \
       | tar -xJ --strip-components=1 -C "/root/.proto/tools/proto/${PROTO_VERSION}"
ENV PATH="/root/.proto/shims:/root/.proto/bin:/root/.proto/tools/proto/${PROTO_VERSION}:$PATH"
COPY .prototools ./
RUN proto install moon

#### SKELETON: the workspace manifests, and the sources of the backend and its
#### `dependsOn`. A change to another app doesn't rebuild the backend.
FROM base AS skeleton
COPY . .
RUN moon docker scaffold backend

#### BUILD: target/ is a cache mount, so the binaries are copied out in the
#### same step.
FROM base AS build
COPY --from=skeleton /app/.moon/docker/configs .
RUN moon docker setup
COPY --from=skeleton /app/.moon/docker/sources .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release --locked -p backend -p backend-migrations \
    && mkdir -p /out \
    && cp target/release/backend target/release/backend-migrations /out/

#### RUNTIME: the base of both images, on the same Debian release as the build
#### image, as a non-root user.
FROM debian:13.7-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home evie
USER evie

# One-shot: applies the pending backend migrations to the database in
# DATABASE_URL, as `moon run backend:migrate` does. The backend never migrates
# on start, so this runs before it.
FROM runtime AS migrate
COPY --from=build /out/backend-migrations /usr/local/bin/backend-migrations
ENTRYPOINT ["backend-migrations"]
CMD ["up"]

# The gRPC server. Last, so a build without --target builds it.
FROM runtime AS serve
COPY --from=build /out/backend /usr/local/bin/backend
ENV GRPC_ADDR=0.0.0.0:50051
EXPOSE 50051
ENTRYPOINT ["backend"]

# syntax=docker/dockerfile:1
# The frontend's images, built from a moon scaffold of the frontend. The build
# context is the repository root, since moon needs the whole workspace:
#   docker build -f apps/frontend/Dockerfile --target serve .     # the SolidStart server
#   docker build -f apps/frontend/Dockerfile --target migrate .   # the auth migrations

#### BASE: proto and moon, for scaffolding and building. The Rust image has
#### every tool proto needs. moon comes at the version in .prototools, and
#### `moon docker setup` installs bun from there too.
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

#### SKELETON: the workspace manifests, and the sources of the frontend and its
#### `dependsOn`. A change to another app doesn't rebuild the frontend.
FROM base AS skeleton
COPY . .
RUN moon docker scaffold frontend

#### BUILD: package bins such as vite start with `#!/usr/bin/env node`, so
#### `node` links to bun. The auth migrator compiles to one binary with bun
#### inside, for the migrate image.
FROM base AS build
COPY --from=skeleton /app/.moon/docker/configs .
RUN moon docker setup \
    && ln -s "$(proto bin bun)" /usr/local/bin/node
COPY --from=skeleton /app/.moon/docker/sources .
RUN moon run frontend:build \
    && mkdir -p /out \
    && cp "$(proto bin bun)" /out/bun \
    && cd apps/frontend \
    && bun build --compile scripts/migrateAuth.ts --outfile /out/auth-migrations

#### RUNTIME: the base of both images, on the same Debian release as the build
#### image, as a non-root user.
FROM debian:13.7-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home evie
USER evie

# One-shot: applies the pending auth migrations to the database in
# AUTH_DATABASE_URL, as `moon run frontend:migrate` does. auth-migrations reads
# drizzle/ from the working directory.
FROM runtime AS migrate
COPY --from=build /out/auth-migrations /usr/local/bin/auth-migrations
WORKDIR /app
COPY --from=build /app/apps/frontend/drizzle drizzle
ENTRYPOINT ["auth-migrations"]

# The build bundles the server and its dependencies into .output, so the
# image needs only bun and that folder. Last, so a build without --target
# builds it.
FROM runtime AS serve
COPY --from=build /out/bun /usr/local/bin/bun
WORKDIR /app
COPY --from=build /app/apps/frontend/.output .output
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
EXPOSE 3000
CMD ["bun", ".output/server/index.mjs"]

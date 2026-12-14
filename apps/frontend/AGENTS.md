# frontend

## Purpose

evie's SolidStart web app, used by everyone in the browser. Its server is the BFF: server functions and API routes are driving adapters on its use cases, and backend adapters call the backend over gRPC with Connect, using [`@evie/proto`](../../libs/proto/AGENTS.md). The API routes under `/api/v1/` serve the same logic as JSON to the mobile apps (_planned_).
For now it renders the ping page, which shows the backend's version, and the sign-up and sign-in pages, inside the app shell; it serves `GET /api/v1/ping` and BetterAuth's endpoints under `/api/auth/`.

## Structure

| Path                               | Contents                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app.tsx`                      | The root component: the router with the file routes, inside the app shell and the `I18nProvider`                                                                                                                                                                                                 |
| `src/routes/`                      | Routing only: pages (`index.tsx` is `/`) and API routes (`api/v1/ping.ts` is `GET /api/v1/ping`; `api/auth/[...auth].ts` serves BetterAuth's endpoints under `/api/auth/`)                                                                                                                       |
| `src/layouts/`                     | Layouts around pages, such as `AppShell.tsx` with the header and the main column                                                                                                                                                                                                                 |
| `src/components/<feature>/`        | Components of one feature, such as `components/ping/PingStatus.tsx`; the app shell's own in `components/shell/`, such as `LanguageSwitcher.tsx` and `AccountNav.tsx`; the sign-in and sign-up forms in `components/auth/`                                                                        |
| `src/i18n/`                        | German and English texts: the dictionaries, `I18nProvider` with `useI18n()`, and the locale from the `locale` cookie or `Accept-Language`                                                                                                                                                        |
| `src/stores/`                      | Solid stores between the UI and the server, such as `session.ts`: `createSession()` with the current user and the BetterAuth client's sign-in, sign-up and sign-out                                                                                                                              |
| `src/contexts/`, `src/primitives/` | Context providers and `create*` primitives (_planned_)                                                                                                                                                                                                                                           |
| `src/server/`                      | The BFF: everything that runs only on the server, in the layers of [`docs/architecture/`](../../docs/architecture/README.md); see below                                                                                                                                                          |
| `src/server/kernel/`               | Types every context shares: errors such as `BackendUnavailable` in `errors.ts`; `session.ts` with `UserId`, `SignedInUser` and the `Session` port; `Actor` (_planned_)                                                                                                                           |
| `src/server/platform/`             | Infrastructure: the backend transport, `callBackend`, `apiResponse`, and auth                                                                                                                                                                                                                    |
| `src/server/platform/auth/`        | BetterAuth: `betterAuth.ts` (the config), `authSchema.ts` (its Drizzle schema in the `auth` schema, generated), `authCli.ts` (for the BetterAuth CLI), `authDatabase.ts` (its connection pool), `authLive.ts` (the `Auth` service), `sessionLive.ts` (the kernel's `Session` port on BetterAuth) |
| `src/server/<context>/`            | One bounded context: `CONTEXT.md` (its description and glossary), `domain/` (if needed), `application/` (ports and use cases), `adapters/` (`backend/`, `functions/`, `http/`)                                                                                                                   |
| `src/server/system/`               | The `system` context: the ping use case, its backend adapter, its server function and `GET /api/v1/ping`; the example to copy                                                                                                                                                                    |
| `src/server/accounts/`             | The `accounts` context: the `CurrentUser` result and the `getCurrentUser` server function, which reads the session                                                                                                                                                                               |
| `src/server/runtime.ts`            | `appRuntime`, the composition root: one `ManagedRuntime` over every live layer                                                                                                                                                                                                                   |
| `src/entry-server.tsx`             | The HTML document rendered on the server, with `<html lang>` in the reader's locale                                                                                                                                                                                                              |
| `src/entry-client.tsx`             | Mounts the app in the browser                                                                                                                                                                                                                                                                    |
| `src/global.d.ts`                  | Loads the SolidStart types for the whole app                                                                                                                                                                                                                                                     |
| `public/`                          | Static files served as they are                                                                                                                                                                                                                                                                  |
| `drizzle/`, `drizzle.config.ts`    | The migrations of the `auth` schema, generated by drizzle-kit, and its config                                                                                                                                                                                                                    |
| `scripts/`                         | `migrateAuth.ts`, which applies the auth migrations, and the scripts of `codegen` and `check-codegen`                                                                                                                                                                                            |
| `Dockerfile`                       | The `serve` and `migrate` images, built from a moon scaffold                                                                                                                                                                                                                                     |
| `vite.config.ts`                   | Vite with the SolidStart, Tailwind CSS and Nitro plugins                                                                                                                                                                                                                                         |
| `tsconfig.json`                    | Compiler options for Solid and the `~/` alias for `src/`; extends the root `tsconfig.base.json`                                                                                                                                                                                                  |
| `.output/`                         | The production build (`bun .output/server/index.mjs`), not committed                                                                                                                                                                                                                             |

Biome and TypeScript are dev dependencies of the root `package.json`, and `biome.json` at the root configures Biome. Dependencies install into the root `bun.lock`.

## Configuration

The server reads these with Effect's `Config`. A missing one fails the first server function that needs it with a `ConfigError`.

| Variable             | Default  | Meaning                                                                                                                                                                                            |
| -------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BACKEND_URL`        | required | The backend's internal gRPC address, e.g. `http://backend:50051` in compose, `http://127.0.0.1:50051` local                                                                                        |
| `AUTH_DATABASE_URL`  | required | PostgreSQL URL as `evie_auth`, the owner of the `auth` schema, e.g. `postgres://evie_auth:evie_auth@127.0.0.1:5432/evie` local. Read by the server for BetterAuth, by `migrate` and by drizzle-kit |
| `BETTER_AUTH_SECRET` | required | Secret, at least 32 characters, that signs the session cookies. Generate one with `openssl rand -base64 32`; changing it signs everyone out                                                        |
| `BETTER_AUTH_URL`    | required | The app's public origin, e.g. `http://127.0.0.1:3000` local. BetterAuth accepts sign-in requests only from it, and sets Secure cookies when it is `https`                                          |

## Commands

`build`, `codegen`, `check-codegen`, `generate-migration` and `migrate` are defined in [`moon.yml`](moon.yml); `docker/build` and `docker/up` come from [`.moon/tasks/docker.yml`](../../.moon/tasks/docker.yml), shared by every app, and the other tasks from [`.moon/tasks/typescript.yml`](../../.moon/tasks/typescript.yml), shared by every TypeScript project.

| Command                                                 | What it does                                                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `moon run frontend:build`                               | Build the app for production with Vite                                                    |
| `moon run frontend:lint`                                | Lint with Biome, including the architecture plugins in `biome/plugins/`                   |
| `moon run frontend:check`                               | Run `lint`, `typecheck` and `check-codegen`, then check formatting and imports with Biome |
| `moon run frontend:typecheck`                           | Check the types with `tsc`                                                                |
| `moon run frontend:test`                                | Run the tests with `bun test`; the auth migration and session tests need Docker           |
| `moon run frontend:codegen`                             | Generate `authSchema.ts` from the BetterAuth config; needs Node on the `PATH`             |
| `moon run frontend:check-codegen`                       | Fail when `authSchema.ts` or `drizzle/` is stale; needs no database                       |
| `moon run frontend:generate-migration -- --name <name>` | Generate an auth migration in `drizzle/` from the changes to `authSchema.ts`              |
| `moon run frontend:migrate`                             | Apply the pending auth migrations to the database in `AUTH_DATABASE_URL`                  |
| `moon run frontend:format`                              | Format the code and organize imports with Biome                                           |
| `moon run frontend:docker/build`                        | Build the `frontend` and `frontend-migrate` images, and the backend images it needs       |
| `moon run frontend:docker/up`                           | Start the whole stack in Docker                                                           |

For a dev server, start PostgreSQL with `docker compose up -d postgres`, apply the migrations with `moon run :migrate`, run `cargo run` in `apps/backend/`, and in `apps/frontend/`:

```sh
BACKEND_URL=http://127.0.0.1:50051 \
  AUTH_DATABASE_URL=postgres://evie_auth:evie_auth@127.0.0.1:5432/evie \
  BETTER_AUTH_SECRET=local-dev-only-secret-never-use-in-production \
  BETTER_AUTH_URL=http://127.0.0.1:3000 \
  bun run dev --host 127.0.0.1 --port 3000
```

Open `http://127.0.0.1:3000`, the origin in `BETTER_AUTH_URL`; BetterAuth rejects sign-in from `localhost`.
Check an API route with `curl -i`, such as `curl -i http://127.0.0.1:3000/api/v1/ping`.
To run the app with the rest of the stack, run `moon run frontend:docker/up` and open `http://127.0.0.1:3000`. Build the images with `moon run frontend:docker/build`. [`Dockerfile`](Dockerfile) builds it from a moon scaffold, with the repository root as the context: its `serve` target runs `.output` with bun on port 3000, as the `frontend` service, and its `migrate` target applies the auth migrations as a one-shot `frontend-migrate` service in the `frontend` profile of `compose.yaml`; the frontend starts after it and the backend. `docker buildx bake frontend` builds both images of the `frontend` group in `docker-bake.hcl`.

## Local rules

- Follow the `typescript-conventions` skill: files in camelCase, component files in PascalCase; route files in kebab-case, because they name URLs.
- Keep server code, UI and routing apart:
  - `src/server/` holds all logic. It never imports from the UI folders.
  - Put server code in its bounded context and layer with the `clean-architecture` skill. `moon run frontend:lint` checks the imports with the Biome plugins in `biome/plugins/`; a new context also gets its override in the root `biome.json`.
  - Components and layouts import from `src/server/` only types from `application/`, `kernel/` or `adapters/functions/` (a server function's response), with `import type`. They never call server functions; they get data and callbacks as props. Stores in `src/stores/` may also call server functions and the BetterAuth client; layouts and routes use them and pass the data on.
  - Routes stay thin: a page loads data with a server function from `adapters/functions/` and passes it to components; an API route runs an `adapters/http/` effect with `appRuntime`.
- Write server code in idiomatic Effect with the `effect-service` skill. Call the backend with the `grpc-e2e` skill.
- Change the `auth` schema with the `drizzle-migration` skill: BetterAuth config, `codegen`, a reviewed migration. Never edit `authSchema.ts` or `drizzle/meta/` by hand.
- A use case's server function and API route are two driving adapters on the same inbound port, so the web app and the mobile apps share one logic. The API route lives under `src/routes/api/v1/`, answers JSON with `apiResponse` and picks the HTTP status from the result's `_tag`.
- Add packages with `bun add <pkg>` inside `apps/frontend/`; shared dev tools go in the root `package.json`.
- When the app uses a new library from `libs/`, add it to `dependsOn` in `moon.yml`. `moon docker scaffold` copies only the sources of the app and its `dependsOn` into the image.
- UI primitives, design tokens and `cn` come from [`@evie/ui`](../../libs/ui/AGENTS.md), each through its subpath, such as `@evie/ui/button`. Add a missing component there with the `ui-component` skill, not here.
- Every text the UI shows comes from the dictionaries in `src/i18n/`, in German and English. Add or change one with the `i18n-text` skill. API routes return no texts; one that has to picks the language with `negotiateLocale` from `Accept-Language`, not from the `locale` cookie.
- Layout that only this app uses, such as the app shell, stays here.
- Keep touch targets at least 44 px (`min-h-11`) and build mobile-first: base classes for phones, `sm:` and up for larger screens.

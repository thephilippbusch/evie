# frontend

## Purpose

evie's SolidStart web app, used by everyone in the browser. Its server is the BFF: server functions run Effect services, and client services call the backend over gRPC with Connect, using [`@evie/proto`](../../libs/proto/AGENTS.md).
For now it renders one page inside the app shell, which shows the backend's version from the ping RPC.

## Structure

| Path                   | Contents                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `src/app.tsx`          | The root component: the router with the file routes, inside the app shell                       |
| `src/shell/`           | The app shell: the layout around every page, such as the header and the main column             |
| `src/routes/`          | File routes; `index.tsx` is `/`                                                                 |
| `src/<feature>/`       | One feature each: its client services, server functions and components, e.g. `src/ping/`        |
| `src/lib/`             | Server code no feature owns: `appRuntime`, the backend transport and `callBackend`              |
| `src/entry-server.tsx` | The HTML document rendered on the server                                                        |
| `src/entry-client.tsx` | Mounts the app in the browser                                                                   |
| `src/global.d.ts`      | Loads the SolidStart types for the whole app                                                    |
| `public/`              | Static files served as they are                                                                 |
| `vite.config.ts`       | Vite with the SolidStart, Tailwind CSS and Nitro plugins                                        |
| `tsconfig.json`        | Compiler options for Solid and the `~/` alias for `src/`; extends the root `tsconfig.base.json` |
| `.output/`             | The production build (`bun .output/server/index.mjs`), not committed                            |

Biome and TypeScript are dev dependencies of the root `package.json`, and `biome.json` at the root configures Biome. Dependencies install into the root `bun.lock`.

## Configuration

The server reads these with Effect's `Config`. A missing one fails the first server function that needs it with a `ConfigError`.

| Variable      | Default  | Meaning                                                                                                     |
| ------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `BACKEND_URL` | required | The backend's internal gRPC address, e.g. `http://backend:50051` in compose, `http://127.0.0.1:50051` local |

## Commands

`build` is defined in [`moon.yml`](moon.yml); `docker/build` and `docker/up` come from [`.moon/tasks/docker.yml`](../../.moon/tasks/docker.yml), shared by every app, and the other tasks from [`.moon/tasks/typescript.yml`](../../.moon/tasks/typescript.yml), shared by every TypeScript project.

| Command                          | What it does                                                             |
| -------------------------------- | ------------------------------------------------------------------------ |
| `moon run frontend:build`        | Build the app for production with Vite                                   |
| `moon run frontend:lint`         | Lint with Biome                                                          |
| `moon run frontend:check`        | Run `lint` and `typecheck`, then check formatting and imports with Biome |
| `moon run frontend:typecheck`    | Check the types with `tsc`                                               |
| `moon run frontend:test`         | Run the tests with `bun test`                                            |
| `moon run frontend:format`       | Format the code and organize imports with Biome                          |
| `moon run frontend:docker/build` | Build the `frontend` image and the backend images it needs               |
| `moon run frontend:docker/up`    | Start the whole stack in Docker                                          |

For a dev server, run `BACKEND_URL=http://127.0.0.1:50051 bun run dev` in `apps/frontend/`, next to `cargo run` in `apps/backend/`.
To run the app with the rest of the stack, run `moon run frontend:docker/up` and open `http://127.0.0.1:3000`. Build the images with `moon run frontend:docker/build`. The root `Dockerfile` builds it from a moon scaffold and runs `.output` with bun on port 3000.

## Local rules

- Follow the `typescript-conventions` skill.
- Write server code as Effect services, and server functions that run them, with the `effect-service` skill. Call the backend with the `grpc-e2e` skill.
- Add packages with `bun add <pkg>` inside `apps/frontend/`; shared dev tools go in the root `package.json`.
- When the app uses a new library from `libs/`, add it to `dependsOn` in `moon.yml`. `moon docker scaffold` copies only the sources of the app and its `dependsOn` into the image.
- UI primitives, design tokens and `cn` come from [`@evie/ui`](../../libs/ui/AGENTS.md), each through its subpath, such as `@evie/ui/button`. Add a missing component there with the `ui-component` skill, not here.
- Layout that only this app uses, such as the app shell, stays here.
- Keep touch targets at least 44 px (`min-h-11`) and build mobile-first: base classes for phones, `sm:` and up for larger screens.

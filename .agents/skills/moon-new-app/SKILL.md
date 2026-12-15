---
name: moon-new-app
description: Adds a deployable app to apps/ as a moon project and registers it for releases and image builds with the "Adding an app" checklist. Use when creating a new app, service, server or frontend that ships as its own Docker image.
---

# moon-new-app

An app is deployed as one Docker image. Code that only apps use belongs in a library: use the `moon-new-library` skill.

## Steps

1. Pick a short kebab-case name. It becomes the project ID. Check it's free: `moon query projects --id <name>` returns no projects.
2. Generate the project from the `app` template, first with `--dry-run` to see the files, then without:

   ```sh
   moon generate app --to apps/<name> --defaults -- \
     --name <name> --language rust \
     --description "<One sentence: what the app does and who uses it.>"
   ```

   For TypeScript, pass `--language typescript --package_version <version>` with the current version from `.release-please-manifest.json`. The moon MCP `generate` tool takes the same values as `variables`. The template writes `moon.yml`, `AGENTS.md`, the manifest and the entry point. The `apps/*` glob in `.moon/workspace.yml` makes the folder a project.

3. Add the symlink for Claude Code: `ln -s AGENTS.md apps/<name>/CLAUDE.md`.
4. Join the language's workspace:
   - Rust: add `apps/<name>` to `members` in the root `Cargo.toml`, then run `cargo update --workspace` so `Cargo.lock` lists the crate. Every task runs with `--locked`.
   - TypeScript: run `bun install` at the root.
5. The project inherits its standard tasks from `.moon/tasks/`. Add only what's missing with the `moon-add-task` skill, such as a TypeScript app's `build`. List each new task under Commands in `AGENTS.md`.
6. Write the app's real code with the `rust-conventions` or `typescript-conventions` skill. Keep `AGENTS.md` current as it grows: Structure, Commands and Local rules, as the `authoring-skills` skill describes.
7. Work through the [Adding an app](#adding-an-app) checklist.
8. Check the result:
   - `moon project <name>` shows the source `apps/<name>`, the layer `application` and the tasks.
   - `moon check <name>` passes.
   - `moon run root:validate-agent-files` passes.

## Adding an app

Every app is released with the repository version and published as an image.

- [ ] **Docker image:** add `apps/<name>/Dockerfile`, shaped like the backend's for Rust and the frontend's for TypeScript. It builds with the repository root as the context and has these stages: `base` with proto and moon; `skeleton` from `base`, which runs `moon docker scaffold <name>` to copy the manifests and the sources of the app and its `dependsOn`; `build` from `base`, which runs `moon docker setup` to install the tools at the versions in `.prototools`, then builds; `runtime`, a slim image with the non-root `evie` user; and the `serve` target from `runtime`, last in the file, which holds only the built output. Never list libraries in the `Dockerfile`; keep `dependsOn` in `moon.yml` complete instead. If the app owns a database schema, add a one-shot `migrate` target from `runtime` with only its migration tool, like the backend's, and a `migrate` task to `moon.yml` that applies the same migrations. List `docker build -f apps/<name>/Dockerfile --target <target> .` for each target in the comment at the top of the `Dockerfile`, and check it with that command.
- [ ] **Bake:** add a `target` block per image of the app to the root `docker-bake.hcl`, with its `cache-from` and `cache-to`, like `frontend`. If the app has more than one image, such as a `<name>-migrate` service, add a `group` named after the app with all of them, like `backend`. Check that `docker buildx bake --print <name>` lists them.
- [ ] **CI image build:** nothing to add. The app inherits `docker/build` and `docker/up` from `.moon/tasks/docker.yml`, and the `Build images` CI job passes the affected apps to buildx bake as targets.
- [ ] **Local stack:** add the app as a service to the root `compose.yaml`, shaped like the `backend` and `frontend` services: `profiles` with `<name>`, also added to the services it calls that have a profile; `build` with `context: .`, `dockerfile: apps/<name>/Dockerfile` and `target: serve`; the `environment` the app needs; and `depends_on` for the services it calls. Publish a host port only if a person opens the app, and bind it to `127.0.0.1`. A `migrate` target gets its own `<name>-migrate` service in the app's profiles, with `target: migrate`, shaped like `backend-migrate`: only the database URL of the schema's owner role, and `depends_on` a healthy `postgres`; the app waits for it with `condition: service_completed_successfully`. Check that `moon run <name>:docker/build` and `moon run <name>:docker/up` start it.
- [ ] **Release version:** add the app's manifest to `extra-files` in `release-please-config.json`, so every release writes the version to it: a `package.json` directly; a Rust crate takes `version.workspace = true` from the root `Cargo.toml`, and its `Cargo.lock` entry is a toml extra-file too, so the lockfile changes in the same release commit. Entries in [references/release-version.md](references/release-version.md).
- [ ] **Image publishing:** nothing to add. The images to publish are those of every app with a `docker/build` task, the same set the `Build images` CI job builds on a push to `main`. Publishing them on every release is #42.
- [ ] **Repo map:** name the app in the `apps/` row of the root `AGENTS.md`.

## Output

A new project in `apps/<name>/`, generated from the `app` template, with a `CLAUDE.md` symlink, listed by `moon projects`, and every checklist item done or marked as waiting for its issue.

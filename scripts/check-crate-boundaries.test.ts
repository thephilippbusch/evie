// Tests check-crate-boundaries.sh in temporary cargo workspaces of path crates,
// so no test needs the network. A path crate named `tokio` stands in for the
// real one: cargo-deny bans crates by name.

import { afterEach, describe, expect, test } from "bun:test";
import { delimiter, dirname, join, relative } from "node:path";
import {
  createTempRepo,
  type Output,
  REPO_ROOT,
  removeTempDirs,
  run,
  SCRIPTS_DIR,
  type TempRepo,
} from "./test-repo";

afterEach(removeTempDirs);

const CRATES = "apps/backend/crates";

/** The first cargo and cargo-deny runs on a cold CI runner take seconds, past bun's 5 s default. */
const CARGO_TIMEOUT_MS = 30_000;

/** The cargo-deny binary that proto pinned, since proto's shim needs the repository's .prototools. */
const cargoDenyDir = (): string => {
  const output = run(["proto", "bin", "cargo-deny"], { cwd: REPO_ROOT });
  const path = output.stdout.match(/\/[^"\s]*cargo-deny/)?.[0];
  if (path === undefined) throw new Error(`proto bin cargo-deny failed: ${output.stderr}`);
  return dirname(path);
};

const env = { ...process.env, PATH: `${cargoDenyDir()}${delimiter}${process.env.PATH ?? ""}` };

type Crate = {
  readonly dir: string;
  readonly name: string;
  readonly dependencies?: ReadonlyArray<string>;
  readonly devDependencies?: ReadonlyArray<string>;
};

const manifest = (crate: Crate, paths: ReadonlyMap<string, string>): string => {
  const entries = (names: ReadonlyArray<string> = []) =>
    names
      .map((name) => `${name} = { path = "${relative(crate.dir, paths.get(name) ?? "")}" }`)
      .join("\n");
  return [
    "[package]",
    `name = "${crate.name}"`,
    'version = "0.1.0"',
    'edition = "2024"',
    "",
    "[dependencies]",
    entries(crate.dependencies),
    "",
    "[dev-dependencies]",
    entries(crate.devDependencies),
    "",
  ].join("\n");
};

/** A workspace of `crates`, plus a `tokio` crate outside apps/backend/crates. */
const workspace = (crates: ReadonlyArray<Crate>): TempRepo => {
  const repo = createTempRepo();
  const all: ReadonlyArray<Crate> = [...crates, { dir: "vendor/tokio", name: "tokio" }];
  const paths = new Map(all.map((crate) => [crate.name, crate.dir]));
  repo.write(
    "Cargo.toml",
    `[workspace]\nresolver = "3"\nmembers = [${all.map((c) => `"${c.dir}"`).join(", ")}]\n`,
  );
  for (const crate of all) {
    repo.write(`${crate.dir}/Cargo.toml`, manifest(crate, paths));
    repo.write(`${crate.dir}/src/lib.rs`, "");
  }
  repo.copy(join(REPO_ROOT, CRATES, "deny.toml"), `${CRATES}/deny.toml`);
  const lock = run(["cargo", "generate-lockfile", "--offline"], { cwd: repo.path });
  if (lock.code !== 0) throw new Error(`cargo generate-lockfile failed: ${lock.stderr}`);
  return repo;
};

const check = (repo: TempRepo): Output =>
  run(["sh", join(SCRIPTS_DIR, "check-crate-boundaries.sh")], { cwd: repo.path, env });

const core: Crate = { dir: `${CRATES}/core`, name: "backend-core" };
const events = (more: Partial<Crate> = {}): Crate => ({
  dir: `${CRATES}/events`,
  name: "backend-events",
  dependencies: ["backend-core"],
  ...more,
});
const rides = (more: Partial<Crate> = {}): Crate => ({
  dir: `${CRATES}/rides`,
  name: "backend-rides",
  dependencies: ["backend-core"],
  ...more,
});

describe("check-crate-boundaries.sh", () => {
  test("passes when there is no crate yet", () => {
    const repo = createTempRepo();
    repo.write(`${CRATES}/deny.toml`, "");

    const output = check(repo);

    expect(output.code).toBe(0);
    expect(output.stdout).toContain("nothing to check");
  });

  test(
    "passes when contexts depend only on the kernel",
    () => {
      const output = check(workspace([core, events(), rides()]));

      expect(output.stderr).toBe("");
      expect(output.code).toBe(0);
    },
    CARGO_TIMEOUT_MS,
  );

  test(
    "fails when a context depends on another context",
    () => {
      const output = check(
        workspace([core, events(), rides({ dependencies: ["backend-core", "backend-events"] })]),
      );

      expect(output.code).toBe(1);
      expect(output.stderr).toContain(
        `${CRATES}/rides/Cargo.toml: depends on the workspace crate \`backend-events\`; a context crate depends only on \`backend-core\``,
      );
    },
    CARGO_TIMEOUT_MS,
  );

  test(
    "fails when the kernel depends on a workspace crate",
    () => {
      const output = check(
        workspace([{ ...core, dependencies: ["backend-events"] }, events({ dependencies: [] })]),
      );

      expect(output.code).toBe(1);
      expect(output.stderr).toContain("the kernel depends on none");
    },
    CARGO_TIMEOUT_MS,
  );

  test(
    "fails when a context depends on an infrastructure crate, even through another crate",
    () => {
      const output = check(
        workspace([
          core,
          { ...core, dir: "libs/helper", name: "helper", dependencies: ["tokio"] },
          events({ dependencies: ["backend-core", "helper"] }),
        ]),
      );

      expect(output.code).toBe(1);
      expect(output.stderr).toContain("crate 'tokio = 0.1.0' is explicitly banned");
    },
    CARGO_TIMEOUT_MS,
  );

  test(
    "allows infrastructure crates as dev-dependencies",
    () => {
      const output = check(workspace([core, events({ devDependencies: ["tokio"] })]));

      expect(output.stderr).toBe("");
      expect(output.code).toBe(0);
    },
    CARGO_TIMEOUT_MS,
  );
});

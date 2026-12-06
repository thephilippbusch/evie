import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  createTempDir,
  createTempRepo,
  REPO_ROOT,
  removeTempDirs,
  run,
  SCRIPTS_DIR,
  type TempRepo,
} from "./test-repo";

const SCRIPT = join(SCRIPTS_DIR, "format-staged.sh");
const UNFORMATTED = '{"a":1}';
const FORMATTED = '{ "a": 1 }\n';
// The JSON plugin the root dprint.json uses too, so it comes from dprint's cache.
const DPRINT_CONFIG =
  '{ "json": {}, "plugins": ["https://plugins.dprint.dev/json-0.26.0.wasm"] }\n';

/**
 * The dprint version from the root .prototools. proto ignores the untrusted
 * .prototools of a temporary repository, so a proto shim for dprint gets the
 * version from the environment.
 */
const DPRINT_VERSION =
  /^dprint = "(.+)"$/m.exec(readFileSync(join(REPO_ROOT, ".prototools"), "utf8"))?.[1] ?? "";

/** A PATH with git but without dprint. */
const PATH_WITHOUT_DPRINT = [dirname(Bun.which("git") ?? "/usr/bin/git"), "/usr/bin", "/bin"].join(
  ":",
);

const createRepo = (): TempRepo => {
  const repo = createTempRepo();
  repo.write("dprint.json", DPRINT_CONFIG);
  repo.git("add", "dprint.json");
  repo.git("commit", "--quiet", "-m", "chore: init");
  return repo;
};

const formatStaged = (cwd: string, env: Record<string, string | undefined> = process.env) =>
  run(["sh", SCRIPT], { cwd, env: { ...env, PROTO_DPRINT_VERSION: DPRINT_VERSION } });

const staged = (repo: TempRepo, path: string): string => repo.git("show", `:${path}`);

afterEach(removeTempDirs);

describe("format-staged.sh", () => {
  test("does nothing without staged files, even without dprint", () => {
    const repo = createRepo();
    repo.write("a.json", UNFORMATTED);

    const output = formatStaged(repo.path, { PATH: PATH_WITHOUT_DPRINT });

    expect(output.code).toBe(0);
    expect(repo.read("a.json")).toBe(UNFORMATTED);
  });

  test("fails when dprint is missing", () => {
    if (Bun.which("dprint", { PATH: PATH_WITHOUT_DPRINT })) return;
    const repo = createRepo();
    repo.write("a.json", UNFORMATTED);
    repo.git("add", "a.json");

    const output = formatStaged(repo.path, { PATH: PATH_WITHOUT_DPRINT });

    expect(output.code).toBe(1);
    expect(output.stderr).toContain("dprint is not available");
  });

  test("formats and stages fully staged files", () => {
    const repo = createRepo();
    repo.write("a.json", UNFORMATTED);
    repo.write("dir with space/ä.json", UNFORMATTED);
    repo.git("add", "a.json", "dir with space/ä.json");

    const output = formatStaged(repo.path);

    expect(output).toMatchObject({ code: 0 });
    for (const path of ["a.json", "dir with space/ä.json"]) {
      expect(repo.read(path)).toBe(FORMATTED);
      expect(staged(repo, path)).toBe(FORMATTED);
    }
  });

  test("only checks partly staged files and fails when they need formatting", () => {
    const repo = createRepo();
    repo.write("a.json", UNFORMATTED);
    repo.git("add", "a.json");
    repo.write("a.json", '{"a":2}');

    const output = formatStaged(repo.path);

    expect(output.code).toBe(1);
    expect(output.stderr).toContain(
      "These files are partly staged, so they were checked but not formatted.",
    );
    expect(repo.read("a.json")).toBe('{"a":2}');
    expect(staged(repo, "a.json")).toBe(UNFORMATTED);
  });

  test("passes partly staged files that are formatted", () => {
    const repo = createRepo();
    repo.write("a.json", FORMATTED);
    repo.git("add", "a.json");
    repo.write("a.json", '{ "a": 2 }\n');

    expect(formatStaged(repo.path)).toMatchObject({ code: 0 });
  });

  test("skips files dprint doesn't format and deleted files", () => {
    const repo = createRepo();
    repo.write("main.rs", "fn  main(){}");
    repo.git("add", "main.rs");
    repo.git("rm", "--quiet", "dprint.json");
    repo.write("dprint.json", DPRINT_CONFIG);

    expect(formatStaged(repo.path)).toMatchObject({ code: 0 });
    expect(staged(repo, "main.rs")).toBe("fn  main(){}");
  });

  test("passes on the exit code of a failing git", () => {
    const dir = createTempDir();
    const env = { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) };
    const git = run(["git", "diff", "--cached", "--name-only"], { cwd: dir, env });

    const output = formatStaged(dir, env);

    expect(git.code).not.toBe(0);
    expect(output.code).toBe(git.code);
  });
});

// Test helpers for the scripts' tests: temporary git repositories and a way
// to run a script and collect its output.

import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const SCRIPTS_DIR = import.meta.dir;
export const REPO_ROOT = join(SCRIPTS_DIR, "..");

export type Output = { readonly code: number; readonly stdout: string; readonly stderr: string };

export type RunOptions = {
  readonly cwd?: string;
  readonly stdin?: string;
  /** Replaces the environment; defaults to the test's own. */
  readonly env?: Readonly<Record<string, string | undefined>>;
};

/** Runs a command to its end and returns its exit code and output. */
export const run = (command: ReadonlyArray<string>, options: RunOptions = {}): Output => {
  const result = Bun.spawnSync([...command], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    stdin: options.stdin === undefined ? "ignore" : Buffer.from(options.stdin),
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    code: result.exitCode ?? -1,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
};

const tempDirs: string[] = [];

/** A new temporary directory, removed by `removeTempDirs`. */
export const createTempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "evie-scripts-"));
  tempDirs.push(dir);
  return dir;
};

/** Removes every directory `createTempDir` made. Call it in `afterEach`. */
export const removeTempDirs = (): void => {
  for (const dir of tempDirs.splice(0)) {
    // A test may have taken the permissions away.
    run(["chmod", "-R", "u+rwX", dir]);
    rmSync(dir, { recursive: true, force: true });
  }
};

export type TempRepo = {
  readonly path: string;
  readonly join: (path: string) => string;
  readonly write: (path: string, content: string) => void;
  readonly read: (path: string) => string;
  readonly symlink: (target: string, link: string) => void;
  readonly copy: (source: string, path: string) => void;
  readonly chmod: (path: string, mode: number) => void;
  readonly remove: (path: string) => void;
  /** Runs git in the repository, without the user's hooks or identity, and throws when it fails. */
  readonly git: (...args: ReadonlyArray<string>) => string;
};

const GIT_CONFIG = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "user.name=evie scripts tests",
  "-c",
  "user.email=evie-scripts@example.com",
  "-c",
  "commit.gpgSign=false",
];

/** A git repository on `main` in a temporary directory. */
export const createTempRepo = (): TempRepo => {
  const path = createTempDir();
  const at = (file: string): string => join(path, file);
  const git = (...args: ReadonlyArray<string>): string => {
    const output = run(["git", ...GIT_CONFIG, ...args], { cwd: path });
    if (output.code !== 0) throw new Error(`git ${args.join(" ")} failed: ${output.stderr}`);
    return output.stdout;
  };
  git("init", "--quiet", "--initial-branch=main");
  return {
    path,
    join: at,
    write: (file, content) => {
      mkdirSync(dirname(at(file)), { recursive: true });
      writeFileSync(at(file), content);
    },
    read: (file) => readFileSync(at(file), "utf8"),
    symlink: (target, link) => {
      mkdirSync(dirname(at(link)), { recursive: true });
      symlinkSync(target, at(link));
    },
    copy: (source, file) => {
      mkdirSync(dirname(at(file)), { recursive: true });
      copyFileSync(source, at(file));
    },
    chmod: (file, mode) => chmodSync(at(file), mode),
    remove: (file) => rmSync(at(file), { recursive: true, force: true }),
    git,
  };
};

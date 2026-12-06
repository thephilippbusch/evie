// Checks the dependency rule of docs/architecture/README.md: in the backend's
// context crates (their Cargo dependencies and module paths) and in the BFF's
// imports. Run by the root `check-architecture` task; prints one
// "<path>:<line>: <message>" per problem and exits 1 if there is any.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";

export type Problem = { readonly path: string; readonly line?: number; readonly message: string };

// --- Backend --------------------------------------------------------------

const BACKEND_CRATES = "apps/backend/crates";
const BACKEND_SRC = "apps/backend/src";
/** The kernel's folder in `apps/backend/crates/`, and its package name. */
const KERNEL_DIR = "core";
const KERNEL_CRATE = `backend-${KERNEL_DIR}`;

/**
 * Crates of the outer layers. Context crates may use them only as
 * dev-dependencies. tokio is among them: the runtime, timers and locks across
 * `.await` are infrastructure, so use cases rely on `std::future` and on driven
 * ports such as a clock.
 */
const INFRASTRUCTURE_CRATES = [
  /^tonic/,
  /^prost/,
  /^sea-orm/,
  /^sea-query/,
  /^sqlx/,
  /^evie-proto$/,
  /^tokio/,
  /^tower/,
  /^hyper/,
  /^axum/,
  /^reqwest/,
  /^testcontainers/,
];

type CargoDependency = {
  readonly name: string;
  readonly kind: string | null;
  readonly path?: string;
};

type CargoPackage = {
  readonly name: string;
  readonly manifest_path: string;
  readonly dependencies: ReadonlyArray<CargoDependency>;
};

/** The part of `cargo metadata --no-deps --format-version 1` the check reads. */
export type CargoMetadata = { readonly packages: ReadonlyArray<CargoPackage> };

const toPosix = (path: string): string => path.split(sep).join(posix.sep);

/** Context crates depend on the kernel only, and the kernel on no workspace crate. */
export const checkCargoMetadata = (root: string, metadata: CargoMetadata): Problem[] => {
  const problems: Problem[] = [];
  for (const pkg of metadata.packages) {
    const manifest = toPosix(relative(root, pkg.manifest_path));
    if (!manifest.startsWith(`${BACKEND_CRATES}/`)) continue;
    const isKernel = pkg.name === KERNEL_CRATE;
    for (const dependency of pkg.dependencies) {
      if (dependency.kind === "dev") continue;
      if (INFRASTRUCTURE_CRATES.some((pattern) => pattern.test(dependency.name))) {
        problems.push({
          path: manifest,
          message: `depends on \`${dependency.name}\`, an infrastructure crate; only the adapters in ${BACKEND_SRC} may use it`,
        });
      } else if (dependency.path !== undefined && (isKernel || dependency.name !== KERNEL_CRATE)) {
        problems.push({
          path: manifest,
          message: isKernel
            ? `depends on the workspace crate \`${dependency.name}\`; the kernel depends on none`
            : `depends on the workspace crate \`${dependency.name}\`; a context crate depends only on \`${KERNEL_CRATE}\``,
        });
      }
    }
  }
  return problems;
};

const SKIPPED_DIRS = new Set(["node_modules", "target", ".output", ".vinxi", ".git"]);

/** Every file below `dir`, as paths relative to `root` with `/` separators. */
const listFiles = (root: string, dir: string): string[] => {
  const absolute = join(root, dir);
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : listFiles(root, path);
    return entry.isFile() ? [path] : [];
  });
};

const listDirs = (root: string, dir: string): string[] => {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
};

const lineOf = (source: string, index: number): number => source.slice(0, index).split("\n").length;

/**
 * Blanks out `//` comments, keeping the line breaks so line numbers stay right.
 * A `//` inside a string, as in a URL, also cuts the rest of its line; the paths
 * the checks look for sit in `use` lines, which hold no strings.
 */
const stripRustComments = (source: string): string => source.replace(/(^|[^:"])\/\/[^\n]*/g, "$1");

/** A context crate's domain never names its application layer. */
const checkRustDomain = (root: string, crate: string): Problem[] =>
  listFiles(root, `${BACKEND_CRATES}/${crate}/src`)
    .filter((path) => /\/src\/domain(\.rs|\/.*\.rs)$/.test(path))
    .flatMap((path) => {
      const source = stripRustComments(readFileSync(join(root, path), "utf8"));
      return [...source.matchAll(/\b(?:crate|super)(?:::super)*::application\b/g)].map((match) => ({
        path,
        line: lineOf(source, match.index),
        message: "the domain layer uses the application layer; dependencies point inwards only",
      }));
    });

/** A context's adapters in the app crate never reach into another context's adapters. */
const checkRustAdapters = (
  root: string,
  context: string,
  contexts: ReadonlyArray<string>,
): Problem[] =>
  [`${BACKEND_SRC}/${context}.rs`, ...listFiles(root, `${BACKEND_SRC}/${context}`)]
    .filter((path) => path.endsWith(".rs") && existsSync(join(root, path)))
    .flatMap((path) => {
      const source = stripRustComments(readFileSync(join(root, path), "utf8"));
      return [...source.matchAll(/\bcrate::(\w+)/g)]
        .filter((match) => match[1] !== context && contexts.includes(match[1] ?? ""))
        .map((match) => ({
          path,
          line: lineOf(source, match.index),
          message: `the adapters of \`${context}\` use those of \`${match[1]}\`; go through a driven port and \`${match[1]}\`'s inbound port`,
        }));
    });

export const checkRustSources = (root: string): Problem[] => {
  const crates = listDirs(root, BACKEND_CRATES);
  const contexts = crates.filter((crate) => crate !== KERNEL_DIR);
  return [
    ...crates.flatMap((crate) => checkRustDomain(root, crate)),
    ...contexts.flatMap((context) => checkRustAdapters(root, context, contexts)),
  ];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isDependency = (value: unknown): value is CargoDependency =>
  isRecord(value) &&
  typeof value.name === "string" &&
  (value.kind === null || typeof value.kind === "string") &&
  (value.path === undefined || typeof value.path === "string");

const isPackage = (value: unknown): value is CargoPackage =>
  isRecord(value) &&
  typeof value.name === "string" &&
  typeof value.manifest_path === "string" &&
  Array.isArray(value.dependencies) &&
  value.dependencies.every(isDependency);

/** Reads the output of `cargo metadata`, failing with a clear message when its shape differs. */
export const parseCargoMetadata = (json: string): CargoMetadata => {
  const value: unknown = JSON.parse(json);
  if (!isRecord(value) || !Array.isArray(value.packages) || !value.packages.every(isPackage)) {
    throw new Error("cargo metadata returned an unexpected shape; check its format version");
  }
  return { packages: value.packages };
};

const readCargoMetadata = (root: string): CargoMetadata => {
  const result = Bun.spawnSync(["cargo", "metadata", "--no-deps", "--format-version", "1"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    throw new Error(`cargo metadata failed:\n${result.stderr.toString()}`);
  }
  return parseCargoMetadata(result.stdout.toString());
};

/** Checks the backend; `readMetadata` stands in for `cargo metadata` in tests. */
export const checkBackend = (
  root: string,
  readMetadata: (root: string) => CargoMetadata = readCargoMetadata,
): Problem[] => {
  // No context crate yet: nothing for cargo to check.
  if (listDirs(root, BACKEND_CRATES).length === 0) return [];
  return [...checkCargoMetadata(root, readMetadata(root)), ...checkRustSources(root)];
};

// --- BFF --------------------------------------------------------------------

const FRONTEND_SRC = "apps/frontend/src";
const SERVER = `${FRONTEND_SRC}/server`;
const ROUTES = `${FRONTEND_SRC}/routes/`;
const STORES = `${FRONTEND_SRC}/stores/`;
const LAYERS = ["domain", "application", "adapters"];

/**
 * The layout from before docs/architecture, which #137 moves. The check skips
 * these files and allows imports of them. Remove each entry once it is moved.
 */
const LEGACY = [
  `${SERVER}/api/`,
  `${SERVER}/backend/`,
  `${SERVER}/functions/`,
  `${SERVER}/services/`,
  `${FRONTEND_SRC}/routes/api/v1/ping.ts`,
];

type Place =
  | { readonly kind: "kernel" | "platform" | "runtime" | "legacy" | "ui" | "outside" | "stray" }
  | {
      readonly kind: "context";
      readonly context: string;
      readonly layer: string;
      readonly part: string;
    };

const SOURCE_EXTENSION = /\.(tsx?|jsx?|mts|cts)$/;

/** Where a file of the frontend sits in the architecture. */
const placeOf = (path: string): Place => {
  if (LEGACY.some((entry) => path === entry || path.startsWith(entry) || `${path}.ts` === entry)) {
    return { kind: "legacy" };
  }
  if (!path.startsWith(`${FRONTEND_SRC}/`)) return { kind: "outside" };
  if (!path.startsWith(`${SERVER}/`)) return { kind: "ui" };
  const [first = "", second = "", third = ""] = path.slice(SERVER.length + 1).split("/");
  if (first === "kernel" || first === "platform") return { kind: first };
  if (second === "")
    return first.replace(SOURCE_EXTENSION, "") === "runtime"
      ? { kind: "runtime" }
      : { kind: "stray" };
  return { kind: "context", context: first, layer: second, part: third };
};

type Import = { readonly specifier: string; readonly line: number; readonly typeOnly: boolean };

/**
 * Blanks out comments, keeping the line breaks so line numbers stay right. A
 * `//` right after `:` or a quote, as in a URL, is kept; a `//` deeper inside a
 * string still cuts the rest of its line, which can hide an import on that line.
 */
const stripTsComments = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

const isTypeOnlyClause = (clause: string): boolean => {
  const named = clause.match(/^\{([\s\S]*)\}$/);
  if (named === null) return false;
  const specifiers = (named[1] ?? "")
    .split(",")
    .map((specifier) => specifier.trim())
    .filter((specifier) => specifier !== "");
  return specifiers.length > 0 && specifiers.every((specifier) => specifier.startsWith("type "));
};

/** Static imports, re-exports, side-effect imports and dynamic imports of a TypeScript file. */
export const parseImports = (source: string): Import[] => {
  const code = stripTsComments(source);
  const imports: Import[] = [];
  for (const match of code.matchAll(
    /\b(?:import|export)\s+(type\s+)?([\w\s{},*$]*?)\s*from\s*["']([^"']+)["']/g,
  )) {
    imports.push({
      specifier: match[3] ?? "",
      line: lineOf(code, match.index),
      typeOnly: match[1] !== undefined || isTypeOnlyClause((match[2] ?? "").trim()),
    });
  }
  for (const match of code.matchAll(/\bimport\s*\(?\s*["']([^"']+)["']/g)) {
    imports.push({ specifier: match[1] ?? "", line: lineOf(code, match.index), typeOnly: false });
  }
  return imports;
};

type Target =
  | { readonly kind: "package"; readonly name: string }
  | { readonly kind: "file"; readonly place: Place };

const resolveImport = (from: string, specifier: string): Target => {
  if (specifier.startsWith("~/")) {
    return { kind: "file", place: placeOf(`${FRONTEND_SRC}/${specifier.slice(2)}`) };
  }
  if (specifier.startsWith(".")) {
    return {
      kind: "file",
      place: placeOf(posix.normalize(posix.join(posix.dirname(from), specifier))),
    };
  }
  const [scope = "", name = ""] = specifier.split("/");
  return { kind: "package", name: scope.startsWith("@") ? `${scope}/${name}` : scope };
};

const describe = (place: Place): string => {
  if (place.kind === "context") return `\`${place.context}/${place.layer}\``;
  if (place.kind === "runtime") return "`runtime.ts`";
  return place.kind === "ui" ? "the UI" : `\`${place.kind}/\``;
};

const INNER_PACKAGES = new Set(["effect"]);
const BROWSER_FORBIDDEN_PACKAGES = [/^@evie\/proto$/, /^@connectrpc\//];

/** Why `from` may not import `target`, or `undefined` when it may. */
const violation = (
  fromPath: string,
  from: Place,
  target: Target,
  typeOnly: boolean,
): string | undefined => {
  const isTest = /\.test\.tsx?$/.test(fromPath);
  if (target.kind === "package") {
    const inner = from.kind === "kernel" || (from.kind === "context" && from.layer !== "adapters");
    if (inner && !INNER_PACKAGES.has(target.name) && !(isTest && target.name === "bun:test")) {
      return `imports \`${target.name}\`; ${describe(from)} uses only \`effect\``;
    }
    if (
      from.kind === "ui" &&
      BROWSER_FORBIDDEN_PACKAGES.some((pattern) => pattern.test(target.name))
    ) {
      return `imports \`${target.name}\`; the browser never talks gRPC`;
    }
    return undefined;
  }
  const to = target.place;
  if (to.kind === "legacy" || to.kind === "outside") return undefined;
  const denied = `imports ${describe(to)}; dependencies point inwards only`;
  if (to.kind === "ui" && from.kind !== "ui") return "imports the UI; server code never does";
  switch (from.kind) {
    case "kernel":
      return to.kind === "kernel" ? undefined : denied;
    case "platform":
      return to.kind === "platform" || to.kind === "kernel" ? undefined : denied;
    case "runtime":
      return undefined;
    case "context": {
      if (to.kind === "context" && to.context !== from.context) {
        return `imports the context \`${to.context}\`; contexts talk only through ports`;
      }
      if (from.layer === "adapters") return undefined;
      if (to.kind === "kernel") return undefined;
      if (to.kind !== "context") return denied;
      const allowed = from.layer === "domain" ? ["domain"] : ["domain", "application"];
      return allowed.includes(to.layer) ? undefined : denied;
    }
    case "ui": {
      if (to.kind === "ui") return undefined;
      const isRoute = fromPath.startsWith(ROUTES);
      const isFunction =
        to.kind === "context" && to.layer === "adapters" && to.part === "functions";
      // Routes and stores call server functions; components and layouts only take their types.
      if (isFunction && (isRoute || fromPath.startsWith(STORES))) return undefined;
      if (isRoute && to.kind === "runtime") return undefined;
      if (isRoute && to.kind === "context" && to.layer === "adapters" && to.part === "http")
        return undefined;
      const typeSource =
        isFunction || to.kind === "kernel" || (to.kind === "context" && to.layer === "application");
      if (typeSource && typeOnly) return undefined;
      return typeSource
        ? `imports values from ${describe(to)}; components and layouts import only types from it, with \`import type\``
        : `imports ${describe(to)}; the UI calls server functions in \`adapters/functions/\`, and API routes also \`adapters/http/\` and \`runtime.ts\``;
    }
    default:
      return undefined;
  }
};

/** Why a file sits in the wrong place, or `undefined` when it sits right. */
const placeProblem = (place: Place): string | undefined => {
  if (place.kind === "stray") {
    return "sits directly in `src/server/`; put it in `kernel/`, `platform/` or a context";
  }
  if (place.kind === "context" && !LAYERS.includes(place.layer)) {
    return `sits outside a layer of \`${place.context}\`; put it in \`domain/\`, \`application/\` or \`adapters/\``;
  }
  return undefined;
};

export const checkFrontend = (root: string): Problem[] =>
  listFiles(root, FRONTEND_SRC)
    .filter((path) => SOURCE_EXTENSION.test(path) && !path.endsWith(".d.ts"))
    .flatMap((path): Problem[] => {
      const from = placeOf(path);
      if (from.kind === "legacy") return [];
      const misplaced = placeProblem(from);
      if (misplaced !== undefined) return [{ path, message: misplaced }];
      return parseImports(readFileSync(join(root, path), "utf8")).flatMap((entry) => {
        const message = violation(path, from, resolveImport(path, entry.specifier), entry.typeOnly);
        return message === undefined ? [] : [{ path, line: entry.line, message }];
      });
    });

// --- Main -------------------------------------------------------------------

export const checkArchitecture = (root: string): Problem[] => [
  ...checkBackend(root),
  ...checkFrontend(root),
];

const format = (problem: Problem): string =>
  `${problem.path}${problem.line === undefined ? "" : `:${problem.line}`}: ${problem.message}`;

if (import.meta.main) {
  const problems = checkArchitecture(process.cwd());
  for (const problem of problems) console.error(format(problem));
  if (problems.length > 0) {
    console.error(
      `${problems.length} architecture problem(s) found; see docs/architecture/README.md`,
    );
    process.exit(1);
  }
  console.log("architecture: no problems found");
}

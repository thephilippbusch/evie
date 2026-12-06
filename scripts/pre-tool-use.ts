// Claude Code PreToolUse guardrails, run by scripts/pre-tool-use.sh, which
// .claude/settings.json registers for the Edit, Write, MultiEdit, NotebookEdit
// and Bash tools.
//
// A tool call is blocked (exit 2, the reason on stderr) when it would:
//   - edit a path listed in .claude/hooks/protected-paths.txt,
//   - force-push or push to `main`,
//   - run `drizzle-kit push` (humans run it in local dev),
//   - read or touch `.env` files, keys or other secrets,
//   - write to a protected path through the shell.
// It backs up the deny rules in .claude/settings.json, which match only the
// command text as written; this hook also parses compound commands, `sh -c`,
// `git -C`, refspecs and the current branch.
//
// Claude Code lets a call through on any exit code but 2, so every failure,
// such as unreadable input or a crash, blocks the call.
//
// Try it:
//   echo '{"tool_name":"Bash","tool_input":{"command":"git push -f"}}' \
//     | scripts/pre-tool-use.sh; echo "exit $?"

import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const PROTECTED_PATHS = ".claude/hooks/protected-paths.txt";
const RULES_FILE = join(import.meta.dir, "..", PROTECTED_PATHS);

const MSG_FORCE =
  "force-pushing is not allowed (AGENTS.md rules). Push new commits instead of rewriting pushed history. If a force-push is really needed, ask the user to run it.";
const MSG_MAIN =
  "pushing to `main` is not allowed (AGENTS.md rules). Work on a branch, push that branch and open a PR.";
const MSG_DRIZZLE =
  "`drizzle-kit push` is for humans in local dev only. Generate a migration, review it and apply it with `moon run :migrate`, or ask the user to push their local database.";
const MSG_ASK = "If this file really needs a change, stop and ask the user.";

const MAX_DEPTH = 4;
const WRAPPERS = new Set([
  "sudo",
  "env",
  "nohup",
  "nice",
  "time",
  "timeout",
  "command",
  "builtin",
  "noglob",
  "exec",
  "xargs",
  "stdbuf",
  "if",
  "then",
  "else",
  "elif",
  "do",
  "while",
  "until",
  "!",
  "{",
]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const REDIRECTS = new Set([">", ">&", "<", "<&", "<<<"]);

/** Thrown to block the tool call; the message is the reason for the agent. */
class Blocked extends Error {}

type Rule = { readonly pattern: string; readonly reason: string };
type Rules =
  | { readonly _tag: "Loaded"; readonly rules: ReadonlyArray<Rule> }
  | { readonly _tag: "Unreadable"; readonly reason: string };

// ---------------------------------------------------------------------------
// Glob patterns, as bash matches them in `case`: `*` matches any text, `/`
// included, `?` one character, `[...]` a set, and `\` escapes.

const POSIX_CLASSES: Record<string, string> = {
  alnum: "\\p{L}\\p{N}",
  alpha: "\\p{L}",
  digit: "0-9",
  lower: "\\p{Ll}",
  upper: "\\p{Lu}",
  space: "\\s",
  blank: " \\t",
  punct: "!-\\/:-@\\[-`{-~",
  xdigit: "0-9A-Fa-f",
};

const escapeRegExp = (c: string): string => c.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
// Inside a set, `-` is special too.
const escapeSetChar = (c: string): string => c.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

/** The set after the `[` at `start`, as a RegExp class, and the index after its `]`. */
const parseBracket = (p: string, start: number): [string, number] | undefined => {
  let i = start;
  let out = "";
  if (p[i] === "!" || p[i] === "^") {
    out = "^";
    i++;
  }
  let first = true;
  while (i < p.length) {
    const c = p[i] ?? "";
    if (c === "]" && !first) return [`[${out}]`, i + 1];
    first = false;
    if (c === "[" && p[i + 1] === ":") {
      const end = p.indexOf(":]", i + 2);
      if (end !== -1) {
        out += POSIX_CLASSES[p.slice(i + 2, end)] ?? "";
        i = end + 2;
        continue;
      }
    }
    let ch = c;
    if (c === "\\") {
      i++;
      ch = p[i] ?? "";
      if (ch === "") return undefined;
    }
    const high = p[i + 2];
    if (p[i + 1] === "-" && high !== undefined && high !== "]") {
      out += `${escapeSetChar(ch)}-${escapeSetChar(high)}`;
      i += 3;
    } else {
      out += escapeSetChar(ch);
      i++;
    }
  }
  return undefined;
};

const globToRegExp = (pattern: string, ignoreCase: boolean): RegExp => {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] ?? "";
    if (c === "*") source += ".*";
    else if (c === "?") source += ".";
    else if (c === "[") {
      const set = parseBracket(pattern, i + 1);
      if (set) {
        source += set[0];
        i = set[1] - 1;
      } else source += "\\[";
    } else if (c === "\\" && i + 1 < pattern.length) {
      i++;
      source += escapeRegExp(pattern[i] ?? "");
    } else source += escapeRegExp(c);
  }
  return new RegExp(`^${source}$`, ignoreCase ? "isu" : "su");
};

const matches = (pattern: string, text: string, ignoreCase = false): boolean =>
  globToRegExp(pattern, ignoreCase).test(text);

// ---------------------------------------------------------------------------
// Paths

const isDir = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const git = (dir: string, args: ReadonlyArray<string>): string | undefined => {
  const result = Bun.spawnSync(["git", "-C", dir, ...args], {
    stdin: "ignore",
    stderr: "ignore",
  });
  return result.success ? result.stdout.toString().replace(/\n+$/, "") : undefined;
};

/**
 * The absolute form of `path`, relative to `base`, with `.`, `..` and `//`
 * removed and the deepest existing directory resolved through symlinks
 * (`/tmp` becomes `/private/tmp`). `~/` starts at `home`.
 */
const absolute = (path: string, base: string, home: string): string => {
  // Only the first line counts, as with `read` in a shell.
  const line = path.split("\n")[0] ?? "";
  const joined = line.startsWith("/")
    ? line
    : line.startsWith("~/")
      ? `${home}/${line.slice(2)}`
      : `${base}/${line}`;
  const parts: string[] = [];
  for (const part of joined.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  const normal = `/${parts.join("/")}`;
  let dir = normal;
  while (dir !== "/" && !isDir(dir)) {
    dir = dir.slice(0, dir.lastIndexOf("/")) || "/";
  }
  let rest = normal.slice(dir.length);
  if (dir === "/" && rest !== "" && !rest.startsWith("/")) rest = `/${rest}`;
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    real = dir;
  }
  return `${real === "/" ? "" : real}${rest}`;
};

const readRules = (): Rules => {
  let content: string;
  try {
    content = readFileSync(RULES_FILE, "utf8");
  } catch (error) {
    return { _tag: "Unreadable", reason: error instanceof Error ? error.message : String(error) };
  }
  const rules = content
    .split(/\r?\n/)
    .map((line) => line.trimStart())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const pattern = line.split(/\s/, 1)[0] ?? "";
      const reason = line.slice(pattern.length).trimStart();
      return { pattern: pattern.replace(/^\//, ""), reason };
    });
  return { _tag: "Loaded", rules };
};

const ruleMatches = (pattern: string, rel: string, name: string): boolean => {
  if (pattern.endsWith("/")) return matches(`${pattern}*`, rel, true);
  if (pattern.includes("/")) {
    // "**/" also matches no directory.
    let zero = pattern.replace(/^\*\*\//, "");
    while (zero.includes("/**/")) zero = zero.replace("/**/", "/");
    return matches(pattern, rel, true) || matches(zero, rel, true);
  }
  return matches(pattern, name, true);
};

/**
 * Blocks when `path` (absolute) is a protected path of the git repository it
 * lies in. A path outside any git repository is never protected. Without
 * readable rules, every path inside one is blocked, so a lost list fails closed.
 */
const checkProtected = (path: string, rules: Rules): void => {
  if (rules._tag === "Loaded" && rules.rules.length === 0) return;
  let dir = path.slice(0, Math.max(path.lastIndexOf("/"), 0));
  while (dir !== "" && !isDir(dir)) dir = dir.slice(0, Math.max(dir.lastIndexOf("/"), 0));
  const top = git(dir || "/", ["rev-parse", "--show-toplevel"]);
  if (top === undefined || !path.startsWith(`${top}/`)) return;
  if (rules._tag === "Unreadable") {
    throw new Blocked(
      `\`${RULES_FILE}\` could not be read (${rules.reason}), so the guardrails cannot tell which paths are protected. Ask the user to restore it.`,
    );
  }
  const rel = path.slice(top.length + 1);
  const name = rel.slice(rel.lastIndexOf("/") + 1);
  const rule = rules.rules.find((r) => ruleMatches(r.pattern, rel, name));
  if (rule) {
    const reason = rule.reason || "It must not be edited by hand.";
    throw new Blocked(
      `\`${rel}\` is protected (rule \`${rule.pattern}\` in ${PROTECTED_PATHS}). ${reason} ${MSG_ASK}`,
    );
  }
};

// ---------------------------------------------------------------------------
// Words

const baseName = (word: string): string => word.slice(word.lastIndexOf("/") + 1);

/** `NAME=value` */
const isAssignment = (word: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);

/** `10`, `1.5s` or `2m`, as `timeout` and `nice` take them. */
const isDuration = (word: string): boolean => /^[0-9.]+[smhd]?$/.test(word);

/** `-c`, `-lc`, `-ec` and the like. */
const isCommandFlag = (word: string): boolean => /^-[A-Za-z]*c[A-Za-z]*$/.test(word);

const NOT_SECRETS = [".env.example", ".env.sample", ".env.template", ".env.dist", "*.env.example"];
const SECRET_NAMES = [
  ".env*",
  "*.env",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "id_rsa*",
  "id_ed25519*",
  "id_ecdsa*",
];
const SECRET_PATHS = [
  "secrets/*",
  "*/secrets/*",
  "*/secrets",
  ".ssh",
  ".ssh/*",
  "*/.ssh",
  "*/.ssh/*",
  "*/.aws",
  "*/.aws/*",
];

/** Whether a shell word names a `.env` file, a key or credentials. */
const isSecret = (word: string): boolean => {
  // A regex such as '\.env', not a path.
  if (word.includes("\\")) return false;
  const target = (word.slice(word.lastIndexOf("=") + 1) || "").replace(/^@/, "");
  const name = baseName(target);
  if (NOT_SECRETS.some((p) => matches(p, name))) return false;
  return SECRET_NAMES.some((p) => matches(p, name)) || SECRET_PATHS.some((p) => matches(p, target));
};

const checkSecret = (word: string): void => {
  if (isSecret(word)) {
    throw new Blocked(
      `\`${word}\` looks like a secret (.env file, key or credentials). Agents never read, print, copy or edit secrets. Use \`.env.example\` for variable names, or ask the user.`,
    );
  }
};

// ---------------------------------------------------------------------------
// Bash: split the command into simple commands and words, honouring quotes,
// heredocs and comments, then check each simple command. Not a full shell
// parser: it errs on the side of finding more commands, not fewer.

/** The index of the last character of a heredoc body that starts after the newline at `i`. */
const skipHeredoc = (s: string, i: number, delimiter: string): number => {
  const rest = s.slice(i + 1);
  const firstLine = rest.split("\n")[0];
  if (firstLine === delimiter) return i + delimiter.length + 1;
  const end = rest.indexOf(`\n${delimiter}`);
  return end === -1 ? s.length : i + 1 + end + 1 + delimiter.length;
};

const createAnalyzer = (startCwd: string, home: string, rules: Rules) => {
  let cwd = startCwd;

  const checkWrite = (path: string): void => checkProtected(absolute(path, cwd, home), rules);

  const checkGit = (a: ReadonlyArray<string>, k: number): void => {
    const m = a.length;
    let j = k + 1;
    let gitDir = cwd;
    // Global options before the subcommand.
    while (j < m) {
      const w = a[j] ?? "";
      if (w === "-C") {
        gitDir = absolute(a[j + 1] ?? "", cwd, home);
        j += 2;
      } else if (["-c", "--git-dir", "--work-tree", "--namespace", "--config-env"].includes(w)) {
        j += 2;
      } else if (w.startsWith("-")) j++;
      else break;
    }
    if (a[j] !== "push") return;

    let force = false;
    let all = false;
    let options = true;
    const positional: string[] = [];
    for (j++; j < m; j++) {
      const w = a[j] ?? "";
      if (options) {
        if (w === "--") {
          options = false;
          continue;
        }
        if (
          ["--force", "--force-with-lease", "--force-if-includes"].includes(w) ||
          w.startsWith("--force-with-lease=")
        ) {
          force = true;
          continue;
        }
        if (["--mirror", "--all", "--branches"].includes(w)) {
          all = true;
          continue;
        }
        if (["-o", "--push-option", "--repo", "--receive-pack", "--exec"].includes(w)) {
          j++;
          continue;
        }
        if (REDIRECTS.has(w)) {
          j++;
          continue;
        }
        if (w.startsWith("--")) continue;
        if (w.startsWith("-")) {
          force ||= w.includes("f");
          continue;
        }
      }
      positional.push(w);
    }

    const refspecs = positional.slice(1);
    if (force) throw new Blocked(MSG_FORCE);
    if (refspecs.some((spec) => spec.startsWith("+"))) {
      throw new Blocked(`${MSG_FORCE} (a \`+\` refspec forces the update)`);
    }
    if (all) {
      throw new Blocked(
        `${MSG_MAIN} (\`--all\`, \`--branches\` and \`--mirror\` push \`main\` too)`,
      );
    }
    const branch = git(gitDir, ["branch", "--show-current"]) ?? "";
    if (refspecs.length === 0) {
      if (branch === "main") {
        throw new Blocked(`${MSG_MAIN} (you are on \`main\`, so a plain \`git push\` pushes it)`);
      }
      const upstream = git(gitDir, ["rev-parse", "--abbrev-ref", "@{push}"]) ?? "";
      if (matches("*/main", upstream)) {
        throw new Blocked(
          `${MSG_MAIN} (this branch pushes to \`${upstream}\`; push with an explicit branch name)`,
        );
      }
      return;
    }
    for (const spec of refspecs) {
      const unforced = spec.replace(/^\+/, "");
      let destination = unforced.slice(unforced.lastIndexOf(":") + 1);
      if (destination === "HEAD" || destination === "@") destination = branch;
      if (destination.replace(/^refs\/heads\//, "") === "main") throw new Blocked(MSG_MAIN);
    }
  };

  const checkSegment = (a: ReadonlyArray<string>, depth: number): void => {
    const m = a.length;
    // Every word: secrets, redirect targets, nested command substitutions.
    a.forEach((word, j) => {
      if (word === ">") checkWrite(a[j + 1] ?? "");
      else if (!REDIRECTS.has(word) && !/[\n \t]/.test(word)) checkSecret(word);
      const sub = word.indexOf("$(");
      const tick = word.indexOf("`");
      if (sub !== -1) analyze(word.slice(sub + 2), depth + 1);
      else if (tick !== -1) analyze(word.slice(tick + 1), depth + 1);
    });

    // Skip assignments, keywords and wrappers to find the command.
    let k = 0;
    while (k < m) {
      const w = a[k] ?? "";
      if (isAssignment(w)) {
        k++;
        continue;
      }
      if (WRAPPERS.has(baseName(w))) {
        k++;
        while (k < m && ((a[k] ?? "").startsWith("-") || isDuration(a[k] ?? ""))) k++;
        continue;
      }
      break;
    }
    if (k >= m) return;

    const command = baseName(a[k] ?? "");
    const args = a.slice(k + 1);
    if (command === "cd" || command === "pushd") {
      const dir = absolute(args[0] || home, cwd, home);
      if (isDir(dir)) cwd = dir;
    } else if (command === "git") {
      checkGit(a, k);
    } else if (SHELLS.has(command)) {
      const j = args.findIndex(isCommandFlag);
      if (j !== -1) analyze(args[j + 1] ?? "", depth + 1);
    } else if (command === "eval") {
      analyze(args.join(" "), depth + 1);
    } else if (["tee", "truncate", "rm", "mv"].includes(command)) {
      for (const w of args) if (!w.startsWith("-") && !REDIRECTS.has(w)) checkWrite(w);
    } else if (["cp", "install", "ln"].includes(command)) {
      checkWrite(a[m - 1] ?? "");
    } else if (command === "sed" || command === "perl") {
      if (args.some((w) => w.startsWith("-i") || w.startsWith("--in-place"))) {
        for (const w of args) if (!w.startsWith("-")) checkWrite(w);
      }
    }

    // drizzle-kit push, also through bunx, npx, bun x, pnpm dlx, ...
    let drizzleKit = false;
    for (const w of a.slice(k)) {
      const name = baseName(w);
      if (name === "drizzle-kit" || name.startsWith("drizzle-kit@")) drizzleKit = true;
      else if (name === "push" && drizzleKit) throw new Blocked(MSG_DRIZZLE);
    }
  };

  const analyze = (s: string, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    const n = s.length;
    let words: string[] = [];
    let word = "";
    let started = false;
    let quote = "";
    let heredoc = "";

    const flush = (): void => {
      if (started) words.push(word);
      word = "";
      started = false;
    };
    const segment = (): void => {
      if (words.length > 0) checkSegment(words, depth);
      words = [];
    };

    for (let i = 0; i < n; i++) {
      const c = s[i] ?? "";
      if (quote !== "") {
        if (c === quote) quote = "";
        else if (quote === '"' && c === "\\") {
          i++;
          word += s[i] ?? "";
        } else word += c;
        continue;
      }
      switch (c) {
        case "'":
        case '"':
          quote = c;
          started = true;
          break;
        case "\\":
          i++;
          if (s[i] !== "\n") word += s[i] ?? "";
          started = true;
          break;
        case " ":
        case "\t":
          flush();
          break;
        case "#":
          if (started) word += c;
          else while (i < n && s[i + 1] !== "\n") i++;
          break;
        case "\n":
          flush();
          segment();
          if (heredoc !== "") {
            i = skipHeredoc(s, i, heredoc);
            heredoc = "";
          }
          break;
        case ";":
        case "|":
        case "(":
        case ")":
        case "`":
          flush();
          segment();
          break;
        case "&":
          flush();
          if (s[i + 1] !== ">") segment();
          break;
        case "$":
          if (s[i + 1] === "(") {
            flush();
            segment();
            i++;
          } else {
            word += c;
            started = true;
          }
          break;
        case ">":
        case "<": {
          // `2>` and the like: the number belongs to the redirect.
          if (/^[0-9]+$/.test(word)) {
            word = "";
            started = false;
          } else flush();
          if (c === "<" && s[i + 1] === "<") {
            if (s[i + 2] === "<") {
              // A here-string: the next word is data.
              i += 2;
              words.push("<<<");
            } else {
              // A heredoc: remember the delimiter, skip the body at the next newline.
              i += 2;
              if (s[i] === "-") i++;
              while (s[i] === " ") i++;
              heredoc = "";
              while (i < n && !" \t\n;|&)".includes(s[i] ?? "")) {
                if (s[i] !== "'" && s[i] !== '"') heredoc += s[i];
                i++;
              }
              i--;
            }
            break;
          }
          while (s[i + 1] === ">" || s[i + 1] === "|") i++;
          if (s[i + 1] === "&") {
            i++;
            words.push(`${c}&`);
          } else words.push(c);
          break;
        }
        default:
          word += c;
          started = true;
      }
    }
    flush();
    segment();
  };

  return (command: string): void => analyze(command, 0);
};

// ---------------------------------------------------------------------------

/** A JSON value as `jq -r '.x // empty'` prints it. */
const text = (value: unknown): string => {
  if (value === undefined || value === null || value === false) return "";
  const s = typeof value === "string" ? value : JSON.stringify(value);
  return s.replace(/\n+$/, "");
};

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const check = (raw: string): void => {
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new Blocked(
      "the hook input is not valid JSON, so the guardrails cannot check this call.",
    );
  }
  const home = process.env.HOME || homedir();
  const inputCwd = text(field(input, "cwd"));
  const cwd =
    inputCwd !== "" && isDir(inputCwd) ? inputCwd : process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const rules = readRules();
  const toolInput = field(input, "tool_input");

  switch (text(field(input, "tool_name"))) {
    case "Edit":
    case "Write":
    case "MultiEdit":
    case "NotebookEdit": {
      const path = text(field(toolInput, "file_path")) || text(field(toolInput, "notebook_path"));
      if (path !== "") checkProtected(absolute(path, cwd, home), rules);
      return;
    }
    case "Bash":
      createAnalyzer(cwd, home, rules)(text(field(toolInput, "command")));
      return;
  }
};

try {
  check(await Bun.stdin.text());
} catch (error) {
  const reason =
    error instanceof Blocked ? error.message : "the guardrails crashed while checking this call.";
  console.error(`Blocked by scripts/pre-tool-use.ts: ${reason}`);
  if (!(error instanceof Blocked)) console.error(error);
  process.exit(2);
}

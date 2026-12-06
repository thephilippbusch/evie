// Checks skill directories against the Agent Skills spec
// (https://agentskills.io/specification), with the messages of the reference
// validator skills-ref. Run by validate-agent-files.sh.
//
// Usage: bun scripts/skill-spec.ts <skill-dir>...
//
// Prints one "<dir>/SKILL.md<TAB><message>" line per problem and exits 1 when
// there is one. Like skills-ref, which reads the frontmatter with strictyaml,
// it rejects flow style, anchors, aliases, tags and duplicate keys, and reads
// every scalar as a string.

import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const MAX_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;
const MAX_COMPATIBILITY_LENGTH = 500;
const ALLOWED_FIELDS = [
  "allowed-tools",
  "compatibility",
  "description",
  "license",
  "metadata",
  "name",
];

type Frontmatter = ReadonlyMap<string, unknown>;

/** Counts characters, not UTF-16 code units, as Python's len() does. */
const length = (s: string): number => [...s].length;

/** The value as strictyaml reads it: scalars become strings. */
const scalar = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
};

/** Rejects the YAML that strictyaml doesn't allow, which Bun.YAML accepts. */
const strictYamlError = (yaml: string): string | undefined => {
  const keys = new Set<string>();
  const lines = yaml.split("\n");
  // The indent of the key that opened a block scalar (| or >) whose lines are being skipped.
  let blockIndent: number | undefined;
  for (const [index, line] of lines.entries()) {
    const indent = line.length - line.trimStart().length;
    if (blockIndent !== undefined) {
      if (line.trim() === "" || indent > blockIndent) continue;
      blockIndent = undefined;
    }
    const value = /^\s*(?:-\s+|[^\s#'"][^:]*:\s+|[^\s#'"][^:]*:$)?(.*)$/.exec(line)?.[1] ?? "";
    if (/^[|>][-+0-9]*\s*(?:#.*)?$/.test(value)) {
      blockIndent = indent;
      continue;
    }
    const disallowed =
      value.startsWith("[") || value.startsWith("{")
        ? "flow style"
        : value.startsWith("&") || value.startsWith("*")
          ? "anchors and aliases"
          : value.startsWith("!")
            ? "tags"
            : undefined;
    if (disallowed) return `${disallowed} not allowed (line ${index + 1})`;
    const key = /^([^\s#'"-][^:]*):(?:\s|$)/.exec(line)?.[1];
    if (key !== undefined) {
      if (keys.has(key)) return `duplicate key '${key}'`;
      keys.add(key);
    }
  }
  return undefined;
};

/** The frontmatter's top-level keys, or the skills-ref error. */
const parseFrontmatter = (content: string): Frontmatter | string => {
  // skills-ref splits at the first two `---` anywhere in the file, not at
  // lines, so a `---` inside a value ends the frontmatter too.
  if (!content.startsWith("---")) return "SKILL.md must start with YAML frontmatter (---)";
  const rest = content.slice(3);
  const end = rest.indexOf("---");
  if (end === -1) return "SKILL.md frontmatter not properly closed with ---";
  const yaml = rest.slice(0, end);
  const strictError = strictYamlError(yaml);
  if (strictError) return `Invalid YAML in frontmatter: ${strictError}`;
  let parsed: unknown;
  try {
    parsed = Bun.YAML.parse(yaml);
  } catch (error) {
    return `Invalid YAML in frontmatter: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return "SKILL.md frontmatter must be a YAML mapping";
  }
  return new Map(Object.entries(parsed));
};

const validateName = (value: unknown, dir: string): ReadonlyArray<string> => {
  const raw = scalar(value);
  if (raw === undefined || raw.trim() === "") return ["Field 'name' must be a non-empty string"];
  const name = raw.trim().normalize("NFKC");
  const errors: string[] = [];
  if (length(name) > MAX_NAME_LENGTH) {
    errors.push(
      `Skill name '${name}' exceeds ${MAX_NAME_LENGTH} character limit (${length(name)} chars)`,
    );
  }
  if (name !== name.toLowerCase()) errors.push(`Skill name '${name}' must be lowercase`);
  if (name.startsWith("-") || name.endsWith("-")) {
    errors.push("Skill name cannot start or end with a hyphen");
  }
  if (name.includes("--")) errors.push("Skill name cannot contain consecutive hyphens");
  if (!/^[\p{L}\p{N}-]+$/u.test(name)) {
    errors.push(
      `Skill name '${name}' contains invalid characters. Only letters, digits, and hyphens are allowed.`,
    );
  }
  const dirName = basename(dir);
  if (dirName.normalize("NFKC") !== name) {
    errors.push(`Directory name '${dirName}' must match skill name '${name}'`);
  }
  return errors;
};

const validateDescription = (value: unknown): ReadonlyArray<string> => {
  const description = scalar(value);
  if (description === undefined || description.trim() === "") {
    return ["Field 'description' must be a non-empty string"];
  }
  const chars = length(description);
  return chars > MAX_DESCRIPTION_LENGTH
    ? [`Description exceeds ${MAX_DESCRIPTION_LENGTH} character limit (${chars} chars)`]
    : [];
};

const validateCompatibility = (value: unknown): ReadonlyArray<string> => {
  const compatibility = scalar(value);
  if (compatibility === undefined) return ["Field 'compatibility' must be a string"];
  const chars = length(compatibility);
  return chars > MAX_COMPATIBILITY_LENGTH
    ? [`Compatibility exceeds ${MAX_COMPATIBILITY_LENGTH} character limit (${chars} chars)`]
    : [];
};

/** The spec problems of one skill directory. */
const validateSkill = (dir: string): ReadonlyArray<string> => {
  const file = ["SKILL.md", "skill.md"].map((name) => join(dir, name)).find(existsSync);
  if (!file) return ["Missing required file: SKILL.md"];
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  } catch {
    return ["SKILL.md is not valid UTF-8"];
  }
  const frontmatter = parseFrontmatter(content.replace(/\r\n?/g, "\n"));
  if (typeof frontmatter === "string") return [frontmatter];

  const errors: string[] = [];
  const extra = [...frontmatter.keys()].filter((key) => !ALLOWED_FIELDS.includes(key)).sort();
  if (extra.length > 0) {
    const allowed = ALLOWED_FIELDS.map((field) => `'${field}'`).join(", ");
    errors.push(
      `Unexpected fields in frontmatter: ${extra.join(", ")}. Only [${allowed}] are allowed.`,
    );
  }
  if (frontmatter.has("name")) errors.push(...validateName(frontmatter.get("name"), dir));
  else errors.push("Missing required field in frontmatter: name");
  if (frontmatter.has("description")) {
    errors.push(...validateDescription(frontmatter.get("description")));
  } else errors.push("Missing required field in frontmatter: description");
  if (frontmatter.has("compatibility")) {
    errors.push(...validateCompatibility(frontmatter.get("compatibility")));
  }
  return errors;
};

let failed = false;
for (const arg of process.argv.slice(2)) {
  const dir = arg.replace(/\/+$/, "");
  for (const message of validateSkill(dir)) {
    console.log(`${dir}/SKILL.md\t${message}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);

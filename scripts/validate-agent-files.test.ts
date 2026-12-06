import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createTempRepo, removeTempDirs, run, SCRIPTS_DIR, type TempRepo } from "./test-repo";

const SCRIPT = join(SCRIPTS_DIR, "validate-agent-files.sh");

const SKILL =
  "---\nname: good\ndescription: Does one thing. Use when testing.\n---\n\n# Good\n\nRead [the reference](references/guide.md).\n";
const SUBAGENT =
  "---\nname: helper\ndescription: Helps.\ntools: Read\nskills:\n  - good\n---\n\nUse the `good` skill.\n";

/** A repository whose agent files pass every rule. */
const createValidRepo = (): TempRepo => {
  const repo = createTempRepo();
  repo.write(".agents/skills/good/SKILL.md", SKILL);
  repo.write(
    ".agents/skills/good/references/guide.md",
    "# Guide\n\nBack to [the skill](../SKILL.md#good), see [the root](/AGENTS.md).\n\n```md\n[in a fence](missing.md)\n```\n\nA span: `[x](missing.md)`. A URL: [site](https://example.com). An anchor: [top](#guide).\n",
  );
  repo.symlink("../.agents/skills", ".claude/skills");
  repo.write(".claude/agents/helper.md", SUBAGENT);
  repo.write(
    "AGENTS.md",
    "# Root\n\n[Project](apps/web/AGENTS.md), [a file with a space](docs/my%20notes.md).\n\n[ref]: <docs/my notes.md>\n",
  );
  repo.symlink("AGENTS.md", "CLAUDE.md");
  repo.write("apps/web/AGENTS.md", "# web\n");
  repo.symlink("AGENTS.md", "apps/web/CLAUDE.md");
  repo.write("docs/my notes.md", "notes\n");
  return repo;
};

const skill = (name: string, description: string, extra: string): string =>
  `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n# Skill\n`;

const lines = (count: number): string => "line\n".repeat(count);

const validate = (repo: TempRepo) => run(["sh", SCRIPT], { cwd: repo.path });

/** The "<path>: <message>" lines the script reports. */
const problems = (repo: TempRepo): ReadonlyArray<string> =>
  validate(repo)
    .stderr.split("\n")
    .filter((line) => line.includes(": ") && !line.includes("problem(s) found"));

/** One broken rule, injected into the valid repository. */
type Fault = {
  readonly name: string;
  readonly inject: (repo: TempRepo) => void;
  readonly path: string;
  readonly message: string;
};

const FAULTS: ReadonlyArray<Fault> = [
  {
    name: "skill without SKILL.md",
    inject: (r) => r.write(".agents/skills/empty/notes.txt", "x\n"),
    path: ".agents/skills/empty/SKILL.md",
    message: "Missing required file: SKILL.md",
  },
  {
    name: "skill without frontmatter",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", "# Good\n"),
    path: ".agents/skills/good/SKILL.md",
    message: "SKILL.md must start with YAML frontmatter (---)",
  },
  {
    name: "unclosed frontmatter",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", "---\nname: good\n"),
    path: ".agents/skills/good/SKILL.md",
    message: "SKILL.md frontmatter not properly closed with ---",
  },
  {
    name: "flow style in the frontmatter",
    inject: (r) =>
      r.write(".agents/skills/good/SKILL.md", skill("good", "x", "allowed-tools: [Read]\n")),
    path: ".agents/skills/good/SKILL.md",
    message: "Invalid YAML in frontmatter: flow style not allowed (line 4)",
  },
  {
    name: "an anchor in the frontmatter",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("good", "&a x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Invalid YAML in frontmatter: anchors and aliases not allowed",
  },
  {
    name: "a duplicate key in the frontmatter",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("good", "x", "name: good\n")),
    path: ".agents/skills/good/SKILL.md",
    message: "Invalid YAML in frontmatter: duplicate key 'name'",
  },
  {
    name: "frontmatter that isn't a mapping",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", "---\n- good\n---\n"),
    path: ".agents/skills/good/SKILL.md",
    message: "SKILL.md frontmatter must be a YAML mapping",
  },
  {
    name: "a key the spec doesn't allow",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("good", "x", "tools: Read\n")),
    path: ".agents/skills/good/SKILL.md",
    message:
      "Unexpected fields in frontmatter: tools. Only ['allowed-tools', 'compatibility', 'description', 'license', 'metadata', 'name'] are allowed.",
  },
  {
    name: "missing name",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", "---\ndescription: x\n---\n"),
    path: ".agents/skills/good/SKILL.md",
    message: "Missing required field in frontmatter: name",
  },
  {
    name: "empty name",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("''", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Field 'name' must be a non-empty string",
  },
  {
    name: "name over 64 characters",
    inject: (r) => {
      const name = "a".repeat(65);
      r.write(`.agents/skills/${name}/SKILL.md`, skill(name, "x", ""));
    },
    path: `.agents/skills/${"a".repeat(65)}/SKILL.md`,
    message: "exceeds 64 character limit (65 chars)",
  },
  {
    name: "uppercase name",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("Good", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Skill name 'Good' must be lowercase",
  },
  {
    name: "name with a leading hyphen",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("-good", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Skill name cannot start or end with a hyphen",
  },
  {
    name: "name with a double hyphen",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("go--od", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Skill name cannot contain consecutive hyphens",
  },
  {
    name: "name with an underscore",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("go_od", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message:
      "Skill name 'go_od' contains invalid characters. Only letters, digits, and hyphens are allowed.",
  },
  {
    name: "name that differs from the directory",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("other", "x", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Directory name 'good' must match skill name 'other'",
  },
  {
    name: "non-ASCII name the spec allows",
    inject: (r) => r.write(".agents/skills/café/SKILL.md", skill("café", "x", "")),
    path: ".agents/skills/café/SKILL.md",
    message: "skill name 'café' may only use a-z, 0-9 and single hyphens",
  },
  {
    name: "missing description",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", "---\nname: good\n---\n"),
    path: ".agents/skills/good/SKILL.md",
    message: "Missing required field in frontmatter: description",
  },
  {
    name: "empty description",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("good", "", "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Field 'description' must be a non-empty string",
  },
  {
    name: "description over 1024 characters",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", skill("good", "d".repeat(1025), "")),
    path: ".agents/skills/good/SKILL.md",
    message: "Description exceeds 1024 character limit (1025 chars)",
  },
  {
    name: "compatibility over 500 characters",
    inject: (r) =>
      r.write(
        ".agents/skills/good/SKILL.md",
        skill("good", "x", `compatibility: ${"c".repeat(501)}\n`),
      ),
    path: ".agents/skills/good/SKILL.md",
    message: "Compatibility exceeds 500 character limit (501 chars)",
  },
  {
    name: "compatibility that isn't a string",
    inject: (r) =>
      r.write(".agents/skills/good/SKILL.md", skill("good", "x", "compatibility:\n  os: linux\n")),
    path: ".agents/skills/good/SKILL.md",
    message: "Field 'compatibility' must be a string",
  },
  {
    name: "SKILL.md of 500 lines",
    inject: (r) => r.write(".agents/skills/good/SKILL.md", `${SKILL}${lines(500 - 8)}`),
    path: ".agents/skills/good/SKILL.md",
    message: "has 500 lines; the budget is under 500",
  },
  {
    name: "broken link in a skill reference",
    inject: (r) => r.write(".agents/skills/good/references/guide.md", "\n\n[gone](gone.md)\n"),
    path: ".agents/skills/good/references/guide.md:3",
    message: "broken link to gone.md",
  },
  {
    name: "broken root-relative link",
    inject: (r) => r.write("apps/web/AGENTS.md", "[gone](/nowhere/AGENTS.md)\n"),
    path: "apps/web/AGENTS.md:1",
    message: "broken link to /nowhere/AGENTS.md",
  },
  {
    name: "broken reference definition",
    inject: (r) => r.write("apps/web/AGENTS.md", "[gone]: ./gone.md\n"),
    path: "apps/web/AGENTS.md:1",
    message: "broken link to ./gone.md",
  },
  {
    name: "subagent of 100 lines",
    inject: (r) => r.write(".claude/agents/helper.md", `${SUBAGENT}${lines(100 - 9)}`),
    path: ".claude/agents/helper.md",
    message: "has 100 lines; the budget is under 100",
  },
  {
    name: "subagent without frontmatter",
    inject: (r) => r.write(".claude/agents/helper.md", "name: helper\n"),
    path: ".claude/agents/helper.md",
    message: "has no YAML frontmatter between --- lines",
  },
  {
    name: "subagent without a name",
    inject: (r) => r.write(".claude/agents/helper.md", "---\ndescription: x\n---\n"),
    path: ".claude/agents/helper.md",
    message: "frontmatter is missing 'name'",
  },
  {
    name: "subagent with an invalid name",
    inject: (r) =>
      r.write(".claude/agents/helper.md", "---\nname: Helper_1\ndescription: x\n---\n"),
    path: ".claude/agents/helper.md",
    message: "subagent name 'Helper_1' must be 1-64 chars of a-z, 0-9 and single hyphens",
  },
  {
    name: "subagent name that differs from the file name",
    inject: (r) => r.write(".claude/agents/helper.md", "---\nname: other\ndescription: x\n---\n"),
    path: ".claude/agents/helper.md",
    message: "subagent name 'other' must equal the file name 'helper'",
  },
  {
    name: "subagent without a description",
    inject: (r) => r.write(".claude/agents/helper.md", "---\nname: helper\ndescription: ''\n---\n"),
    path: ".claude/agents/helper.md",
    message: "frontmatter is missing a non-empty 'description'",
  },
  {
    name: "broken link in a subagent",
    inject: (r) => r.write(".claude/agents/helper.md", `${SUBAGENT}[gone](gone.md)\n`),
    path: ".claude/agents/helper.md:10",
    message: "broken link to gone.md",
  },
  {
    name: "AGENTS.md of 200 lines",
    inject: (r) => r.write("apps/web/AGENTS.md", lines(200)),
    path: "apps/web/AGENTS.md",
    message: "has 200 lines; the budget is under 200",
  },
  {
    name: "AGENTS.md without CLAUDE.md",
    inject: (r) => r.write("libs/x/AGENTS.md", "# x\n"),
    path: "libs/x/AGENTS.md",
    message: "has no CLAUDE.md beside it; add one with: ln -s AGENTS.md libs/x/CLAUDE.md",
  },
  {
    name: "CLAUDE.md as a regular file",
    inject: (r) => {
      r.write("libs/x/AGENTS.md", "# x\n");
      r.write("libs/x/CLAUDE.md", "# x\n");
    },
    path: "libs/x/CLAUDE.md",
    message: "must be a symlink to AGENTS.md, not a regular file",
  },
  {
    name: "CLAUDE.md pointing elsewhere",
    inject: (r) => {
      r.write("libs/x/AGENTS.md", "# x\n");
      r.symlink("../../AGENTS.md", "libs/x/CLAUDE.md");
    },
    path: "libs/x/CLAUDE.md",
    message: "must point to AGENTS.md in the same directory, not ../../AGENTS.md",
  },
  {
    name: "CLAUDE.md without an AGENTS.md",
    inject: (r) => r.symlink("AGENTS.md", "libs/x/CLAUDE.md"),
    path: "libs/x/CLAUDE.md",
    message: "points to AGENTS.md, which doesn't exist",
  },
  {
    name: "broken symlink",
    inject: (r) => r.symlink("nowhere", "docs/link"),
    path: "docs/link",
    message: "broken symlink to nowhere",
  },
  {
    name: ".claude/skills as a directory",
    inject: (r) => {
      r.remove(".claude/skills");
      r.write(".claude/skills/README.md", "x\n");
    },
    path: ".claude/skills",
    message: "must be a symlink to ../.agents/skills",
  },
  {
    name: ".claude/skills pointing elsewhere",
    inject: (r) => {
      r.remove(".claude/skills");
      r.symlink("../docs", ".claude/skills");
    },
    path: ".claude/skills",
    message: "must point to .agents/skills, not ../docs",
  },
];

afterEach(removeTempDirs);

describe("validate-agent-files.sh", () => {
  test("accepts valid agent files", () => {
    const output = validate(createValidRepo());

    expect(output).toEqual({ code: 0, stdout: "Agent files are valid.\n", stderr: "" });
  });

  for (const fault of FAULTS) {
    test(`reports a ${fault.name}`, () => {
      const repo = createValidRepo();
      fault.inject(repo);

      const found = problems(repo);

      const match = found.find(
        (line) => line.startsWith(`${fault.path}: `) && line.includes(fault.message),
      );
      expect({ found, match }).toEqual({ found, match: expect.any(String) });
    });
  }

  test("accepts names and lengths at their limits", () => {
    const repo = createValidRepo();
    const name = "a".repeat(64);
    repo.write(
      `.agents/skills/${name}/SKILL.md`,
      skill(
        name,
        "d".repeat(1024),
        `compatibility: ${"c".repeat(500)}\nlicense: MIT\nmetadata:\n  a: b\nallowed-tools: Read Bash\n`,
      ),
    );
    repo.write(".agents/skills/good/SKILL.md", `${SKILL}${lines(499 - 8)}`);
    repo.write("apps/web/AGENTS.md", lines(199));

    expect(problems(repo)).toEqual([]);
  });

  test("reads a description over several lines, whatever its text", () => {
    const repo = createValidRepo();
    repo.write(
      ".agents/skills/good/SKILL.md",
      "---\nname: good\ndescription: >-\n  Does one thing.\n  [no list] {no map}\n  &no anchor\n  *no alias\n---\n",
    );

    expect(problems(repo)).toEqual([]);
  });

  test("skips files that git ignores", () => {
    const repo = createValidRepo();
    repo.write(".gitignore", "ignored/\n");
    repo.write("ignored/AGENTS.md", "[gone](gone.md)\n");

    expect(problems(repo)).toEqual([]);
  });

  test("exits 1 and counts the problems", () => {
    const repo = createValidRepo();
    repo.write(".claude/agents/helper.md", "name: helper\n");

    const output = validate(repo);

    expect(output.code).toBe(1);
    expect(output.stderr).toStartWith(
      ".claude/agents/helper.md: has no YAML frontmatter between --- lines\n",
    );
    expect(output.stderr).toEndWith(
      "\n1 problem(s) found. See the budgets in .agents/skills/authoring-skills/SKILL.md.\n",
    );
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createTempDir, removeTempDirs, run, SCRIPTS_DIR } from "./test-repo";

const SCRIPT = join(SCRIPTS_DIR, "lint-commit-msg.sh");

const EMPTY = "the message is empty";
const FORMAT = "the header does not match the format";
const TOO_LONG = "the header is longer than 100 characters";
const NO_BLANK_LINE = "the header must be followed by an empty line";

/** Messages every subject accepts. */
const VALID = [
  "feat: add events",
  "fix(auth): reject expired sessions",
  "feat!: drop the v1 api",
  "feat(api)!: drop the v1 api",
  "ai: add the commit skill",
  "chore(scripts): add the check",
  "revert: undo the change",
  "feat: x\n\nThe body explains why.\n",
  "feat: x\n",
  "feat: x\n\n\n",
  "\n\nfeat: leading empty lines are skipped",
  "# a comment first\nfeat: x\n# another comment\n",
  "feat: x\n# comment right after the header\n",
  "feat: x\n# ------------------------ >8 ------------------------\nnot a blank line\n",
  "feat(a.b/c_d): scopes take any non-space character",
  "feat: the description may have trailing spaces  ",
  `feat: ${"x".repeat(94)}`,
  `feat: ${"ä".repeat(94)}`,
];

/** Messages git or GitHub write, which only a commit message may have. */
const GENERATED = [
  "Merge branch 'main' into feature",
  "Merge pull request #1 from x/y",
  'Revert "feat: add events"',
  "fixup! feat: add events",
  "squash! feat: add events",
  "amend! feat: add events",
];

/** Messages every subject rejects, with the rule each one breaks. */
const INVALID: ReadonlyArray<readonly [string, string]> = [
  ["", EMPTY],
  ["\n  \n\t\n", EMPTY],
  ["# only a comment\n", EMPTY],
  ["# ---- >8 ----\nfeat: x\n", EMPTY],
  ["add events", FORMAT],
  ["feature: add events", FORMAT],
  ["Feat: add events", FORMAT],
  ["feat:add events", FORMAT],
  ["feat:  two spaces", FORMAT],
  ["feat: ", FORMAT],
  ["feat()", FORMAT],
  ["feat(): empty scope", FORMAT],
  ["feat(a b): space in scope", FORMAT],
  ["feat((a)): nested scope", FORMAT],
  ["feat(a: unclosed scope", FORMAT],
  ["feat!!: two bangs", FORMAT],
  ["feat !: space before the bang", FORMAT],
  [" feat: leading space", FORMAT],
  ["merge branch 'main'", FORMAT],
  ["Revert feat: no quote", FORMAT],
  ["fixup!feat: no space", FORMAT],
  [`feat: ${"x".repeat(95)}`, TOO_LONG],
  ["feat: x\nbody without a blank line", NO_BLANK_LINE],
  ["feat: x\n \nbody", NO_BLANK_LINE],
];

const SUBJECTS = [
  { name: "commit message", args: ["-"] },
  { name: "PR title", args: ["--pr-title", "-"] },
];

const lint = (args: ReadonlyArray<string>, stdin = "") => run(["sh", SCRIPT, ...args], { stdin });

afterEach(removeTempDirs);

describe("lint-commit-msg.sh", () => {
  for (const subject of SUBJECTS) {
    test(`accepts valid messages as a ${subject.name}`, () => {
      for (const message of VALID) {
        expect({ message, code: lint(subject.args, message).code }).toEqual({ message, code: 0 });
      }
    });

    test(`rejects invalid messages as a ${subject.name} with the broken rule`, () => {
      for (const [message, reason] of INVALID) {
        const output = lint(subject.args, message);
        expect({ message, code: output.code }).toEqual({ message, code: 1 });
        expect(output.stderr).toStartWith(`Invalid ${subject.name}: ${reason}\n`);
      }
    });
  }

  test("accepts the headers git and GitHub write only in a commit message", () => {
    for (const message of GENERATED) {
      expect({ message, code: lint(["-"], message).code }).toEqual({ message, code: 0 });
      const output = lint(["--pr-title", "-"], message);
      expect({ message, code: output.code }).toEqual({ message, code: 1 });
      expect(output.stderr).toStartWith(`Invalid PR title: ${FORMAT}\n`);
    }
  });

  test("reads the message file the commit-msg hook passes", () => {
    const file = join(createTempDir(), "COMMIT_EDITMSG");
    writeFileSync(file, "feat: add events\n");

    expect(lint([file]).code).toBe(0);
  });

  test("shows the header, the allowed types and an example when it rejects", () => {
    const output = lint(["--pr-title", "-"], "Merge branch 'main'\n");

    expect(output.code).toBe(1);
    expect(output.stderr).toStartWith(`Invalid PR title: ${FORMAT}\n\n  Merge branch 'main'\n`);
    expect(output.stderr).toContain(
      "Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert, ai\n",
    );
  });

  test("fails when the message file is missing", () => {
    expect(lint(["/nonexistent/COMMIT_EDITMSG"]).code).toBe(1);
  });

  // dash, the sh of CI, and a C locale count ${#var} in bytes.
  test("counts the header length in characters in any shell and locale", () => {
    const shells = ["sh", "bash", "dash"].filter((shell) => Bun.which(shell));
    const atLimit = `feat: ${"ä".repeat(94)}`;
    for (const shell of shells) {
      for (const locale of ["C", "C.UTF-8"]) {
        const env = { ...process.env, LC_ALL: locale };
        const label = `${shell} ${locale}`;
        const lintWith = (message: string) => run([shell, SCRIPT, "-"], { stdin: message, env });

        expect({ label, code: lintWith(atLimit).code }).toEqual({ label, code: 0 });
        expect({ label, code: lintWith(`${atLimit}ä`).code }).toEqual({ label, code: 1 });
      }
    }
  });
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { findProblems, type NotYetBuilt } from "../../scripts/check-skills.ts";

const PLANNING = ".agents/skills/planning-work/SKILL.md";
const TESTING = ".agents/skills/writing-tests/SKILL.md";

/** A small repository in which every rule holds, with what the check must not trip over. */
const WHOLE: Record<string, string> = {
  [PLANNING]: `---
name: planning-work
description: Plans a change. Use before writing code.
---

# Planning work

Read [the plan](../../../docs/development-plan.md), then [Files](#files-and-folders).
[Logs](../../../docs/architecture.md#logs-1) come twice, and [the API](https://example.com/docs/gone.md#x) is elsewhere.
An example of a link is \`[text](gone.md)\`.

## Files and folders

Write \`docs/decisions/NNNN-<slug>.md\` and \`docs/<name>.md\`. Outside this repository are
\`/internal/v1\`, \`portfolio.ts\`, \`log.ts\`, \`server\` and \`TZ=America/Los_Angeles\`.
Prose names app/gone.ts and npm run gone freely.

\`\`\`markdown
[A template](gone.md) names \`docs/gone.md\`.
\`\`\`
`,
  [TESTING]: `---
name: writing-tests
description: How to write tests. Use before writing code.
---

# Writing tests

Run \`scripts/e2e up\`, then \`npm run test:browser -- assets\` and \`node --test tests/unit/*.test.ts\`.
The section is \`docs/architecture.md#logs\`. The build starts with \`app/routes.ts\`.

\`\`\`bash
# Everything is in docs/architecture.md.
npm run test:browser
npm run later && ls "tests/unit/"
\`\`\`
`,
  "AGENTS.md": `# Example

## Skills

| Skill | Use it to |
|---|---|
| \`planning-work\` | Plan |
| \`writing-tests\` | Write tests |

### Which work follows which skills

| Kind of work | Skills |
|---|---|
| Planning | \`planning-work\` |
| Testing | \`writing-tests\`, then the rows above |
`,
  "docs/architecture.md": `# Architecture

## Source layout

| Path | Holds |
|---|---|
| \`server.ts\` | The entry point |
| \`server/app.ts\` | The application |
| \`app/routes.ts\`, \`log.ts\` | The routes |

## Logs

\`\`\`bash
## Not a heading
\`\`\`

## Logs
`,
  "docs/development-plan.md": `# Plan

### 0.1 First

### 0.2 Second
`,
  "docs/build-prompts.md": `# Prompts

### Ship the step

\`\`\`text
Ship it.
\`\`\`

#### 0.1 First

\`\`\`text
Read: AGENTS.md.

Skills: planning-work, because it comes first; writing-tests for the stand-in and docs/a-file.md.
\`\`\`

#### 0.2 Second

\`\`\`text
Read: docs/architecture.md.

Skills: writing-tests.
\`\`\`
`,
  "package.json": `{"scripts": {"test:browser": "true"}}`,
  "scripts/e2e": "",
  "tests/unit/a.test.ts": "",
};

const LATER: readonly NotYetBuilt[] = [
  { name: "app/routes.ts", step: "0.2" },
  { name: "npm run later", step: "0.2" },
];

/** Writes the whole example into a new temporary directory. The system clears that directory. */
function example(): string {
  const root = mkdtempSync(join(tmpdir(), "check-skills-"));
  for (const [file, text] of Object.entries(WHOLE)) write(root, file, text);
  mkdirSync(join(root, ".claude/skills"), { recursive: true });
  for (const skill of ["planning-work", "writing-tests"]) link(root, skill);
  return root;
}

function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function link(
  root: string,
  skill: string,
  target = `../../.agents/skills/${skill}`,
): void {
  symlinkSync(target, join(root, ".claude/skills", skill));
}

function change(root: string, file: string, from: string, to: string): void {
  const text = readFileSync(join(root, file), "utf8");
  assert.ok(text.includes(from), `the example has no "${from}" in ${file}`);
  writeFileSync(join(root, file), text.replace(from, to));
}

test("a whole example passes", () => {
  assert.deepEqual(findProblems(example(), LATER), []);
});

interface Broken {
  rule: string;
  breaks: (root: string) => void;
  notYetBuilt?: readonly NotYetBuilt[];
  problem: string;
}

const BROKEN: readonly Broken[] = [
  {
    rule: "1: a key that only one tool knows",
    breaks: (root) => {
      change(
        root,
        PLANNING,
        "name: planning-work\n",
        "name: planning-work\nmodel: x\n",
      );
    },
    problem: `${PLANNING}: the frontmatter has a line that is neither "name: …" nor "description: …": model: x`,
  },
  {
    rule: "1: a description on two lines",
    breaks: (root) => {
      change(root, PLANNING, "a change. Use", "a change.\n  Use");
    },
    problem: `${PLANNING}: the frontmatter has a line that is neither "name: …" nor "description: …":   Use before writing code.`,
  },
  {
    rule: "1: no description",
    breaks: (root) => {
      change(
        root,
        PLANNING,
        "description: Plans a change. Use before writing code.\n",
        "",
      );
    },
    problem: `${PLANNING}: the frontmatter needs one description, and has 0`,
  },
  {
    rule: "1: a name that isn't the folder's",
    breaks: (root) => {
      change(root, PLANNING, "name: planning-work", "name: planning");
    },
    problem: `${PLANNING}: the name "planning" isn't the folder's`,
  },
  {
    rule: "1: a name with a character that isn't allowed",
    breaks: (root) => {
      write(
        root,
        ".agents/skills/plan_b/SKILL.md",
        "---\nname: plan_b\ndescription: Plans.\n---\n",
      );
      link(root, "plan_b");
      change(root, "AGENTS.md", "| Plan |", "| Plan |\n| `plan_b` | Plan |");
      change(root, "AGENTS.md", "| Planning | ", "| Planning | `plan_b`, ");
    },
    problem:
      '.agents/skills/plan_b/SKILL.md: the name "plan_b" has more than lowercase letters, digits and hyphens',
  },
  {
    rule: "1: a description that is too long",
    breaks: (root) => {
      change(root, PLANNING, "Plans a change.", "é".repeat(1_000));
    },
    problem: `${PLANNING}: the description has 1025 characters, and 1024 are allowed`,
  },
  {
    rule: "1: a folder without a skill",
    breaks: (root) => {
      mkdirSync(join(root, ".agents/skills/empty"));
    },
    problem: ".agents/skills/empty/SKILL.md: is missing",
  },
  {
    rule: "2: a link that leads elsewhere",
    breaks: (root) => {
      write(
        root,
        ".agents/skills/new-skill/SKILL.md",
        "---\nname: new-skill\ndescription: New.\n---\n",
      );
      link(root, "new-skill", "../../.agents/skills/planning-work");
      change(root, "AGENTS.md", "| Plan |", "| Plan |\n| `new-skill` | New |");
      change(root, "AGENTS.md", "| Planning | ", "| Planning | `new-skill`, ");
    },
    problem:
      ".claude/skills/new-skill: isn't a link to ../../.agents/skills/new-skill",
  },
  {
    rule: "2: a link without a skill",
    breaks: (root) => {
      link(root, "gone-skill");
    },
    problem: ".claude/skills/gone-skill: has no skill in .agents/skills",
  },
  {
    rule: "3: a skill that isn't in the skills table",
    breaks: (root) => {
      change(root, "AGENTS.md", "| `planning-work` | Plan |\n", "");
    },
    problem: 'AGENTS.md: the table "Skills" lacks planning-work',
  },
  {
    rule: "3: a skill that no kind of work follows",
    breaks: (root) => {
      change(root, "AGENTS.md", "| Planning | `planning-work` |\n", "");
    },
    problem:
      'AGENTS.md: the table "Which work follows which skills" lacks planning-work',
  },
  {
    rule: "3: a table that names a skill that doesn't exist",
    breaks: (root) => {
      change(root, "AGENTS.md", "| Planning | ", "| Planning | `gone-skill`, ");
    },
    problem:
      'AGENTS.md: the table "Which work follows which skills" names gone-skill, which doesn\'t exist',
  },
  {
    rule: "3: a kind of work without a skill",
    breaks: (root) => {
      change(
        root,
        "AGENTS.md",
        "| Planning |",
        "| Resting | none |\n| Planning |",
      );
    },
    problem:
      'AGENTS.md: the table "Which work follows which skills" has no skill for "Resting"',
  },
  {
    rule: "4: a link to a file that doesn't exist",
    breaks: (root) => {
      change(root, PLANNING, "docs/development-plan.md", "docs/gone.md");
    },
    problem: `${PLANNING}: the link ../../../docs/gone.md leads to no file`,
  },
  {
    rule: "4: an anchor without a heading",
    breaks: (root) => {
      change(root, PLANNING, "#logs-1", "#logs-2");
    },
    problem: `${PLANNING}: the link ../../../docs/architecture.md#logs-2 leads to no heading`,
  },
  {
    rule: "5: a script that package.json lacks",
    breaks: (root) => {
      change(
        root,
        TESTING,
        "`npm run test:browser -- assets`",
        "`npm run gone`",
      );
    },
    problem: `${TESTING}: npm run gone doesn't exist`,
  },
  {
    rule: "5: a path in backticks",
    breaks: (root) => {
      change(root, TESTING, "`scripts/e2e up`", "`scripts/gone up`");
    },
    problem: `${TESTING}: scripts/gone doesn't exist`,
  },
  {
    rule: "5: a path in a bash block that ends a sentence",
    breaks: (root) => {
      change(
        root,
        TESTING,
        "is in docs/architecture.md.",
        "is in docs/gone.md.",
      );
    },
    problem: `${TESTING}: docs/gone.md doesn't exist`,
  },
  {
    rule: "5: a path in a directory that only the source layout names",
    breaks: (root) => {
      change(root, TESTING, "`docs/architecture.md#logs`", "`server/gone.ts`");
    },
    problem: `${TESTING}: server/gone.ts doesn't exist`,
  },
  {
    rule: "6: a name that exists by now",
    breaks: (root) => {
      write(root, "app/routes.ts", "");
    },
    problem:
      "scripts/check-skills.ts: NOT_YET_BUILT has app/routes.ts, which exists by now",
  },
  {
    rule: "6: a name that no skill uses",
    breaks: () => undefined,
    notYetBuilt: [...LATER, { name: "app/root.tsx", step: "0.2" }],
    problem:
      "scripts/check-skills.ts: NOT_YET_BUILT has app/root.tsx, which no skill uses",
  },
  {
    rule: "6: a step that isn't in the plan",
    breaks: (root) => {
      change(
        root,
        "docs/development-plan.md",
        "### 0.2 Second",
        "### 0.3 Second",
      );
    },
    notYetBuilt: [
      { name: "app/routes.ts", step: "0.3" },
      { name: "npm run later", step: "0.2" },
    ],
    problem:
      "scripts/check-skills.ts: NOT_YET_BUILT gives npm run later to step 0.2, which isn't in the plan",
  },
  {
    rule: "7: a prompt without its skills",
    breaks: (root) => {
      change(root, "docs/build-prompts.md", "Skills: writing-tests.\n", "");
    },
    problem:
      'docs/build-prompts.md: the prompt of step 0.2 has no line "Skills:" after its line "Read:"',
  },
  {
    rule: "7: a prompt that names its skills before what to read",
    breaks: (root) => {
      change(
        root,
        "docs/build-prompts.md",
        "Read: docs/architecture.md.\n\nSkills: writing-tests.",
        "Skills: writing-tests.\n\nRead: docs/architecture.md.",
      );
    },
    problem:
      'docs/build-prompts.md: the prompt of step 0.2 has no line "Skills:" after its line "Read:"',
  },
  {
    rule: "7: a line that names no skill",
    breaks: (root) => {
      change(
        root,
        "docs/build-prompts.md",
        "Skills: writing-tests.",
        "Skills: none.",
      );
    },
    problem: "docs/build-prompts.md: the prompt of step 0.2 names no skill",
  },
  {
    rule: "7: a prompt that names a skill that doesn't exist",
    breaks: (root) => {
      change(
        root,
        "docs/build-prompts.md",
        "Skills: writing-tests.",
        "Skills: writing-tests, gone-skill.",
      );
    },
    problem:
      "docs/build-prompts.md: the prompt of step 0.2 names gone-skill, which doesn't exist",
  },
];

for (const { rule, breaks, notYetBuilt = LATER, problem } of BROKEN) {
  test(`names the problem of rule ${rule}`, () => {
    const root = example();
    breaks(root);
    assert.deepEqual(findProblems(root, notYetBuilt), [problem]);
  });
}

test("the command prints each problem with its file and exits with 1", () => {
  const root = example();
  link(root, "gone-skill");
  change(root, "AGENTS.md", "| Planning |", "| Resting | none |\n| Planning |");
  const script = join(root, "scripts/check-skills.ts");
  copyFileSync(
    join(import.meta.dirname, "../../scripts/check-skills.ts"),
    script,
  );

  const { status, stderr } = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    cwd: tmpdir(),
  });

  assert.equal(status, 1);
  assert.match(stderr, /^\.claude\/skills\/gone-skill: has no skill/m);
  assert.match(stderr, /^AGENTS\.md: .*Resting/m);
});

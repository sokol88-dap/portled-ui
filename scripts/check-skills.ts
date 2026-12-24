// Checks that the agent skills are whole and true. The seven rules are in docs/development-plan.md, step 0.1.
// It only reads files, and needs nothing but Node.js, because it is older than the toolchain.

import {
  existsSync,
  globSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";

export type NotYetBuilt = { name: string; step: string };

/** What the skills name and a later step builds. That step removes the entry. */
const NOT_YET_BUILT: readonly NotYetBuilt[] = [
  { name: "npm run format", step: "0.2" },
  { name: "npm run lint", step: "0.2" },
  { name: "npm run typecheck", step: "0.2" },
  { name: "npm run unused", step: "0.2" },
  { name: "npm run test:unit", step: "0.2" },
  { name: "npm run build", step: "0.2" },
  { name: "tests/unit/", step: "0.2" },
  { name: "app/routes.ts", step: "0.2" },
  { name: "app/.server/", step: "0.3" },
  { name: "tests/server/", step: "0.3" },
  { name: "tests/server/browser-bundle.test.ts", step: "0.3" },
  { name: "app/text/en.ts", step: "0.5" },
  { name: "app/dates/", step: "0.5" },
  { name: "app/components/", step: "0.5.1" },
  { name: "app/styles/tokens.css", step: "0.5.1" },
  { name: "tests/browser/", step: "0.5.1" },
];

const SKILLS = ".agents/skills";
const CLAUDE_SKILLS = ".claude/skills";
const LONGEST_DESCRIPTION = 1024;

/** A line of a Markdown file. `block` is the language of the code block it lies in, or "" without one. */
type Line = { text: string; block?: string };

/** Each problem as "<file>: <what is wrong>". The list is empty if every rule holds. */
export function findProblems(
  root: string,
  notYetBuilt: readonly NotYetBuilt[],
): string[] {
  const problems: string[] = [];
  const report = (file: string, problem: string) =>
    problems.push(`${file}: ${problem}`);
  const read = (file: string) => readFileSync(join(root, file), "utf8");
  const isFile = (file: string) =>
    statSync(join(root, file), { throwIfNoEntry: false })?.isFile() ?? false;

  const folders = readdirSync(join(root, SKILLS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const skills = new Set<string>();
  for (const folder of folders) {
    if (isFile(skillFile(folder))) skills.add(folder);
    else report(skillFile(folder), "is missing");
  }

  checkFrontmatter();
  checkClaudeLinks();
  checkTables();
  checkLinks();
  checkNames();
  checkPrompts();
  return problems;

  // Rule 1
  function checkFrontmatter(): void {
    for (const skill of skills) {
      const file = skillFile(skill);
      const lines = read(file).split("\n");
      const end = lines.indexOf("---", 1);
      if (lines[0] !== "---" || end === -1) {
        report(file, "has no frontmatter");
        continue;
      }
      const values = { name: [] as string[], description: [] as string[] };
      for (const line of lines.slice(1, end)) {
        const [, key, value] = /^(name|description): +(\S.*)$/.exec(line) ?? [];
        if ((key === "name" || key === "description") && value !== undefined)
          values[key].push(value);
        else
          report(
            file,
            `the frontmatter has a line that is neither "name: …" nor "description: …": ${line}`,
          );
      }
      for (const [key, found] of Object.entries(values)) {
        if (found.length !== 1)
          report(
            file,
            `the frontmatter needs one ${key}, and has ${found.length}`,
          );
      }
      for (const name of values.name) {
        if (name !== skill)
          report(file, `the name "${name}" isn't the folder's`);
        if (!/^[a-z0-9-]+$/.test(name)) {
          report(
            file,
            `the name "${name}" has more than lowercase letters, digits and hyphens`,
          );
        }
      }
      for (const description of values.description) {
        const { length } = [...description];
        if (length > LONGEST_DESCRIPTION) {
          report(
            file,
            `the description has ${length} characters, and ${LONGEST_DESCRIPTION} are allowed`,
          );
        }
      }
    }
  }

  // Rule 2
  function checkClaudeLinks(): void {
    for (const skill of skills) {
      const link = `${CLAUDE_SKILLS}/${skill}`;
      const target = `../../${SKILLS}/${skill}`;
      const isLink =
        lstatSync(join(root, link), {
          throwIfNoEntry: false,
        })?.isSymbolicLink() ?? false;
      if (!isLink || readlinkSync(join(root, link)) !== target)
        report(link, `isn't a link to ${target}`);
    }
    const directory = join(root, CLAUDE_SKILLS);
    for (const name of existsSync(directory)
      ? readdirSync(directory).sort()
      : []) {
      if (!skills.has(name) && !name.startsWith(".")) {
        report(`${CLAUDE_SKILLS}/${name}`, `has no skill in ${SKILLS}`);
      }
    }
  }

  // Rule 3
  function checkTables(): void {
    const lines = parse(read("AGENTS.md"));
    const skillsTable = tableOf(lines, "Skills");
    const workTable = tableOf(lines, "Which work follows which skills");
    checkTable(
      "Skills",
      skillsTable.map((cells) => cells[0] ?? ""),
    );
    checkTable(
      "Which work follows which skills",
      workTable.map((cells) => cells[1] ?? ""),
    );
    for (const [work = "", names = ""] of workTable) {
      if (inlineCode(names).length === 0) {
        report(
          "AGENTS.md",
          `the table "Which work follows which skills" has no skill for "${work}"`,
        );
      }
    }
  }

  function checkTable(title: string, cells: readonly string[]): void {
    const named = new Set(cells.flatMap(inlineCode));
    for (const skill of skills) {
      if (!named.has(skill))
        report("AGENTS.md", `the table "${title}" lacks ${skill}`);
    }
    for (const name of named) {
      if (!skills.has(name))
        report(
          "AGENTS.md",
          `the table "${title}" names ${name}, which doesn't exist`,
        );
    }
  }

  // Rule 4
  function checkLinks(): void {
    for (const skill of skills) {
      const file = skillFile(skill);
      for (const link of relativeLinks(proseOf(parse(read(file))))) {
        const [path = "", anchor] = link.split("#");
        const target =
          path === "" ? file : join(dirname(file), decodeURIComponent(path));
        // A path that leaves the repository exists on one machine at most.
        if (target.startsWith("..") || !isFile(target))
          report(file, `the link ${link} leads to no file`);
        else if (
          anchor !== undefined &&
          !anchorsOf(parse(read(target))).has(anchor)
        ) {
          report(file, `the link ${link} leads to no heading`);
        }
      }
    }
  }

  // Rules 5 and 6
  function checkNames(): void {
    const scripts = packageScripts();
    const exists = (name: string) => {
      if (name.startsWith("npm run "))
        return scripts.has(name.slice("npm run ".length));
      if (name.includes("*")) return globSync(name, { cwd: root }).length > 0;
      return existsSync(join(root, name));
    };
    const starts = firstSegments();
    const later = new Set(notYetBuilt.map((entry) => entry.name));
    const used = new Set<string>();
    for (const skill of skills) {
      const lines = parse(read(skillFile(skill)));
      const bash = lines
        .filter((line) => line.block === "bash")
        .map((line) => line.text);
      const names = new Set(
        [...inlineCode(proseOf(lines)), ...bash].flatMap((code) =>
          namesIn(code, starts),
        ),
      );
      for (const name of names) {
        used.add(name);
        if (!exists(name) && !later.has(name))
          report(skillFile(skill), `${name} doesn't exist`);
      }
    }

    const steps = stepsOf(parse(read("docs/development-plan.md")));
    for (const { name, step } of notYetBuilt) {
      const complain = (problem: string) =>
        report("scripts/check-skills.ts", `NOT_YET_BUILT ${problem}`);
      if (exists(name)) complain(`has ${name}, which exists by now`);
      if (!used.has(name)) complain(`has ${name}, which no skill uses`);
      if (!steps.has(step))
        complain(`gives ${name} to step ${step}, which isn't in the plan`);
    }
  }

  function packageScripts(): Set<string> {
    if (!isFile("package.json")) return new Set();
    // Our own file, which npm checks.
    const { scripts = {} } = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>;
    };
    return new Set(Object.keys(scripts));
  }

  /** What a path of this repository can start with: what is there, and what the source layout plans. */
  function firstSegments(): Set<string> {
    const planned = tableOf(
      parse(read("docs/architecture.md")),
      "Source layout",
    ).flatMap(([path = ""]) => inlineCode(path).slice(0, 1));
    if (planned.length === 0)
      report(
        "docs/architecture.md",
        'the section "Source layout" has no table of paths',
      );
    return new Set([
      ...readdirSync(root),
      ...planned.map((path) => path.split("/")[0] ?? ""),
    ]);
  }

  // Rule 7
  function checkPrompts(): void {
    const file = "docs/build-prompts.md";
    const prompts = stepsOf(parse(read(file)));
    if (prompts.size === 0) report(file, "has no prompt of a step");
    for (const [step, lines] of prompts) {
      const prompt = lines
        .filter((line) => line.block !== undefined)
        .map((line) => line.text);
      const reading = prompt.findIndex((line) => line.startsWith("Read:"));
      const following = prompt.findIndex((line) => line.startsWith("Skills:"));
      if (reading === -1 || following < reading) {
        report(
          file,
          `the prompt of step ${step} has no line "Skills:" after its line "Read:"`,
        );
        continue;
      }
      // The line is prose. A word with a hyphen is meant as a skill, unless it is part of a path or follows an
      // article, as in "the stand-in".
      const words =
        prompt[following]?.match(
          /(?<![\w/.#-])(?<!\b(?:a|an|the) )[a-z0-9]+(?:-[a-z0-9]+)*(?![\w/-]|\.\w)/g,
        ) ?? [];
      const names = new Set(
        words.filter((word) => word.includes("-") || skills.has(word)),
      );
      if (names.size === 0)
        report(file, `the prompt of step ${step} names no skill`);
      for (const name of names) {
        if (!skills.has(name))
          report(
            file,
            `the prompt of step ${step} names ${name}, which doesn't exist`,
          );
      }
    }
  }
}

function skillFile(skill: string): string {
  return `${SKILLS}/${skill}/SKILL.md`;
}

function parse(markdown: string): Line[] {
  let fence: string | undefined;
  let block = "";
  return markdown.split("\n").map((text) => {
    const [, marks = "", info = ""] =
      /^\s*(`{3,}|~{3,})\s*([^\s`]*)/.exec(text) ?? [];
    if (fence === undefined && marks !== "") {
      fence = marks;
      block = info;
      return { text: "" };
    }
    if (fence !== undefined && marks.startsWith(fence) && info === "") {
      fence = undefined;
      return { text: "" };
    }
    return fence === undefined ? { text } : { text, block };
  });
}

function proseOf(lines: readonly Line[]): string {
  return lines
    .map((line) => (line.block === undefined ? line.text : ""))
    .join("\n");
}

const INLINE_CODE = /(?<!`)(`+)(?!`)((?:(?!\n\s*\n)[^])+?)(?<!`)\1(?!`)/g;

function inlineCode(prose: string): string[] {
  return [...prose.matchAll(INLINE_CODE)].map(([, , code = ""]) => code.trim());
}

function headingOf(line: Line): string | undefined {
  if (line.block !== undefined) return undefined;
  return /^ {0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line.text)?.[1];
}

/** The lines under each heading, up to the next one of any level. */
function sectionsOf(
  lines: readonly Line[],
): { title: string; lines: Line[] }[] {
  const sections: { title: string; lines: Line[] }[] = [];
  for (const line of lines) {
    const title = headingOf(line);
    if (title !== undefined) sections.push({ title, lines: [] });
    else sections.at(-1)?.lines.push(line);
  }
  return sections;
}

/** The sections of steps, such as "### 0.5.1 Basic components", by the step's number. */
function stepsOf(lines: readonly Line[]): Map<string, Line[]> {
  const steps = new Map<string, Line[]>();
  for (const section of sectionsOf(lines)) {
    const [step] = /^\d+(?:\.\d+)+(?= )/.exec(section.title) ?? [];
    if (step !== undefined) steps.set(step, section.lines);
  }
  return steps;
}

/** The cells of each row of the table under a heading, without the table's own heading. */
function tableOf(lines: readonly Line[], title: string): string[][] {
  const section = sectionsOf(lines).find(
    (candidate) => candidate.title === title,
  );
  return (section?.lines ?? [])
    .filter((line) => line.block === undefined && line.text.startsWith("|"))
    .slice(2)
    .map((line) =>
      line.text
        .split(/(?<!\\)\|/)
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

function relativeLinks(prose: string): string[] {
  const text = prose.replace(INLINE_CODE, "");
  const inline = text.matchAll(/\]\(\s*<?([^\s)>]+)/g);
  const definitions = text.matchAll(/^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm);
  return [...inline, ...definitions]
    .map(([, target = ""]) => target)
    .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target));
}

/** The anchors that GitHub gives to the headings of a file. */
function anchorsOf(lines: readonly Line[]): Set<string> {
  const anchors = new Set<string>();
  for (const { title } of sectionsOf(lines)) {
    const anchor = title
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replaceAll(" ", "-");
    let unique = anchor;
    for (let repeat = 1; anchors.has(unique); repeat += 1)
      unique = `${anchor}-${repeat}`;
    anchors.add(unique);
  }
  return anchors;
}

/** The npm scripts and the paths of this repository that a piece of code names. */
function namesIn(code: string, starts: ReadonlySet<string>): string[] {
  const placeholder = /[<>{}$…]|NNNN|\.\.\./;
  const separator = /[\s"'`(),;|&=]+/;
  const scripts = [
    ...code.matchAll(/\bnpm run(?:\s+-\S+)*\s+([^\s"'`(),;|&=]+)/g),
  ]
    .map(([, script = ""]) => script.replace(/[.:!?]+$/, ""))
    .filter((script) => !placeholder.test(script))
    .map((script) => `npm run ${script}`);
  const paths = code
    .split(separator)
    .map((word) =>
      word
        .replace(/^\.\//, "")
        .replace(/#.*$/, "")
        .replace(/[.:!?]+$/, ""),
    )
    // A word such as `server` isn't a path, and `server.ts` is.
    .filter((word) => /[/.]/.test(word) && starts.has(word.split("/")[0] ?? ""))
    .filter((word) => !placeholder.test(word));
  return [...scripts, ...paths];
}

if (import.meta.main) {
  const problems = findProblems(join(import.meta.dirname, ".."), NOT_YET_BUILT);
  for (const problem of problems) console.error(problem);
  console.log(
    problems.length === 0
      ? "The skills are whole."
      : `Problems with the skills: ${problems.length}`,
  );
  process.exitCode = problems.length === 0 ? 0 : 1;
}

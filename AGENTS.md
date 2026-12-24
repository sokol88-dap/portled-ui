# portled-ui

These are the standing rules for every AI coding agent working in this repo, whatever [tool](#tools) it runs in. They apply to people too.

**Nothing in this repository is planned, written, tested, reviewed or published without following its [skills](#skills) for that kind of work.** Find the kind of work in [the table](#which-work-follows-which-skills), open each skill it names before you start, and say in your report which ones you followed.

This repo is portled-ui, the web interface of Portled: TypeScript, React 19 and React Router 8 in framework mode with server rendering, on Node.js 26. Its server signs people in through Keycloak, keeps their tokens in memory, and calls portled-api for them. It has no database and no accounting rules.

- **What it is for:** `docs/vision.md`. Agreed with the user. Don't change it.
- **The screens the user approved:** `docs/mockups/screens.html`. The idea is fixed. Colours and exact layout are not.
- **Design:** `docs/`. Start with `docs/README.md`.
- **Build order:** `docs/development-plan.md`, one step at a time, with a prompt for each in `docs/build-prompts.md`.
- **The whole system:** [portled-platform/docs/system](https://github.com/sokol88-dap/portled-platform/tree/main/docs/system), with the contracts between the services.
- **The API:** `docs/contracts/portled-api-v1.json` from step 1.1 on, an unchanged copy. Its conventions are in portled-api's [api.md](https://github.com/sokol88-dap/portled-api/blob/main/docs/api.md).

## Sources of truth

- The vision decides over the system documents, those over the documents here, and all of them over your own preferences. If two contradict each other, stop and ask. Don't pick one silently.
- When the documents don't cover a detail, choose the simplest option that fits them. List it under "Decisions I made" in your report.
- Never edit an accepted ADR in `docs/decisions/`. A new decision gets a new ADR, and a reversal one that supersedes the old ADR.
- Never edit `docs/contracts/portled-api-v1.json`. portled-api owns it. If the interface needs something the contract lacks, stop and say what and why. Don't calculate it here.

## Skills

The workflows live in `.agents/skills/<name>/SKILL.md`, in the [Agent Skills](https://agentskills.io/specification) format. When a task matches a skill's description, follow that skill. If your tool hasn't loaded it, read the file.

| Skill | Use it to |
|---|---|
| `planning-work` | Plan a step or a change before writing code |
| `implementing-steps` | Implement step N.M of the plan, end to end |
| `writing-typescript` | Write or change any TypeScript |
| `writing-routes` | Write a route: loader, action, middleware, links, what may reach the browser |
| `calling-the-api` | Call portled-api or Keycloak, and touch sessions, tokens, files or logs |
| `building-forms` | Build a form that keeps what was typed and records nothing twice |
| `building-components` | Build a screen or component: accessible, with amounts, dates and text done right |
| `writing-tests` | Write the failing test first, in the right layer |
| `debugging-issues` | Find the root cause of a failure before changing code |
| `reviewing-code` | Review a diff, or act on review feedback |
| `verifying-work` | Prove that work is done with fresh output before saying so |
| `writing-docs` | Update documents and skills in the same change, and write ADRs |

### Which work follows which skills

| Kind of work | Skills |
|---|---|
| Planning a step or a change | `planning-work` |
| Implementing a step | `implementing-steps`, then the rows below that the step touches |
| Writing TypeScript | `writing-typescript` |
| Working on routes, navigation or the server entry | `writing-routes`, `writing-typescript` |
| Working on API calls, signing in, sessions, files or logs | `calling-the-api`, `writing-typescript` |
| Working on a form | `building-forms`, `building-components`, `writing-routes` |
| Working on a screen, a component, styles or text | `building-components` |
| Writing or changing tests | `writing-tests` |
| Finding a bug, or why CI fails | `debugging-issues`, then `writing-tests` |
| Reviewing a change, or answering a review | `reviewing-code` |
| Verifying before a commit, a push or a pull request | `verifying-work` |
| Writing documents, ADRs or skills | `writing-docs` |

### Adding or changing a skill

- Edit only `.agents/skills/`. It is the one source for every tool.
- Claude Code reads `.claude/skills/`, which holds one link per skill. For a new skill, run `ln -s ../../.agents/skills/<name> .claude/skills/<name>`.
- The frontmatter has only `name` and `description`. `name` uses lowercase letters, digits and hyphens, matches the folder, and says what the skill does, because some tools list names alone. `description` says what the skill does and when to use it, on one line, in at most 1,024 characters. Keys of one tool break the others.
- Add it to both tables above.
- Keep a skill short and specific to this repo. A rule belongs in it when a reviewer or a check can tell whether code follows it, and an agent would get it wrong without. Link to the documents instead of copying them.
- **A step that changes a command, a layer or a convention changes the skill in the same pull request.** The same goes for a rule that turns out wrong or missing.
- `node scripts/check-skills.ts` checks all of this, from step 0.1 on: frontmatter, links, both tables, that every script and path named in a skill exists, and that each prompt names its skills. What a later step builds is on its list `NOT_YET_BUILT` until that step removes it.

### Tools

Each row was read in the vendor's own documentation on 2026-12-24. "Proven" means started in this repository and asked to list the skills, which step 0.1 does.

| Tool | Finds these rules | Finds the skills | Call one by name | Shown by |
|---|---|---|---|---|
| Claude Code | `CLAUDE.md`, which imports `AGENTS.md` ([memory](https://code.claude.com/docs/en/memory#agents-md)) | `.claude/skills/`, and follows its links ([skills](https://code.claude.com/docs/en/skills)) | `/<name>` | Proven with 2.1.352 on 2026-12-24 |
| Codex | `AGENTS.md` ([guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md)) | `.agents/skills/` ([skills](https://learn.chatgpt.com/docs/build-skills)) | `$<name>`, or `/skills` | Proven with 0.173.0 on 2026-12-24 |
| Cursor | `AGENTS.md` ([window](https://docs.grok.com/build/agents-window/rules), [terminal](https://docs.grok.com/build/features/project-rules)) | `.agents/skills/` in the Agents Window ([skills](https://docs.grok.com/build/agents-window/skills)). The Terminal UI doesn't read that directory in a repository. It reads the skills of Claude Code, so `.claude/skills/` ([skills](https://docs.grok.com/build/features/skills-plugins-marketplaces)). | `/<name>` | Documentation |
| Gemini CLI | `AGENTS.md`, because `.gemini/settings.json` names it in `context.fileName` ([context files](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/gemini-md.md)) | `.agents/skills/` ([skills](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/skills.md)) | Name it in the prompt. `/skills list` shows them. | Documentation |
| GitHub Copilot | `AGENTS.md`, in VS Code, the cloud agent, code review on GitHub.com and the CLI. The chat of other IDEs isn't listed with it. ([support](https://docs.github.com/en/copilot/reference/custom-instructions-support)) | `.agents/skills/`. Which IDE version reads skills differs ([skills](https://docs.github.com/en/copilot/concepts/customizations/agent-skills)). | `/<name>` in the CLI. Elsewhere name it in the prompt. | Documentation |
| OpenCode | `AGENTS.md` ([instructions](https://opencode.ai/docs/instructions/)) | `.agents/skills/` ([skills](https://opencode.ai/docs/skills/)) | `@<name>` | Documentation |

The documentation of Cursor lies at docs.grok.com and calls the product Grok Build.

## Implementing a plan step

When asked to implement step N.M, follow `.agents/skills/implementing-steps/SKILL.md`. In short: name the branch `s<NM>-<short-slug>`, run the checks, read the step and the documents it links to, open the skills that its prompt names, write the **Done when** tests first, build only what the step lists, run every check, update the documents and skills, then stop and report.

Don't commit, push or open pull requests unless asked.

## Branches

- A branch name says what the work is, in lowercase words joined by hyphens. A step branch starts with the step number without dots: `s03-configuration-and-gate` for step 0.3, `s111-api-client` for step 1.1.1.
- Never add a random or hash suffix, and no tool prefix. `claude/api-client-1cf18e` is wrong.
- **Fix the name before anything else.** Some tools create a branch like that before you read the task:
  ```bash
  git branch --show-current
  git branch -m s<NM>-<short-slug>
  ```

## Pull requests

- Every pull request is merged with **Squash and merge**. Its title becomes the commit title on `main`. A step's title is `Step N.M: <step title>`, for example `Step 0.3: Configuration, logs, readiness and the gate`.
- An agent never merges a pull request or turns on auto-merge.
- Commits and pull requests carry no AI attribution: no `Co-Authored-By` line for an AI tool and no "Generated with" footer. `.claude/settings.json` turns Claude Code's attribution off.
- The repository is public. No secret, no real name, no real institution, no real statement, in code, tests, documents, pull requests or screenshots.

## Checks

`scripts/checks` runs every mandatory check and stops at the first failure. CI runs the same script. It exists from step 0.1 on, needs Docker running, and each step adds its checks to it.

```bash
scripts/checks
```

It runs, in this order:

| Check | Command | From step |
|---|---|---|
| Skills | `node --test tests/skills/*.test.ts`, then `node scripts/check-skills.ts` | 0.1 |
| Workflow | `actionlint`, from its pinned image | 0.1 |
| Install from the lockfile | `npm ci` | 0.2 |
| Format | `npm run format:check` | 0.2 |
| Lint | `npm run lint` | 0.2 |
| Types | `npm run typecheck` | 0.2 |
| Unused code and dependencies | `npm run unused` | 0.2 |
| Unit tests | `npm run test:unit` | 0.2 |
| Build | `npm run build` | 0.2 |
| Server tests | `npm run test:server` | 0.3 |
| Dockerfile | `hadolint`, from its pinned image | 0.4 |
| The browser for the next row | `npx playwright install chromium`, in CI with `--with-deps` | 0.5.1 |
| Browser tests | `npm run test:browser`, which builds the specimen first | 0.5.1 |
| Generated types are current | `npm run contract:check` | 1.1 |

- A change to signing in, the API client, the image, Compose or the demo portfolio also runs the end-to-end tests: `scripts/e2e up && scripts/e2e test`, then `scripts/e2e down` ([testing.md](docs/testing.md#end-to-end)). They exist from step 1.3.1 on.
- The hook `.githooks/pre-commit` runs the skills check from step 0.1 on, and format, lint, types, unused and unit tests from step 0.2 on, without Docker and without a build. It needs the packages, so run `npm ci` once in a fresh clone. A person turns it on once per clone: `git config core.hooksPath .githooks`. An agent runs `.githooks/pre-commit` itself and writes no Git configuration, because worktrees share it. Never skip it with `--no-verify`.
- `npm run format` fixes the format.

## Code rules

The skills hold the details. These rules hold everywhere.

- **No accounting.** Never add, subtract, multiply, value, group or round an amount, decide whether an import item is clear, or work out a balance. The API does. Order, wording and layout are ours.
- **Amounts are strings**, from the API to the screen, of the type `Decimal`. No `Number()`, no `parseFloat`, no arithmetic, no comparison of size. They are shown with at least the currency's minor units, which only the API's list knows, and with every further digit that isn't zero ([architecture.md](docs/architecture.md#amounts-and-dates)).
- **Dates are strings**, `YYYY-MM-DD`, of the type `BusinessDate`. No time zone touches them. Today is the current date in UTC ([architecture.md](docs/architecture.md#today)).
- **How well a number is known is shown with it**: matched by a statement, only calculated, from an older statement, or unknown. A partial total says so.
- **Server code stays on the server.** Everything that knows a token, a secret, an address of portled-api or the API client lives under `app/.server/`. A loader returns only what its screen shows.
- **Every route that needs a person** is a child of `app/routes/signed-in.tsx`.
- **Every request passes the gate** in `server/app.ts`. Never add a way around the check of `Origin` or `Host`.
- **All text is in `app/text/en.ts`**, also labels for assistive technology. Only the captions of the specimen, which never ships, are in `app/text/specimen.ts`. Each reason code of the API has an entry. The API's `message` is never shown.
- **What a document says is untrusted text.** File names, excerpts, descriptions and labels are rendered as text. No raw HTML, and no address made from them.
- **Nothing from outside.** No request to another origin from a page: no fonts, analytics, error reporting or CDN.
- **Logs** are written with `log` of `app/.server/log.ts`, and never hold an amount, a name, a file name, a token, a cookie, a query string or text from a person or a document.
- **No unused code.** Write a function, type, setting or component only when this step's code or tests use it. No placeholder files. Never delete a test, or code that a test uses, without asking first.
- **Dependencies.** Add a library only when this step needs it. Look its version and its options up in the registry and in its official documentation, never from memory. Exact versions, at least seven days old ([ADR-0001](docs/decisions/0001-npm-exact-versions-no-install-scripts.md)). Actions are pinned by commit SHA and images by digest, with the version in a comment.
- **React Server Components stay off**, and so does every option of React Router whose name starts with `unstable_`.

## Status

When every step of a stage passes its **Done when** in CI, update the stage's row in the status table in `docs/README.md`.

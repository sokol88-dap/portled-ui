# ADR-0001: npm, exact versions and no install scripts

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

The npm registry is this service's largest supply-chain surface. A dependency runs with the rights of whoever installs it, and in production in the process that holds people's tokens. System [ADR-0001](https://github.com/sokol88-dap/portled-platform/blob/main/docs/system/decisions/0001-typescript-react-router-for-portled-ui.md) fixes Node.js 26, whose release 26.15.1 ships npm 11.21.3. Every machine that has Node.js has it, and the official image too.

What has to be settled: exact versions, a lockfile, no code of a dependency at install time, and some distance to a release that was taken over an hour ago.

## Decision

- **npm**, in the version that the pinned Node.js ships. `.node-version` names Node.js for CI and the image. `engines.node` takes any 26.x, because a developer's machine is updated on its own schedule.
- `.npmrc`, committed:

  | Setting | Effect |
  |---|---|
  | `ignore-scripts=true` | No package runs code at install. A package that can't work without gets an ADR first. |
  | `save-exact=true` | `package.json` names exact versions |
  | `min-release-age=7` | A version is chosen only once it is seven days old. A security fix may go below that with `--min-release-age=0` for that one package, and the pull request says so. |
  | `allow-git=none` | Nothing comes from a Git address |
  | `strict-peer-deps=true` | A peer dependency that doesn't fit stops the install |
  | `engine-strict=true` | The wrong Node.js stops the install |

- Everything is installed with `npm ci`. CI runs `npm audit --omit=dev --audit-level=high` and `npm audit signatures`.
- A step adds a library only when its own code, tests or checks use it.

## Consequences

- A tool that downloads something at install does it as a named step instead, as Playwright does with `npx playwright install`.
- With `ignore-scripts`, `npm run x` doesn't run `prex` and `postx` either, so scripts call each other by name.
- A dependency is a week behind at first.

## Alternatives considered

- **pnpm 12.** It blocks install scripts by default, waits for a release's age, and refuses imports of packages that aren't declared. npm 11 now has the first two. It would be one more tool to install and pin on each machine, in CI and in the image: Node.js no longer ships Corepack, and the machine that builds this service has no pnpm. The linter covers undeclared imports, through `knip`.
- **Yarn 4.** The same extra tool, and less used with this framework.

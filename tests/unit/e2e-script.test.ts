import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

// What scripts/e2e tells Docker, and what it refuses. Programs in place of docker, git and node note what they were
// asked, so nothing starts and nothing is fetched. That the real ones do it is for the end-to-end run itself.

const ROOT = join(import.meta.dirname, "../..");
const API = "portled-e2e";
const UI = "portled-ui-e2e";
const API_SECRETS = ".e2e/portled-api.env";
const UI_SECRETS = ".e2e/portled-ui.env";

/** The merged configuration of a project, as far as the script looks at it. */
const joins = (network: string) =>
  JSON.stringify({ networks: { "portled-link": { name: network } } }, null, 2);

/** Notes its arguments, one call for each line, and what environment Compose has. */
const DOCKER = `#!/bin/sh
echo "$*" >> "$HOME/docker-calls"
if [ "$1" = compose ]; then env >> "$HOME/compose-environment"; fi
case "$*" in
  *"--project-name portled-ui-e2e "*" config "*) cat "$HOME/ui-config" ;;
  *"--project-name portled-e2e "*" config "*) cat "$HOME/api-config" ;;
  "ps "*) cat "$HOME/running" ;;
  "volume ls "*) cat "$HOME/volumes" ;;
esac
`;

interface Run {
  status: number | null;
  stderr: string;
  /** What Docker was asked, in its order. */
  calls: string[];
  /** The directory that the script ran in. */
  root: string;
  environment: string;
}

interface Given {
  apiConfig?: string;
  uiConfig?: string;
  /** The env files of the containers that are there already. */
  running?: (root: string) => string;
  volumes?: string;
  shell?: Record<string, string>;
}

function run(
  arguments_: readonly string[],
  {
    apiConfig = joins("portled-e2e-link"),
    uiConfig = joins("portled-e2e-link"),
    running = () => "",
    volumes = "",
    shell = {},
  }: Given = {},
): Run {
  // The script writes where it really is.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "e2e-script-")));
  for (const path of ["scripts/e2e", "tests/e2e", "deploy/docker"])
    cpSync(join(ROOT, path), join(root, path), { recursive: true });
  const programs = join(root, "programs");
  mkdirSync(programs);
  const place = (name: string, code: string) => {
    writeFileSync(join(programs, name), code, { mode: 0o755 });
  };
  place("docker", DOCKER);
  place("git", "#!/bin/sh\n");
  place("node", "#!/bin/sh\necho secret-of-the-client\n");
  for (const [file, content] of Object.entries({
    "docker-calls": "",
    "compose-environment": "",
    "api-config": apiConfig,
    "ui-config": uiConfig,
    running: running(root),
    volumes,
  }))
    writeFileSync(join(root, file), content);

  const { status, stderr } = spawnSync(join(root, "scripts/e2e"), arguments_, {
    encoding: "utf8",
    env: { ...shell, HOME: root, PATH: `${programs}:/usr/bin:/bin` },
  });
  const read = (file: string) => readFileSync(join(root, file), "utf8");
  return {
    status,
    stderr,
    calls: read("docker-calls").split("\n").slice(0, -1),
    root,
    environment: read("compose-environment"),
  };
}

const starts = (calls: readonly string[]) =>
  calls.filter((call) => / up( |$)/.test(call));

test("starts portled-api first, and then portled-ui, each under its own name", () => {
  const { status, stderr, calls } = run(["up"]);
  expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
  expect(
    starts(calls).map((call) => /--project-name (\S+)/.exec(call)?.[1]),
  ).toEqual([API, UI]);
  for (const call of starts(calls)) expect(call).toMatch(/ --wait/);
});

test.each([
  ["portled-api", { apiConfig: joins("portled-link") }],
  ["portled-ui", { uiConfig: joins("portled-link") }],
  // No longer written as expected, so nothing is known about it.
  ["portled-ui", { uiConfig: "{}" }],
])(
  "starts nothing if %s would join the network of another stack",
  (_name, given) => {
    const { status, stderr, calls } = run(["up"], given);
    expect(status).toBe(1);
    expect(stderr).toContain("portled-link");
    expect(starts(calls)).toEqual([]);
  },
);

test("nothing that the shell exports reaches Compose", () => {
  const shell = {
    COMPOSE_PROJECT_NAME: "portled",
    COMPOSE_FILE: "elsewhere.yaml",
    COMPOSE_PROFILES: "elsewhere",
    E2E_UI_IMAGE: "elsewhere",
    KEYCLOAK_PUBLIC_URL: "elsewhere",
    PORTLED_DB_PASSWORD: "elsewhere",
    PORTLED_UI_PUBLIC_URL: "elsewhere",
    PORTLED_UI_OIDC__CLIENT_SECRET: "elsewhere",
  };
  for (const command of ["up", "down"]) {
    const { status, environment } = run([command], { shell });
    expect(status).toBe(0);
    for (const name of Object.keys(shell))
      expect(environment).not.toContain(name);
  }
});

test("writes secrets that only the user can read, and other ones for each new stack", () => {
  const [one, other] = [run(["up"]), run(["up"])];
  for (const file of [API_SECRETS, UI_SECRETS])
    expect(statSync(join(one.root, file)).mode & 0o777).toBe(0o600);
  const secrets = ({ root }: Run) =>
    readFileSync(join(root, API_SECRETS), "utf8")
      .split("\n")
      .filter((line) => /(PASSWORD|SECRET|TOKEN|SECRET_ACCESS_KEY)=/.test(line))
      .map((line) => line.replace(/.*=/, ""));
  expect(secrets(one)).toHaveLength(7);
  for (const secret of secrets(one)) {
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(secrets(other)).not.toContain(secret);
  }
  expect(readFileSync(join(one.root, UI_SECRETS), "utf8")).toContain(
    "PORTLED_UI_OIDC__CLIENT_SECRET=secret-of-the-client\n",
  );
});

test("has GitHub mask each secret in its log", () => {
  const { root, stderr } = run(["up"], { shell: { GITHUB_ACTIONS: "true" } });
  const written = [API_SECRETS, UI_SECRETS]
    .flatMap((file) => readFileSync(join(root, file), "utf8").split("\n"))
    .filter((line) => /(PASSWORD|SECRET|TOKEN|SECRET_ACCESS_KEY)=/.test(line));
  expect(written).toHaveLength(8);
  expect(stderr.split("\n").slice(0, -1)).toEqual(
    written.map((line) => `::add-mask::${line.replace(/.*=/, "")}`),
  );
});

test("runs the image that it is given, and builds none of portled-ui then", () => {
  const { calls, root } = run(["up", "--image", "portled-ui:local"]);
  expect(readFileSync(join(root, UI_SECRETS), "utf8")).toContain(
    "E2E_UI_IMAGE=portled-ui:local\n",
  );
  const [, ui] = starts(calls);
  expect(ui).toContain("--no-build");
  expect(ui).not.toContain("--build ");
});

test.each([
  ["another checkout", { running: () => "/elsewhere/.e2e/portled-api.env\n" }],
  ["containers that are gone", { volumes: "portled-e2e_pgdata\n" }],
])("starts nothing over what is left of %s", (_name, given) => {
  const { status, stderr, calls, root } = run(["up"], given);
  expect(status).toBe(1);
  expect(stderr).toContain("scripts/e2e down");
  expect(starts(calls)).toEqual([]);
  expect(existsSync(join(root, API_SECRETS))).toBe(false);
});

test("down names the two projects, and takes no other", () => {
  const { status, calls } = run(["down"]);
  expect(status).toBe(0);
  expect(calls).toEqual([
    `compose --project-name ${UI} down --volumes`,
    `compose --project-name ${API} down --volumes`,
  ]);

  const refused = run(["down", "portled"]);
  expect(refused.status).toBe(2);
  expect(refused.calls).toEqual([]);
});

test.each([[[]], [["read"]], [["up", "portled"]], [["up", "--image"]]])(
  "explains itself when it is called with %j",
  (arguments_) => {
    const { status, stderr, calls } = run(arguments_);
    expect(status).toBe(2);
    expect(stderr).toContain("scripts/e2e up");
    expect(calls).toEqual([]);
  },
);

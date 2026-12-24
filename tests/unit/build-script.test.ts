import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

// Vite reads NODE_ENV and writes `import.meta.env.PROD` into the build. Built for development, the server has no assets.
// A program in place of React Router's command says what it was given, so that this needs no build.
test.each(["development", "test", undefined])(
  "builds for production when the shell has NODE_ENV=%s",
  (value) => {
    const root = mkdtempSync(join(tmpdir(), "build-script-"));
    copyFileSync(join(ROOT, "package.json"), join(root, "package.json"));
    mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
    writeFileSync(
      join(root, "node_modules/.bin/react-router"),
      '#!/bin/sh\necho "$1 for $NODE_ENV"\n',
      { mode: 0o755 },
    );

    const { stdout } = spawnSync("npm", ["run", "--silent", "build"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: value },
    });

    expect(stdout).toBe("build for production\n");
  },
);

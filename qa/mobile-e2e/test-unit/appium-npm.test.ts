import childProcess from "node:child_process";
import fs from "node:fs";
import nodeModule from "node:module";
import path from "node:path";
import { expect, test } from "vitest";

const require = nodeModule.createRequire(import.meta.url);

test("Appium's driver installation finds the suite's pinned npm on the PATH pnpm run gives it", () => {
  const pinnedNpm: { version: string } = require("npm/package.json");
  const npmOnPath = (process.env["PATH"] ?? "")
    .split(path.delimiter)
    .map((directory) => path.join(directory, "npm"))
    .find((candidate) => fs.existsSync(candidate));

  expect(npmOnPath).toBe(path.resolve(import.meta.dirname, "../node_modules/.bin/npm"));
  expect(childProcess.execFileSync("npm", ["--version"], { encoding: "utf8" }).trim()).toBe(
    pinnedNpm.version,
  );
});

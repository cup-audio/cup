import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";
import type { TestContext } from "vitest";

const HOOK = path.resolve(import.meta.dirname, "../../../.claude/hooks/disable-zsh-nomatch.sh");
const SESSION_START = JSON.stringify({ hook_event_name: "SessionStart", source: "startup" });
const FAILED_COMMANDS = {
  grep: "grep -rn needle docs --include=*.md --include=*.ts",
  ls: "ls android/app/*.jks",
  sed: "sed -n 1,60p knip.json*",
};

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "disable-zsh-nomatch-"));
  t.onTestFinished(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "docs"));
  await fs.writeFile(path.join(root, "docs/page.md"), "needle\n");
  await fs.writeFile(path.join(root, "docs/page.ts"), "needle\n");
  const envFile = path.join(root, "session-env.sh");
  await fs.writeFile(envFile, "");
  const options = { cwd: root, encoding: "utf8", env: { PATH: process.env["PATH"] } } as const;
  return {
    envFile,
    runHook: (env: Record<string, string> = { CLAUDE_ENV_FILE: envFile }) =>
      spawnSync(HOOK, { ...options, env: { ...options.env, ...env }, input: SESSION_START }),
    zsh: (command: string) =>
      spawnSync("zsh", ["-f", "-c", `source ${envFile} && eval "$1"`, "zsh", command], options),
    bash: (command: string) =>
      spawnSync(
        "bash",
        ["--norc", "--noprofile", "-c", `source ${envFile} && eval "$1"`, "bash", command],
        options,
      ),
    sh: (command: string) =>
      spawnSync("sh", ["-c", `. ${envFile} && eval "$1"`, "sh", command], options),
  };
}

test("without the hook, zsh aborts each command on a glob that matches nothing", async (t) => {
  const { zsh } = await fixture(t);
  for (const command of Object.values(FAILED_COMMANDS)) {
    const result = zsh(command);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes("no matches found"), result.stderr);
  }
});

test("after the hook, grep searches with unquoted --include patterns", async (t) => {
  const { runHook, zsh } = await fixture(t);
  assert.equal(runHook().status, 0);
  const result = zsh(FAILED_COMMANDS.grep);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n").toSorted(), [
    "docs/page.md:1:needle",
    "docs/page.ts:1:needle",
  ]);
});

test("after the hook, ls and sed run and report the missing file", async (t) => {
  const { runHook, zsh } = await fixture(t);
  assert.equal(runHook().status, 0);
  for (const [command, missing] of [
    [FAILED_COMMANDS.ls, "android/app/*.jks"],
    [FAILED_COMMANDS.sed, "knip.json*"],
  ] as const) {
    const result = zsh(command);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(`${missing}: No such file or directory`), result.stderr);
  }
});

test("after the hook, quoted patterns and globs that match behave as before", async (t) => {
  const { runHook, zsh } = await fixture(t);
  assert.equal(runHook().status, 0);
  assert.equal(zsh("grep -rn needle docs --include='*.md'").stdout, "docs/page.md:1:needle\n");
  assert.equal(zsh("echo docs/*.md").stdout, "docs/page.md\n");
});

test("after the hook, bash and sh still run commands", async (t) => {
  const { runHook, bash, sh } = await fixture(t);
  assert.equal(runHook().status, 0);
  for (const run of [bash, sh]) {
    const result = run("echo ran");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "ran\n");
  }
});

test("the hook succeeds and writes nothing without CLAUDE_ENV_FILE", async (t) => {
  const { envFile, runHook } = await fixture(t);
  const result = runHook({});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await fs.readFile(envFile, "utf8"), "");
});

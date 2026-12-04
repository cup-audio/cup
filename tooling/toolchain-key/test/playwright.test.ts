import { createPlaywrightDockerConfig } from "@patricktree-stack/config-playwright/playwright-docker";
import childProcess from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import url from "node:url";
import util from "node:util";
import { afterEach, expect, test } from "vitest";

const CLI = url.fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const execFile = util.promisify(childProcess.execFile);
const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("writes the reason as the image ID, the same on every run, when the Playwright Server image cannot be read", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "toolchain-key-"));
  directories.push(directory);
  const keyFile = path.join(directory, "nested", "playwright.json");
  const binDirectory = path.join(directory, "bin");
  await writeStoppedContainer(binDirectory);
  const env = {
    ...process.env,
    PATH: `${binDirectory}${path.delimiter}${process.env["PATH"] ?? ""}`,
  };

  await execFile(process.execPath, [CLI, "playwright", "--output", keyFile], { env });
  const firstKey = await fs.readFile(keyFile, "utf8");
  await execFile(process.execPath, [CLI, "playwright", "--output", keyFile], { env });
  const secondKey = await fs.readFile(keyFile, "utf8");

  expect(secondKey).toBe(firstKey);
  expect(JSON.parse(firstKey)).toStrictEqual({
    baseImageTag: expect.stringMatching(/^mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble$/),
    serverImage: {
      tag: expect.stringMatching(
        /^patricktree-stack\/playwright-server:v\d+\.\d+\.\d+-[0-9a-f]{12}$/,
      ),
      id: { unreadable: expect.stringContaining("container image inspect") },
    },
  });
});

test("builds a missing Playwright Server image, so the first run writes the same key as the next", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "toolchain-key-"));
  directories.push(directory);
  const keyFile = path.join(directory, "playwright.json");
  const buildLog = path.join(directory, "builds.log");
  const binDirectory = path.join(directory, "bin");
  await writeFakeContainer(binDirectory);
  const env = {
    ...process.env,
    PATH: `${binDirectory}${path.delimiter}${process.env["PATH"] ?? ""}`,
    FAKE_CONTAINER_BUILT_IMAGE: path.join(directory, "built-image"),
    FAKE_CONTAINER_BUILD_LOG: buildLog,
  };

  await execFile(process.execPath, [CLI, "playwright", "--output", keyFile], { env });
  const firstKey = await fs.readFile(keyFile, "utf8");
  await execFile(process.execPath, [CLI, "playwright", "--output", keyFile], { env });
  const secondKey = await fs.readFile(keyFile, "utf8");

  expect(secondKey).toBe(firstKey);
  expect(JSON.parse(firstKey)).toMatchObject({
    serverImage: { id: "built-by-fake-container" },
  });
  const builds = (await fs.readFile(buildLog, "utf8")).trim().split("\n");
  expect(builds).toHaveLength(1);
  expect(builds[0]).toMatch(
    /^build --quiet --build-arg PLAYWRIGHT_VERSION=\d+\.\d+\.\d+ --tag patricktree-stack\/playwright-server:v\d+\.\d+\.\d+-[0-9a-f]{12} \S+playwright-server-image$/,
  );
});

test("keys and builds the same Playwright Server image as the global setup of the shared Playwright configuration", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "toolchain-key-"));
  directories.push(directory);
  const keyFile = path.join(directory, "playwright.json");
  const binDirectory = path.join(directory, "bin");
  const globalSetupLog = path.join(directory, "global-setup.log");
  const readerLog = path.join(directory, "reader.log");
  await writeFailingContainer(binDirectory);
  const env = {
    ...process.env,
    PATH: `${binDirectory}${path.delimiter}${process.env["PATH"] ?? ""}`,
  };
  const { globalSetup } = createPlaywrightDockerConfig({ shouldUseDocker: true });
  if (typeof globalSetup !== "string") {
    throw new TypeError("the shared Playwright configuration must set one global setup file");
  }

  const globalSetupRun = await execFile(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      "const { default: globalSetup } = await import(process.argv[1]); await globalSetup();",
      url.pathToFileURL(globalSetup).href,
    ],
    { env: { ...env, FAKE_CONTAINER_LOG: globalSetupLog } },
  ).then(
    () => "passed",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  await execFile(process.execPath, [CLI, "playwright", "--output", keyFile], {
    env: { ...env, FAKE_CONTAINER_LOG: readerLog },
  });

  expect(globalSetupRun).toContain("Could not build the Playwright Server image");
  const globalSetupCalls = await readContainerCalls(globalSetupLog);
  const readerCalls = await readContainerCalls(readerLog);
  const globalSetupTag = globalSetupCalls
    .find((call) => call.startsWith("image inspect "))
    ?.split(" ")
    .at(-1);
  const key: unknown = JSON.parse(await fs.readFile(keyFile, "utf8"));
  expect(globalSetupTag).toMatch(
    /^patricktree-stack\/playwright-server:v\d+\.\d+\.\d+-[0-9a-f]{12}$/,
  );
  expect(key).toMatchObject({ serverImage: { tag: globalSetupTag } });
  const globalSetupBuild = globalSetupCalls.find((call) => call.startsWith("build "));
  expect(globalSetupBuild).toBeDefined();
  expect(readerCalls.filter((call) => call.startsWith("build "))).toStrictEqual([globalSetupBuild]);
});

async function readContainerCalls(log: string): Promise<string[]> {
  return (await fs.readFile(log, "utf8")).trim().split("\n");
}

async function writeStoppedContainer(binDirectory: string): Promise<void> {
  await writeExecutable(path.join(binDirectory, "container"), [
    "#!/bin/sh",
    'echo "Error: apiserver is not running and not registered with launchd" >&2',
    "exit 1",
  ]);
}

async function writeFailingContainer(binDirectory: string): Promise<void> {
  await writeExecutable(path.join(binDirectory, "container"), [
    "#!/bin/sh",
    'echo "$*" >> "${FAKE_CONTAINER_LOG}"',
    'if [ "$1" = "image" ]; then',
    '  echo "Error: image not found: ${3}" >&2',
    "  exit 1",
    "fi",
    'echo "fake container fails every build" >&2',
    "exit 1",
  ]);
}

async function writeFakeContainer(binDirectory: string): Promise<void> {
  await writeExecutable(path.join(binDirectory, "container"), [
    "#!/bin/sh",
    'if [ "$1" = "build" ]; then',
    '  echo "$*" >> "${FAKE_CONTAINER_BUILD_LOG}"',
    '  touch "${FAKE_CONTAINER_BUILT_IMAGE}"',
    "  exit 0",
    "fi",
    'if [ -f "${FAKE_CONTAINER_BUILT_IMAGE}" ]; then',
    '  echo \'[{"id":"built-by-fake-container"}]\'',
    "  exit 0",
    "fi",
    'echo "Error: image not found: ${3}" >&2',
    "exit 1",
  ]);
}

async function writeExecutable(file: string, lines: string[]): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, [...lines, ""].join("\n"));
  await fs.chmod(file, 0o755);
}

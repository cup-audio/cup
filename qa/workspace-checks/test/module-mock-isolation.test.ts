import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { expect, test } from "vitest";
import { configDefaults } from "vitest/config";
import { z } from "zod";

import { findModuleMockIsolationProblems, type VitestPackage } from "#src/module-mock-isolation.ts";

import { listWorkspaceProjects, REPOSITORY_ROOT } from "#test/workspace-projects.ts";

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const VITEST_CONFIG_FILE = /^vitest(?:\.[\w-]+)?\.config\.[cm]?[jt]s$/;

const vitestConfigModuleSchema = z.object({
  default: z.object({
    test: z
      .object({ isolate: z.boolean().optional(), projects: z.array(z.unknown()).optional() })
      .optional(),
  }),
});

function readVitestPackages(): VitestPackage[] {
  const projects = listWorkspaceProjects().toSorted(
    (left, right) => right.directory.length - left.directory.length,
  );
  const filesByDirectory = new Map<string, string[]>();
  for (const file of listSourceFiles()) {
    const project = projects.find(({ directory }) => file.startsWith(`${directory}/`));
    if (project !== undefined) {
      const files = filesByDirectory.get(project.directory) ?? [];
      files.push(path.posix.relative(project.directory, file));
      filesByDirectory.set(project.directory, files);
    }
  }

  return projects.map(({ name, directory, absolutePath }) => {
    const sourceFiles = filesByDirectory.get(directory) ?? [];
    return {
      name,
      directory,
      sourceFiles,
      readFile: (relativePath) =>
        fs.promises.readFile(path.join(absolutePath, relativePath), "utf8"),
      vitestConfigFiles: sourceFiles.filter((file) => VITEST_CONFIG_FILE.test(file)),
      isIsolated: (configFile) => isIsolated(path.join(absolutePath, configFile)),
    };
  });
}

function listSourceFiles(): string[] {
  const output = childProcess.execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: REPOSITORY_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return output
    .split("\0")
    .filter(
      (file) =>
        SOURCE_FILE.test(file) &&
        fs.lstatSync(path.join(REPOSITORY_ROOT, file), { throwIfNoEntry: false })?.isFile() ===
          true,
    );
}

async function isIsolated(configPath: string): Promise<boolean> {
  const { test: options } = vitestConfigModuleSchema.parse(
    await import(url.pathToFileURL(configPath).href),
  ).default;
  if (options?.projects !== undefined) {
    throw new Error(
      `${path.relative(REPOSITORY_ROOT, configPath)} defines \`test.projects\`, whose isolation the module mock isolation check does not read; extend the check before mocking modules in this package.`,
    );
  }
  return options?.isolate ?? configDefaults.isolate;
}

function findPackage(packages: VitestPackage[], name: string): VitestPackage {
  const vitestPackage = packages.find((candidate) => candidate.name === name);
  if (vitestPackage === undefined) {
    throw new Error(`No workspace package ${name}`);
  }
  return vitestPackage;
}

test("every workspace package that mocks modules runs its test files isolated", async () => {
  const packages = readVitestPackages();

  expect(packages.map((vitestPackage) => vitestPackage.name)).toContain("@cup/api-server");
  expect(await findModuleMockIsolationProblems(packages)).toEqual([]);
});

test("the check reads the module mocks and the config isolation of real packages", async () => {
  const packages = readVitestPackages();
  const apiServer = findPackage(packages, "@cup/api-server");

  expect(await apiServer.isIsolated("vitest.config.ts")).toBe(true);
  expect(await findPackage(packages, "@cup/accounts").isIsolated("vitest.config.ts")).toBe(false);
  expect(
    await findModuleMockIsolationProblems([{ ...apiServer, isIsolated: async () => false }]),
  ).toEqual([
    expect.stringMatching(/^`@cup\/api-server` calls `vi\.mock` in libs\/api-server\/test\//),
  ]);
});

function createPackage({
  files,
  isolatedConfigs,
}: {
  files: Record<string, string>;
  isolatedConfigs: Record<string, boolean>;
}): VitestPackage {
  return {
    name: "@cup/example",
    directory: "libs/example",
    sourceFiles: Object.keys(files),
    readFile: async (relativePath) => {
      const content = files[relativePath];
      if (content === undefined) {
        throw new Error(`No fixture file ${relativePath}`);
      }
      return content;
    },
    vitestConfigFiles: Object.keys(isolatedConfigs),
    isIsolated: async (configFile) => {
      const isolated = isolatedConfigs[configFile];
      if (isolated === undefined) {
        throw new Error(`No fixture config ${configFile}`);
      }
      return isolated;
    },
  };
}

const MOCKING_TEST = [
  'import { expect, test, vi } from "vitest";',
  'vi.mock("@sentry/core", () => ({ captureException: vi.fn() }));',
  'test("captures", () => expect(true).toBe(true));',
].join("\n");

test("a package that mocks modules under a config without isolation is reported", async () => {
  const project = createPackage({
    files: { "test/capture.test.ts": MOCKING_TEST },
    isolatedConfigs: { "vitest.config.ts": false },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([
    "`@cup/example` calls `vi.mock` in libs/example/test/capture.test.ts, but libs/example/vitest.config.ts runs test files without isolation; set `test.isolate: true` there, because test files that share a worker share loaded modules, so a mock has no effect once another file in the worker loaded the real module.",
  ]);
});

test("a package that mocks modules under configs with isolation passes", async () => {
  const project = createPackage({
    files: { "test/capture.test.ts": MOCKING_TEST },
    isolatedConfigs: { "vitest.config.ts": true, "vitest.evals.config.ts": true },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([]);
});

test("a package without module mocks may run test files without isolation", async () => {
  const project = createPackage({
    files: {
      "test/capture.test.ts": [
        'import { expect, test, vi } from "vitest";',
        "const capture = vi.fn();",
        'test("captures", () => expect(vi.mocked(capture)).not.toHaveBeenCalled());',
      ].join("\n"),
    },
    isolatedConfigs: { "vitest.config.ts": false },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([]);
});

test("a module mock call quoted in a string is not a module mock", async () => {
  const project = createPackage({
    files: {
      "test/rule.test.ts": [
        'import { expect, test } from "vitest";',
        "const fixture = 'vi.mock(\"@sentry/core\");';",
        'const template = `vi.doMock("@sentry/core")`;',
        'test("reads fixtures", () => expect(fixture + template).toContain("mock"));',
      ].join("\n"),
    },
    isolatedConfigs: { "vitest.config.ts": false },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([]);
});

test("each config without isolation is reported with every mocking file", async () => {
  const project = createPackage({
    files: {
      "test/setup.ts": MOCKING_TEST,
      "test/retry.test.mts": [
        'import { test, vi } from "vitest";',
        'test("retries", async () => {',
        '  vi.doMock("#src/clock.ts", () => ({ now: () => 0 }));',
        '  await import("#src/retry.ts");',
        "});",
      ].join("\n"),
      "src/retry.ts": "export const retry = () => undefined;",
    },
    isolatedConfigs: { "vitest.config.ts": true, "vitest.evals.config.ts": false },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([
    "`@cup/example` calls `vi.mock` and `vi.doMock` in libs/example/test/setup.ts and libs/example/test/retry.test.mts, but libs/example/vitest.evals.config.ts runs test files without isolation; set `test.isolate: true` there, because test files that share a worker share loaded modules, so a mock has no effect once another file in the worker loaded the real module.",
  ]);
});

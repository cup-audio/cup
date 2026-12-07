import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { expect, test } from "vitest";
import { z } from "zod";

import {
  findModuleMockIsolationProblems,
  type VitestTestOptions,
  type WorkspacePackage,
} from "#src/module-mock-isolation.ts";

import { listWorkspaceProjects, REPOSITORY_ROOT } from "#test/workspace-projects.ts";

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

const vitestConfigModuleSchema = z.object({
  default: z.object({
    test: z
      .object({ isolate: z.boolean().optional(), projects: z.array(z.unknown()).optional() })
      .optional(),
  }),
});

function readWorkspacePackages(): WorkspacePackage[] {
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

  return projects.map(({ name, directory, absolutePath }) => ({
    name,
    directory,
    sourceFiles: filesByDirectory.get(directory) ?? [],
    readFile: (relativePath) => fs.promises.readFile(path.join(absolutePath, relativePath), "utf8"),
    readVitestTestOptions: async (configFile) =>
      vitestConfigModuleSchema.parse(
        await import(url.pathToFileURL(path.join(absolutePath, configFile)).href),
      ).default.test ?? {},
  }));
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

function findPackage(packages: WorkspacePackage[], name: string): WorkspacePackage {
  const workspacePackage = packages.find((candidate) => candidate.name === name);
  if (workspacePackage === undefined) {
    throw new Error(`No workspace package ${name}`);
  }
  return workspacePackage;
}

test("every workspace package that mocks modules runs its test files isolated", async () => {
  const packages = readWorkspacePackages();

  expect(packages.map((workspacePackage) => workspacePackage.name)).toContain("@cup/api-server");
  expect(await findModuleMockIsolationProblems(packages)).toEqual([]);
});

test("the check reads the module mocks and the Vitest config of real packages", async () => {
  const packages = readWorkspacePackages();
  const apiServer = findPackage(packages, "@cup/api-server");
  const workspaceChecks = findPackage(packages, "@cup/workspace-checks");

  expect(await apiServer.readVitestTestOptions("vitest.config.ts")).toMatchObject({
    isolate: true,
  });
  expect(await workspaceChecks.readVitestTestOptions("vitest.config.ts")).toMatchObject({
    isolate: false,
  });
  expect(
    await findModuleMockIsolationProblems([
      { ...apiServer, readVitestTestOptions: async () => ({ isolate: false }) },
    ]),
  ).toEqual([
    expect.stringMatching(/^`@cup\/api-server` calls `vi\.mock` in libs\/api-server\/test\//),
  ]);
});

function createPackage({
  files,
  configs,
}: {
  files: Record<string, string>;
  configs: Record<string, VitestTestOptions>;
}): WorkspacePackage {
  return {
    name: "@cup/example",
    directory: "libs/example",
    sourceFiles: [...Object.keys(files), ...Object.keys(configs)],
    readFile: async (relativePath) => {
      const content =
        files[relativePath] ?? (relativePath in configs ? "export default {};" : undefined);
      if (content === undefined) {
        throw new Error(`No fixture file ${relativePath}`);
      }
      return content;
    },
    readVitestTestOptions: async (configFile) => {
      const options = configs[configFile];
      if (options === undefined) {
        throw new Error(`No fixture config ${configFile}`);
      }
      return options;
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
    configs: { "vitest.config.ts": { isolate: false } },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([
    "`@cup/example` calls `vi.mock` in libs/example/test/capture.test.ts, but libs/example/vitest.config.ts runs test files without isolation; set `test.isolate: true` there.",
  ]);
});

test("a package that mocks modules under configs with isolation passes", async () => {
  const project = createPackage({
    files: { "test/capture.test.ts": MOCKING_TEST },
    configs: { "vitest.config.ts": { isolate: true }, "vitest.evals.config.ts": { isolate: true } },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([]);
});

test("a config that leaves isolation unset runs test files isolated, as Vitest does by default", async () => {
  const project = createPackage({
    files: { "test/capture.test.ts": MOCKING_TEST },
    configs: { "vitest.config.ts": {} },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([]);
});

test("a config with projects is reported, because the check does not read their isolation", async () => {
  const project = createPackage({
    files: { "test/capture.test.ts": MOCKING_TEST },
    configs: { "vitest.config.ts": { isolate: true, projects: [{ test: { name: "unit" } }] } },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([
    "`@cup/example` calls `vi.mock` in libs/example/test/capture.test.ts, but libs/example/vitest.config.ts defines `test.projects`, whose isolation this check does not read; extend the check to read each project's `test.isolate`.",
  ]);
});

test("only Vitest configs at the package root are read as configs", async () => {
  const project = createPackage({
    files: {
      "test/capture.test.ts": MOCKING_TEST,
      "vite.config.ts": "export default {};",
      "test/vitest.config.ts": "export default {};",
    },
    configs: { "vitest.config.ts": { isolate: true } },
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
    configs: { "vitest.config.ts": { isolate: false } },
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
    configs: { "vitest.config.ts": { isolate: false } },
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
    configs: {
      "vitest.config.ts": { isolate: true },
      "vitest.evals.config.ts": { isolate: false },
    },
  });

  expect(await findModuleMockIsolationProblems([project])).toEqual([
    "`@cup/example` calls `vi.mock` and `vi.doMock` in libs/example/test/setup.ts and libs/example/test/retry.test.mts, but libs/example/vitest.evals.config.ts runs test files without isolation; set `test.isolate: true` there.",
  ]);
});

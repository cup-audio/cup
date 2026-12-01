import fs from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { z } from "zod";

import { listWorkspaceProjects, REPOSITORY_ROOT } from "#test/workspace-projects.ts";

const manifestSchema = z.object({ files: z.unknown().optional() });

test("no workspace package.json sets files, because no package is published", async () => {
  const directories = [
    REPOSITORY_ROOT,
    ...listWorkspaceProjects().map(({ absolutePath }) => absolutePath),
  ];

  const directoriesSettingFiles: string[] = [];
  for (const directory of directories) {
    const manifest = manifestSchema.parse(
      JSON.parse(await fs.readFile(path.join(directory, "package.json"), "utf8")),
    );
    if (manifest.files !== undefined) {
      directoriesSettingFiles.push(path.relative(REPOSITORY_ROOT, directory) || ".");
    }
  }

  expect(directoriesSettingFiles).toEqual([]);
});

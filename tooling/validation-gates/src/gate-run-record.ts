import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import type { GateRun } from "#src/run-gate.ts";

const RECORD_DIRECTORY = path.resolve(import.meta.dirname, "../.runs");

const GATE_RUN_RECORD = z.object({
  gate: z.string(),
  isPassed: z.boolean(),
  summary: z.string(),
  commit: z
    .object({ sha: z.string(), shortSha: z.string(), hasUncommittedChanges: z.boolean() })
    .optional(),
});

export type GateRunRecord = z.infer<typeof GATE_RUN_RECORD>;

export async function writeGateRunRecord(gate: string, run: GateRun): Promise<void> {
  await fs.mkdir(RECORD_DIRECTORY, { recursive: true });
  const record: GateRunRecord = { gate, ...run };
  await fs.writeFile(recordPath(gate), `${JSON.stringify(record, undefined, 2)}\n`);
}

export async function readGateRunRecord(gate: string): Promise<GateRunRecord | undefined> {
  let content: string;
  try {
    content = await fs.readFile(recordPath(gate), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  return GATE_RUN_RECORD.parse(JSON.parse(content));
}

function recordPath(gate: string): string {
  return path.join(RECORD_DIRECTORY, `${gate}.json`);
}

import {
  parseProcessStartTimes,
  type StartTimeLookup,
} from "@cup/runtime-verification-lock/process-start-time";

import { run } from "#src/host.ts";

export type RunOwner = {
  readonly pid: number;
  readonly startedAt: string;
};

export async function readRunOwner(): Promise<RunOwner> {
  const startedAt = parseProcessStartTimes(
    await readPs(["-o", "pid=,lstart=", "-p", String(process.pid)]),
  )(process.pid);
  if (startedAt === undefined) {
    throw new Error(`\`ps\` did not list this process, ${process.pid}.`);
  }
  return { pid: process.pid, startedAt };
}

export function isRunOwnerAlive(owner: RunOwner, startTimeOf: StartTimeLookup): boolean {
  return startTimeOf(owner.pid) === owner.startedAt;
}

async function readPs(args: readonly string[]): Promise<string> {
  const { stdout } = await run("ps", args, { env: { ...process.env, LC_ALL: "C" } });
  return stdout;
}

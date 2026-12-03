import childProcess from "node:child_process";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { Temporal } from "temporal-polyfill";

import {
  acquireDirectoryLock,
  isLockHolderAlive,
  readLockHolder,
  type LockHolder,
} from "#src/directory-lock.ts";

export type RuntimeVerificationLockOptions = {
  command: string;
  env?: NodeJS.ProcessEnv;
  lockPath?: string;
  pollIntervalMs?: number;
  reportIntervalMs?: number;
  log?: (message: string) => void;
};

export const RUNTIME_VERIFICATION_LOCK_ENV = "CUP_RUNTIME_VERIFICATION_LOCK";

export const RUNTIME_VERIFICATION_LOCK_PATH = path.join(
  os.homedir(),
  ".cache",
  "cup",
  "runtime-verification.lock",
);

const DEFAULT_POLL_INTERVAL_MS = 1000;
const DEFAULT_REPORT_INTERVAL_MS = 30_000;

export async function withRuntimeVerificationLock<T>(
  options: RuntimeVerificationLockOptions,
  action: (env: NodeJS.ProcessEnv) => Promise<T>,
): Promise<T> {
  const {
    env = process.env,
    lockPath = RUNTIME_VERIFICATION_LOCK_PATH,
    reportIntervalMs = DEFAULT_REPORT_INTERVAL_MS,
    log = (message) => process.stderr.write(`[runtime verification lock] ${message}\n`),
  } = options;

  const inheritedToken = env[RUNTIME_VERIFICATION_LOCK_ENV];
  if (inheritedToken !== undefined && inheritedToken !== "") {
    const holder = await readLockHolder(lockPath);
    if (holder?.token === inheritedToken && (await isLockHolderAlive(holder))) {
      return action(env);
    }
  }

  const waitStartedAt = performance.now();
  let lastReportAt: number | undefined;
  const lock = await acquireDirectoryLock({
    lockPath,
    waitingFor: "the runtime verification lock",
    pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
    command: options.command,
    checkout: findCheckout(),
    onWaiting: (holder) => {
      if (lastReportAt !== undefined && performance.now() - lastReportAt < reportIntervalMs) {
        return;
      }
      lastReportAt = performance.now();
      log(describeWait(holder, performance.now() - waitStartedAt));
    },
  });
  if (lastReportAt !== undefined) {
    log(`Took the lock after waiting ${formatDuration(performance.now() - waitStartedAt)}.`);
  }

  try {
    return await action({ ...env, [RUNTIME_VERIFICATION_LOCK_ENV]: lock.holder.token });
  } finally {
    await lock.release();
  }
}

function describeWait(holder: LockHolder | undefined, waitedMs: number): string {
  const waited = `Waiting for ${formatDuration(waitedMs)} so far`;
  if (holder === undefined) {
    return `${waited}; the lock's holder has not recorded itself yet.`;
  }
  const since = Temporal.Instant.from(holder.since);
  const heldMs = Temporal.Now.instant().epochMilliseconds - since.epochMilliseconds;
  const sinceTime = since
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainTime()
    .round("second")
    .toString();
  return `${waited}. Only one heavy test suite runs on this Mac at a time, and this one is queued behind \`${holder.command}\` in ${holder.checkout} (PID ${holder.pid}), which holds the lock since ${sinceTime} (${formatDuration(heldMs)}).`;
}

function findCheckout(): string {
  const result = childProcess.spawnSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : process.cwd();
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds} s`;
}

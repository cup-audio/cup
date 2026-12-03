import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { Temporal } from "temporal-polyfill";
import { z } from "zod";

import { readProcessStartTimes } from "#src/process-start-time.ts";

export type LockHolder = z.infer<typeof LOCK_HOLDER>;

export type HeldLock = {
  readonly holder: LockHolder;
  release: () => Promise<void>;
};

export type LockOptions = {
  lockPath: string;
  waitingFor: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  command?: string;
  checkout?: string;
  onWaiting?: (holder: LockHolder | undefined) => void;
};

const LOCK_HOLDER = z.object({
  pid: z.number().int(),
  startedAt: z.string(),
  token: z.string(),
  since: z.string(),
  checkout: z.string(),
  command: z.string(),
});

const HOLDER_FILE = "holder.json";
const ABANDONED_AFTER_MS = 10_000;
const DEFAULT_POLL_INTERVAL_MS = 250;
const RELEASING_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

export async function withDirectoryLock<T>(
  options: LockOptions,
  action: (holder: LockHolder) => Promise<T>,
): Promise<T> {
  const lock = await acquireDirectoryLock(options);
  try {
    return await action(lock.holder);
  } finally {
    await lock.release();
  }
}

export async function acquireDirectoryLock(options: LockOptions): Promise<HeldLock> {
  const { lockPath, timeoutMs } = options;
  const holder = await describeThisProcess(options);
  const deadline = timeoutMs === undefined ? Infinity : performance.now() + timeoutMs;
  await fs.mkdir(path.dirname(lockPath), { recursive: true });

  for (;;) {
    if (await tryCreateLock(lockPath, holder)) {
      const releaseOnExit = () => releaseLockSync(lockPath, holder.token);
      const releaseOnSignal = (signal: NodeJS.Signals) => {
        if (process.listenerCount(signal) > 1) {
          return;
        }
        releaseOnExit();
        removeListeners();
        process.kill(process.pid, signal);
      };
      const removeListeners = () => {
        process.off("exit", releaseOnExit);
        for (const signal of RELEASING_SIGNALS) {
          process.off(signal, releaseOnSignal);
        }
      };
      process.on("exit", releaseOnExit);
      for (const signal of RELEASING_SIGNALS) {
        process.on(signal, releaseOnSignal);
      }
      return {
        holder,
        release: async () => {
          removeListeners();
          await releaseLock(lockPath, holder.token);
        },
      };
    }

    const current = await readLockHolder(lockPath);
    if (await isAbandoned(lockPath, current)) {
      await takeOverAbandonedLock(lockPath, current);
    } else {
      options.onWaiting?.(current);
    }

    if (performance.now() > deadline) {
      throw new Error(`Timed out after ${String(timeoutMs)} ms waiting for ${options.waitingFor}.`);
    }
    await new Promise((resolve) =>
      setTimeout(resolve, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS),
    );
  }
}

export async function readLockHolder(lockPath: string): Promise<LockHolder | undefined> {
  const content = await fs
    .readFile(path.join(lockPath, HOLDER_FILE), "utf8")
    .catch((error: unknown) => {
      if (isErrorWithCode(error, "ENOENT")) {
        return undefined;
      }
      throw error;
    });
  if (content === undefined) {
    return undefined;
  }
  return LOCK_HOLDER.parse(JSON.parse(content));
}

export async function isLockHolderAlive(holder: LockHolder): Promise<boolean> {
  const startTimeOf = await readProcessStartTimes();
  return startTimeOf(holder.pid) === holder.startedAt;
}

async function describeThisProcess(options: LockOptions): Promise<LockHolder> {
  const startedAt = (await readProcessStartTimes())(process.pid);
  if (startedAt === undefined) {
    throw new Error(`\`ps\` did not list this process, ${process.pid}.`);
  }
  return {
    pid: process.pid,
    startedAt,
    token: crypto.randomUUID(),
    since: Temporal.Now.instant().toString(),
    checkout: options.checkout ?? process.cwd(),
    command: options.command ?? process.argv.slice(1).join(" "),
  };
}

async function tryCreateLock(lockPath: string, holder: LockHolder): Promise<boolean> {
  try {
    await fs.mkdir(lockPath);
  } catch (error) {
    if (isErrorWithCode(error, "EEXIST")) {
      return false;
    }
    throw error;
  }
  const holderFile = path.join(lockPath, HOLDER_FILE);
  await fs.writeFile(`${holderFile}.${holder.token}`, JSON.stringify(holder));
  await fs.rename(`${holderFile}.${holder.token}`, holderFile);
  return true;
}

async function isAbandoned(lockPath: string, holder: LockHolder | undefined): Promise<boolean> {
  if (holder !== undefined) {
    return !(await isLockHolderAlive(holder));
  }
  return isOlderThan(lockPath, ABANDONED_AFTER_MS);
}

async function takeOverAbandonedLock(
  lockPath: string,
  abandonedHolder: LockHolder | undefined,
): Promise<void> {
  const takeoverPath = `${lockPath}.takeover`;
  try {
    await fs.mkdir(takeoverPath);
  } catch (error) {
    if (!isErrorWithCode(error, "EEXIST")) {
      throw error;
    }
    if (await isOlderThan(takeoverPath, ABANDONED_AFTER_MS)) {
      await fs.rm(takeoverPath, { recursive: true, force: true });
    }
    return;
  }

  try {
    const holder = await readLockHolder(lockPath);
    if (holder?.token === abandonedHolder?.token && (await isAbandoned(lockPath, holder))) {
      await fs.rm(lockPath, { recursive: true, force: true });
    }
  } finally {
    await fs.rm(takeoverPath, { recursive: true, force: true });
  }
}

async function releaseLock(lockPath: string, token: string): Promise<void> {
  const holder = await readLockHolder(lockPath).catch(() => undefined);
  if (holder?.token === token) {
    await fs.rm(lockPath, { recursive: true, force: true });
  }
}

function releaseLockSync(lockPath: string, token: string): void {
  const holderFile = path.join(lockPath, HOLDER_FILE);
  if (!fsSync.existsSync(holderFile)) {
    return;
  }
  const holder = LOCK_HOLDER.safeParse(JSON.parse(fsSync.readFileSync(holderFile, "utf8")));
  if (holder.success && holder.data.token === token) {
    fsSync.rmSync(lockPath, { recursive: true, force: true });
  }
}

async function isOlderThan(directory: string, ageMs: number): Promise<boolean> {
  const stats = await fs.stat(directory).catch((error: unknown) => {
    if (isErrorWithCode(error, "ENOENT")) {
      return undefined;
    }
    throw error;
  });
  return stats !== undefined && Temporal.Now.instant().epochMilliseconds - stats.mtimeMs > ageMs;
}

function isErrorWithCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

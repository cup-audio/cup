import childProcess from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

import { acquireDirectoryLock, readLockHolder } from "#src/directory-lock.ts";
import { readProcessStartTimes } from "#src/process-start-time.ts";
import {
  RUNTIME_VERIFICATION_LOCK_ENV,
  withRuntimeVerificationLock,
} from "#src/runtime-verification-lock.ts";

let directory: string;
let lockPath: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "runtime-verification-lock-"));
  lockPath = path.join(directory, "runtime-verification.lock");
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

test("a second run waits for the holder, reports it, and runs once the holder releases", async () => {
  const events: string[] = [];
  const messages: string[] = [];
  const { promise: firstHolds, resolve: releaseFirst } = Promise.withResolvers<void>();

  const first = withRuntimeVerificationLock(
    { command: "first suite", lockPath, pollIntervalMs: 20, env: {}, log: () => {} },
    async () => {
      events.push("first started");
      await firstHolds;
      events.push("first finished");
    },
  );
  await expect.poll(() => events).toContain("first started");

  const second = withRuntimeVerificationLock(
    {
      command: "second suite",
      lockPath,
      pollIntervalMs: 20,
      reportIntervalMs: 0,
      env: {},
      log: (message) => messages.push(message),
    },
    async () => {
      events.push("second started");
    },
  );
  await expect.poll(() => messages.length).toBeGreaterThan(1);
  expect(events).toEqual(["first started"]);
  expect(messages[0]).toContain("`first suite`");
  expect(messages[0]).toContain(`PID ${process.pid}`);

  releaseFirst();
  await Promise.all([first, second]);

  expect(events).toEqual(["first started", "first finished", "second started"]);
  expect(messages.at(-1)).toMatch(/^Took the lock after waiting/u);
  await expect(fs.stat(lockPath)).rejects.toThrow("ENOENT");
});

test("a run that inherits the holder's token through the environment does not wait for it", async () => {
  await withRuntimeVerificationLock(
    { command: "gate", lockPath, env: {}, log: () => {} },
    async (env) => {
      expect(env[RUNTIME_VERIFICATION_LOCK_ENV]).toBeDefined();
      const nested = await withRuntimeVerificationLock(
        { command: "suite", lockPath, env, log: () => {} },
        async (nestedEnv) => nestedEnv[RUNTIME_VERIFICATION_LOCK_ENV],
      );
      expect(nested).toBe(env[RUNTIME_VERIFICATION_LOCK_ENV]);
      expect((await readLockHolder(lockPath))?.command).toBe("gate");
    },
  );
  await expect(fs.stat(lockPath)).rejects.toThrow("ENOENT");
});

test("a token that is not the holder's does not let a run skip the lock", async () => {
  const held = await acquireDirectoryLock({ lockPath, waitingFor: "the test lock" });
  const attempt = withRuntimeVerificationLock(
    {
      command: "suite",
      lockPath,
      pollIntervalMs: 20,
      env: { [RUNTIME_VERIFICATION_LOCK_ENV]: "someone-elses-token" },
      log: () => {},
    },
    async () => "ran",
  );
  const outcome = await Promise.race([
    attempt,
    new Promise((resolve) => setTimeout(() => resolve("waiting"), 300)),
  ]);
  expect(outcome).toBe("waiting");

  await held.release();
  await expect(attempt).resolves.toBe("ran");
});

test("takes over the lock of a holder that was killed", async () => {
  const holderProcess = childProcess.spawn(
    process.execPath,
    [path.join(import.meta.dirname, "../src/cli.ts"), "sleep", "60"],
    { env: { ...process.env, HOME: directory }, stdio: "ignore" },
  );
  const killedLockPath = path.join(directory, ".cache/cup/runtime-verification.lock");
  await expect.poll(() => readLockHolder(killedLockPath), { timeout: 10_000 }).toBeDefined();
  holderProcess.kill("SIGKILL");
  await new Promise((resolve) => holderProcess.on("exit", resolve));

  const lock = await acquireDirectoryLock({
    lockPath: killedLockPath,
    waitingFor: "the test lock",
    timeoutMs: 5000,
  });
  expect(lock.holder.pid).toBe(process.pid);
  await lock.release();
});

test("takes over the lock of a holder whose process ID another process reuses", async () => {
  const startTimeOf = await readProcessStartTimes();
  await fs.mkdir(lockPath);
  await fs.writeFile(
    path.join(lockPath, "holder.json"),
    JSON.stringify({
      pid: process.pid,
      startedAt: `${startTimeOf(process.pid)}0`,
      token: "earlier-holder",
      since: "2026-12-03T10:00:00Z",
      checkout: "/elsewhere",
      command: "an earlier suite",
    }),
  );

  const lock = await acquireDirectoryLock({
    lockPath,
    waitingFor: "the test lock",
    timeoutMs: 5000,
  });
  expect(lock.holder.token).not.toBe("earlier-holder");
  await lock.release();
});

test("releases the lock when the holding command exits on SIGTERM", async () => {
  const holderProcess = childProcess.spawn(
    process.execPath,
    [path.join(import.meta.dirname, "../src/cli.ts"), "sleep", "60"],
    { env: { ...process.env, HOME: directory }, stdio: "ignore" },
  );
  const heldLockPath = path.join(directory, ".cache/cup/runtime-verification.lock");
  await expect.poll(() => readLockHolder(heldLockPath), { timeout: 10_000 }).toBeDefined();

  holderProcess.kill("SIGTERM");
  await new Promise((resolve) => holderProcess.on("exit", resolve));

  await expect(fs.stat(heldLockPath)).rejects.toThrow("ENOENT");
});

#!/usr/bin/env node
import { Command } from "@commander-js/extra-typings";
import childProcess from "node:child_process";
import os from "node:os";
import process from "node:process";

import { withRuntimeVerificationLock } from "#src/runtime-verification-lock.ts";

const program = new Command()
  .name("runtime-verification-lock")
  .description(
    "Run a heavy test suite under the runtime verification lock, so only one heavy suite runs on this Mac at a time",
  )
  .showHelpAfterError()
  .passThroughOptions()
  .allowUnknownOption()
  .argument("<command...>", "command to run while holding the lock")
  .action(async ([executable = "", ...args]) => {
    process.exitCode = await withRuntimeVerificationLock(
      { command: [executable, ...args].join(" ") },
      (env) => runHoldingLock(executable, args, env),
    );
  });

await program.parseAsync();

function ignoreInterrupt(): void {}

async function runHoldingLock(
  executable: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<number> {
  const child = childProcess.spawn(executable, args, { env, stdio: "inherit" });
  const forwardTermination = () => child.kill("SIGTERM");
  process.on("SIGINT", ignoreInterrupt);
  process.on("SIGTERM", forwardTermination);
  process.on("SIGHUP", forwardTermination);
  try {
    return await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (exitCode, signal) =>
        resolve(exitCode ?? 128 + (signal === null ? 0 : os.constants.signals[signal])),
      );
    });
  } finally {
    process.off("SIGINT", ignoreInterrupt);
    process.off("SIGTERM", forwardTermination);
    process.off("SIGHUP", forwardTermination);
  }
}

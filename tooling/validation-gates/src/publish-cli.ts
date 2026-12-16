import { Argument, Command } from "@commander-js/extra-typings";
import process from "node:process";

import { PUBLISHABLE_GATE_NAMES, PublishRefusal, publishGateRun } from "#src/publish-gate-run.ts";

const program = new Command()
  .name("publish-gate-run")
  .description(
    "Publish this checkout's last run of a gate as an artifact on the branch's open pull request",
  )
  .showHelpAfterError()
  .addArgument(
    new Argument("<gate>", "the gate whose last run to publish").choices(PUBLISHABLE_GATE_NAMES),
  )
  .action(async (gateName) => {
    try {
      const { url, isPassed } = await publishGateRun(gateName);
      console.log(`Published the ${isPassed ? "passing" : "failing"} ${gateName} gate run: ${url}`);
    } catch (error) {
      if (!(error instanceof PublishRefusal)) {
        throw error;
      }
      console.error(error.message);
      process.exitCode = 1;
    }
  });

await program.parseAsync();

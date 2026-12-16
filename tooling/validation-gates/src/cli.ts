import { Argument, Command } from "@commander-js/extra-typings";
import process from "node:process";

import { writeGateRunRecord } from "#src/gate-run-record.ts";
import { GATE_NAMES, GATES } from "#src/gates.ts";
import { runGate } from "#src/run-gate.ts";

const program = new Command()
  .name("validation-gates")
  .description("Run a validation gate and print a Markdown summary to post as evidence")
  .showHelpAfterError()
  .addArgument(new Argument("<gate>", "the gate to run").choices(GATE_NAMES))
  .action(async (gateName) => {
    const run = await runGate(GATES[gateName]);
    await writeGateRunRecord(gateName, run);
    console.log(`\n${run.summary}`);
    process.exitCode = run.isPassed ? 0 : 1;
  });

await program.parseAsync();

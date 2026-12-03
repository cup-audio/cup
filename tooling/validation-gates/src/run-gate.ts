import process from "node:process";

import { withRuntimeVerificationLock } from "@cup/runtime-verification-lock/runtime-verification-lock";

import type { Gate } from "#src/gates.ts";
import { findTrackedChanges, runGit } from "#src/git.ts";
import { runCommand } from "#src/run-command.ts";

type Step = Gate["steps"][number];

type StepOutcome =
  | { status: "passed"; durationMs: number; isReplayed: boolean }
  | { status: "failed"; durationMs: number }
  | { status: "skipped"; reason: string }
  | { status: "not run" };

type StepResult = { step: Step; outcome: StepOutcome };

export async function runGate(gate: Gate): Promise<{ isPassed: boolean; summary: string }> {
  const startedAt = performance.now();
  const results: StepResult[] = gate.steps.map((step) => ({
    step,
    outcome: { status: "not run" },
  }));

  let commit: string;
  try {
    commit = await describeCommit();
  } catch (error) {
    commit = "unknown";
    const failure = `Stopped before the prerequisites because the commit could not be determined:\n\n${formatError(error)}`;
    return finish({ gate, commit, results, startedAt, failure });
  }

  log("Checking prerequisites.");
  const problems = await Promise.all(
    gate.prerequisites.map((prerequisite) =>
      prerequisite
        .findProblem()
        .catch(
          (error: unknown) => `Checking "${prerequisite.name}" failed:\n\n${formatError(error)}`,
        ),
    ),
  );
  const problemList = problems
    .filter((problem) => problem !== undefined)
    .map((problem) => `- ${problem.replaceAll(/\n(?=.)/g, "\n  ")}`)
    .join("\n");
  if (problemList !== "") {
    log(`Prerequisites are not met; no step ran:\n${problemList}`);
    const failure = `Stopped before the first step because prerequisites are not met:\n\n${problemList}`;
    return finish({ gate, commit, results, startedAt, failure });
  }

  for (const result of results) {
    const failure = await runStep(result);
    if (failure !== undefined) {
      log(`${failure} Stopping the ${gate.name} gate.`);
      return finish({ gate, commit, results, startedAt, failure });
    }
  }
  return finish({ gate, commit, results, startedAt, failure: undefined });
}

async function runStep(result: StepResult): Promise<string | undefined> {
  const { step } = result;

  let skipReason: string | undefined;
  try {
    skipReason = await step.findSkipReason?.();
  } catch (error) {
    result.outcome = { status: "failed", durationMs: 0 };
    return `Stopped at step "${step.name}", whose check for skipping it failed:\n\n${formatError(error)}`;
  }
  if (skipReason !== undefined) {
    log(`Skipping ${step.name}: ${skipReason}.`);
    result.outcome = { status: "skipped", reason: skipReason };
    return undefined;
  }

  log(`${step.name}: ${step.command.join(" ")}`);
  const { exitCode, output, durationMs } = step.isHeavy
    ? await withRuntimeVerificationLock(
        { command: `pnpm gate (${step.name}): ${step.command.join(" ")}` },
        (env) => runTimedStep(step, env),
      )
    : await runTimedStep(step, process.env);

  if (exitCode !== 0) {
    result.outcome = { status: "failed", durationMs };
    return `Stopped at step "${step.name}", which failed with exit code ${exitCode}.`;
  }
  result.outcome = {
    status: "passed",
    durationMs,
    isReplayed: step.isReplayMarked === true && isEveryE2eTaskReplayed(output),
  };
  return undefined;
}

async function runTimedStep(
  step: Step,
  env: NodeJS.ProcessEnv,
): Promise<{ exitCode: number; output: string; durationMs: number }> {
  const startedAt = performance.now();
  const { exitCode, output } = step.isReplayMarked
    ? await runCommand(step.command, { output: "teed", env: { ...env, FORCE_COLOR: "1" } })
    : await runCommand(step.command, { output: "streamed", env });
  return { exitCode, output, durationMs: performance.now() - startedAt };
}

function isEveryE2eTaskReplayed(output: string): boolean {
  // oxlint-disable-next-line no-control-regex -- strips the ANSI color codes Turbo prints.
  const plain = output.replaceAll(/\u001B\[[0-9;]*m/g, "");
  const outcomes = [
    ...plain.matchAll(/^\S+:turbo:e2e(?::android|:ios)?: (cache hit|cache miss)/gm),
  ];
  return outcomes.length > 0 && outcomes.every(([, outcome]) => outcome === "cache hit");
}

function finish({
  gate,
  commit,
  results,
  startedAt,
  failure,
}: {
  gate: Gate;
  commit: string;
  results: StepResult[];
  startedAt: number;
  failure: string | undefined;
}): { isPassed: boolean; summary: string } {
  const rows = results.map(({ step, outcome }) => {
    if (outcome.status === "passed") {
      const result = outcome.isReplayed ? "passed (replayed)" : "passed";
      return `| ${step.name} | ${result} | ${formatDuration(outcome.durationMs)} |`;
    }
    if (outcome.status === "failed") {
      return `| ${step.name} | failed | ${formatDuration(outcome.durationMs)} |`;
    }
    if (outcome.status === "skipped") {
      return `| ${step.name} | skipped: ${outcome.reason} | - |`;
    }
    return `| ${step.name} | not run | - |`;
  });

  const summary = [
    `## ${capitalize(gate.name)} gate: ${failure === undefined ? "passed" : "failed"}`,
    "",
    `Commit ${commit}, ${formatDuration(performance.now() - startedAt)} in total.`,
    "",
    ...(failure === undefined ? [] : [failure, ""]),
    "| Step | Result | Duration |",
    "| --- | --- | --- |",
    ...rows,
  ].join("\n");
  return { isPassed: failure === undefined, summary };
}

async function describeCommit(): Promise<string> {
  const sha = `\`${(await runGit(["rev-parse", "--short", "HEAD"])).trim()}\``;
  return (await findTrackedChanges()) === "" ? sha : `${sha} with uncommitted changes`;
}

function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `\`\`\`\n${message.trim()}\n\`\`\``;
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) {
    return `${(durationMs / 1000).toFixed(1)} s`;
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} min ${seconds} s`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function log(message: string): void {
  console.error(`\n[gate] ${message}`);
}

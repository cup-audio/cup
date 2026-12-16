import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

import { readGateRunRecord } from "#src/gate-run-record.ts";
import { runCommand, runCommandOrThrow } from "#src/run-command.ts";

export const PUBLISHABLE_GATE_NAMES = ["review", "merge"] as const;

const ARTIFACTS_API_VERSION = "2026-03-10";

const PULL_REQUEST = z.object({
  number: z.number(),
  url: z.string(),
  state: z.string(),
  headRefOid: z.string(),
});

const ARTIFACT = z.object({ number: z.number() });

export class PublishRefusal extends Error {}

export async function publishGateRun(
  gate: (typeof PUBLISHABLE_GATE_NAMES)[number],
): Promise<{ url: string; isPassed: boolean }> {
  const record = await readGateRunRecord(gate);
  if (record === undefined) {
    throw new PublishRefusal(
      `No ${gate} gate run is recorded in this checkout; run \`pnpm gate:${gate}\` first.`,
    );
  }
  if (record.commit === undefined) {
    throw new PublishRefusal(
      `The last ${gate} gate run could not determine its commit, so it is not evidence for any pull request; rerun \`pnpm gate:${gate}\`.`,
    );
  }
  if (record.commit.hasUncommittedChanges) {
    throw new PublishRefusal(
      `The last ${gate} gate run had uncommitted changes, so it tested code that is on no commit; commit them and rerun \`pnpm gate:${gate}\`.`,
    );
  }

  const pullRequestView = await runCommand([
    "gh",
    "pr",
    "view",
    "--json",
    "number,url,state,headRefOid",
  ]);
  if (pullRequestView.exitCode !== 0) {
    throw new PublishRefusal(
      `Found no pull request for this branch to publish to: ${pullRequestView.output.trim()}`,
    );
  }
  const pullRequest = PULL_REQUEST.parse(JSON.parse(pullRequestView.stdout));
  if (pullRequest.state !== "OPEN") {
    throw new PublishRefusal(
      `Pull request ${pullRequest.url} is ${pullRequest.state.toLowerCase()}, not open.`,
    );
  }
  if (pullRequest.headRefOid !== record.commit.sha) {
    throw new PublishRefusal(
      `The last ${gate} gate run tested ${record.commit.shortSha}, but the head of ${pullRequest.url} is ${pullRequest.headRefOid.slice(0, record.commit.shortSha.length)}; push the commit the gate ran on, or rerun \`pnpm gate:${gate}\` on the pull request's head.`,
    );
  }

  const requestDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "cup-gate-artifact-"));
  try {
    const requestFile = path.join(requestDirectory, "request.json");
    await fs.writeFile(
      requestFile,
      JSON.stringify({ body: record.summary, commit_oid: record.commit.sha }),
    );
    const artifact = ARTIFACT.parse(
      JSON.parse(
        await runCommandOrThrow([
          "gh",
          "api",
          "--method",
          "PUT",
          "--header",
          `X-GitHub-Api-Version: ${ARTIFACTS_API_VERSION}`,
          `repos/{owner}/{repo}/pulls/${String(pullRequest.number)}/artifacts/${gate}-gate`,
          "--input",
          requestFile,
        ]),
      ),
    );
    return {
      url: `${pullRequest.url}/artifacts/${String(artifact.number)}`,
      isPassed: record.isPassed,
    };
  } finally {
    await fs.rm(requestDirectory, { recursive: true, force: true });
  }
}

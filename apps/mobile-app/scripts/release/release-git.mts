import type { ReleaseGit } from "#scripts/release/release-preconditions.mts";
import { runCaptured } from "#scripts/script-process.mts";

export const GIT_COMMAND_LINE_ADAPTER: ReleaseGit = {
  hasTrackedChanges: () =>
    runCaptured("git", ["status", "--porcelain", "--untracked-files=no"]).trim() !== "",
  remoteBranchesContainingHead: () =>
    runCaptured("git", ["branch", "--remotes", "--contains", "HEAD", "--format=%(refname:short)"])
      .split("\n")
      .filter((branch) => branch !== ""),
};

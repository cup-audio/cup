import fs from "node:fs";
import path from "node:path";
import util from "node:util";
import { Temporal } from "temporal-polyfill";

import { GIT_COMMAND_LINE_ADAPTER } from "#scripts/release/release-git.mts";
import { findFailedGitPreconditions } from "#scripts/release/release-preconditions.mts";
import { deriveReleaseVersion, formatReleaseName } from "#scripts/release/release-version.mts";
import { fail, MOBILE_APP_ROOT, runCaptured, runVisible } from "#scripts/script-process.mts";
import { emptyWebBuildOutput } from "#scripts/web-build-output.mts";

const REPOSITORY_ROOT = path.resolve(MOBILE_APP_ROOT, "..", "..");
const IOS_PROJECT = path.join(MOBILE_APP_ROOT, "ios");
const RELEASE_OUTPUT = path.join(IOS_PROJECT, "App", "build", "release");
const ARCHIVE = path.join(RELEASE_OUTPUT, "Cup.xcarchive");
const EXPORT_OPTIONS = path.join(IOS_PROJECT, "ExportOptions.plist");
const SETUP_DOCS = `${path.join(MOBILE_APP_ROOT, "docs", "release.md")}, section "Build an iOS release"`;

const { values: options } = util.parseArgs({
  options: { "skip-upload": { type: "boolean", default: false } },
});

if (process.platform !== "darwin") {
  fail("Archiving the iOS app needs Xcode, so release from a Mac.");
}

console.log("Checking the environment.");
runVisible("pnpm", ["env:check"], { cwd: REPOSITORY_ROOT, env: process.env });

const failures = findFailedGitPreconditions(GIT_COMMAND_LINE_ADAPTER);
if (failures.length > 0) {
  fail(
    `Refusing to release:\n${failures.map((failure) => `  - ${failure}`).join("\n")}\nThe preconditions are documented in ${SETUP_DOCS}.`,
  );
}

runCaptured("xcodebuild", ["-version"], {
  failureHint: `Install Xcode and select it with \`sudo xcode-select --switch /Applications/Xcode.app\`. Setup is documented in ${SETUP_DOCS}.`,
});
if (!options["skip-upload"]) {
  runCaptured("pnpm", ["--filter", "@cup/source-maps", "exec", "sentry-cli", "info"], {
    failureHint: `Sentry CLI has no working upload token; set it up as for the deploy (docs/production-configuration.md#deploy). Setup is documented in ${SETUP_DOCS}.`,
  });
}

const version = deriveReleaseVersion(Temporal.Now.instant());
const releaseName = formatReleaseName(
  version.versionName,
  runCaptured("git", ["rev-parse", "HEAD"]).trim(),
);
console.log(`Building ${releaseName}, build number ${String(version.versionCode)}.`);

emptyWebBuildOutput();
runVisible("pnpm", ["exec", "turbo", "run", "turbo:build"], {
  cwd: MOBILE_APP_ROOT,
  env: process.env,
});
runVisible("pnpm", ["exec", "cap", "sync", "ios"], { cwd: MOBILE_APP_ROOT, env: process.env });

fs.rmSync(RELEASE_OUTPUT, { recursive: true, force: true });
runVisible(
  "xcodebuild",
  [
    "-project",
    path.join("App", "App.xcodeproj"),
    "-scheme",
    "App",
    "-configuration",
    "Release",
    "-destination",
    "generic/platform=iOS",
    "-archivePath",
    ARCHIVE,
    "-allowProvisioningUpdates",
    "archive",
    `MARKETING_VERSION=${version.versionName}`,
    `CURRENT_PROJECT_VERSION=${String(version.versionCode)}`,
  ],
  { cwd: IOS_PROJECT, env: process.env },
);

if (!fs.existsSync(ARCHIVE)) {
  fail(`Xcode succeeded but wrote no archive at ${ARCHIVE}.`);
}

const symbolsUploadArgs = ["run", "symbols:upload", "ios", ARCHIVE];

if (options["skip-upload"]) {
  console.log(`Archived the release and skipped the uploads. Before uploading it to App Store Connect by hand, upload its symbols to Sentry:
  pnpm --filter @cup/mobile-app ${symbolsUploadArgs.join(" ")}`);
} else {
  console.log("Uploading the release's dSYMs and web source maps to Sentry.");
  runVisible("pnpm", symbolsUploadArgs, { cwd: MOBILE_APP_ROOT, env: process.env });

  console.log(`Uploading ${releaseName} to App Store Connect.`);
  runVisible(
    "xcodebuild",
    [
      "-exportArchive",
      "-archivePath",
      ARCHIVE,
      "-exportOptionsPlist",
      EXPORT_OPTIONS,
      "-exportPath",
      path.join(RELEASE_OUTPUT, "export"),
      "-allowProvisioningUpdates",
    ],
    { cwd: IOS_PROJECT, env: process.env },
  );

  console.log("App Store Connect is processing the build; it shows up in TestFlight once done.");
}

console.log(`
Archive:      ${ARCHIVE}
Release name: ${releaseName}`);

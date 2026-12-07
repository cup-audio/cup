import path from "node:path";

import { run } from "#src/host.ts";

const MOBILE_APP_ROOT = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "..",
  "apps",
  "mobile-app",
);
const XCODE_PROJECT_ROOT = path.join(MOBILE_APP_ROOT, "ios", "App");
const DERIVED_DATA = path.join(XCODE_PROJECT_ROOT, "build", "mobile-e2e");

export async function buildIosDebugApp(): Promise<string> {
  await run("pnpm", ["exec", "cap", "sync", "ios"], { cwd: MOBILE_APP_ROOT });
  await run(
    "xcodebuild",
    [
      "-project",
      "App.xcodeproj",
      "-scheme",
      "App",
      "-configuration",
      "Debug",
      "-sdk",
      "iphonesimulator",
      "-destination",
      "generic/platform=iOS Simulator",
      "-derivedDataPath",
      DERIVED_DATA,
      "-packageAuthorizationProvider",
      "netrc",
      "-quiet",
      "build",
    ],
    { cwd: XCODE_PROJECT_ROOT },
  );
  return path.join(DERIVED_DATA, "Build", "Products", "Debug-iphonesimulator", "App.app");
}

/* oxlint-disable node/no-process-env -- The script passes the environment on to Gradle and reads the adb device selection. */
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import timers from "node:timers/promises";

import { DEFAULT_SDK_ROOT, resolveAndroidSdkRoot } from "#scripts/android-sdk.mts";
import { fail, MOBILE_APP_ROOT, runCaptured, runVisible } from "#scripts/script-process.mts";

const APP_ID = "audio.cup.app";
const MAIN_ACTIVITY = `${APP_ID}/.MainActivity`;
const ANDROID_PROJECT = path.join(MOBILE_APP_ROOT, "android");
const SECONDS_TO_SURVIVE_LAUNCH = 5;
const DEBUG_KEYSTORE = path.join(os.homedir(), ".android", "debug.keystore");
const DEBUG_KEYSTORE_SHA1_WITH_OAUTH_CLIENT =
  "A3:38:65:6D:37:74:87:30:B2:1F:17:29:F5:F4:27:08:91:BE:4B:90";

const sdkRoot = resolveAndroidSdkRoot();
const adb = path.join(sdkRoot, "platform-tools", "adb");
if (!fs.existsSync(adb)) {
  fail(
    `adb is missing at ${adb}. Install Android Studio with "Android SDK Platform-Tools", or set ANDROID_HOME to an existing SDK (Android Studio's default is ${DEFAULT_SDK_ROOT}).`,
  );
}

const serial = selectDevice();
console.log(`Deploying to ${serial}.`);

const environment: NodeJS.ProcessEnv = {
  ...process.env,
  ANDROID_HOME: sdkRoot,
  ANDROID_SERIAL: serial,
};

runVisible("pnpm", ["exec", "turbo", "run", "turbo:build"], {
  cwd: MOBILE_APP_ROOT,
  env: environment,
});
runVisible("pnpm", ["exec", "cap", "sync", "android"], { cwd: MOBILE_APP_ROOT, env: environment });
runVisible("./gradlew", ["installDebug", "--console=plain"], {
  cwd: ANDROID_PROJECT,
  env: environment,
});

warnWhenGoogleSignInCannotWork();

const launchOutput = runCaptured(adb, [
  "-s",
  serial,
  "shell",
  "am",
  "start",
  "-W",
  "-n",
  MAIN_ACTIVITY,
]);
if (!launchOutput.includes("Status: ok")) {
  fail(`Launching ${MAIN_ACTIVITY} failed:\n${launchOutput}`);
}

await timers.setTimeout(SECONDS_TO_SURVIVE_LAUNCH * 1000);
const pid = childProcess.spawnSync(adb, ["-s", serial, "shell", "pidof", APP_ID], {
  encoding: "utf8",
});
if (pid.status !== 0) {
  fail(
    `${APP_ID} stopped within ${SECONDS_TO_SURVIVE_LAUNCH} seconds of launching. Read the crash with \`adb -s ${serial} logcat -b crash -d\`.`,
  );
}
console.log(
  `${APP_ID} is running on ${serial}. Check that its UI renders, for example with \`adb -s ${serial} exec-out screencap -p > screen.png\`.`,
);

function selectDevice(): string {
  const connected = runCaptured(adb, ["devices"])
    .split("\n")
    .slice(1)
    .flatMap((line) => {
      const [serialOfLine, state] = line.trim().split(/\s+/);
      return serialOfLine !== undefined && state === "device" ? [serialOfLine] : [];
    });

  const requested = process.env["ANDROID_SERIAL"];
  if (requested !== undefined) {
    if (!connected.includes(requested)) {
      fail(
        `ANDROID_SERIAL is ${requested}, which is not a connected device. Connected: ${connected.join(", ") || "none"}.`,
      );
    }
    return requested;
  }

  const [only, ...others] = connected;
  if (only === undefined) {
    fail(
      "No Android device is connected. Connect a device with USB debugging enabled or start an emulator, and confirm it is listed by `adb devices`.",
    );
  }
  if (others.length > 0) {
    fail(
      `Several Android devices are connected: ${connected.join(", ")}. Set ANDROID_SERIAL to the one to deploy to.`,
    );
  }
  return only;
}

function warnWhenGoogleSignInCannotWork(): void {
  const javaHome = process.env["JAVA_HOME"];
  const keytool = javaHome === undefined ? "keytool" : path.join(javaHome, "bin", "keytool");
  const listing = childProcess.spawnSync(
    keytool,
    [
      "-list",
      "-v",
      "-keystore",
      DEBUG_KEYSTORE,
      "-alias",
      "androiddebugkey",
      "-storepass",
      "android",
    ],
    { encoding: "utf8" },
  );
  const sha1 = /SHA1:\s*([0-9A-F:]+)/.exec(listing.stdout)?.[1];
  if (sha1 === DEBUG_KEYSTORE_SHA1_WITH_OAUTH_CLIENT) {
    return;
  }
  console.warn(
    `Google sign-in will fail in this build: ${DEBUG_KEYSTORE} ${sha1 === undefined ? "could not be read with keytool" : `has the SHA-1 ${sha1}, which has no Android OAuth client`}. Copy the operator's debug keystore to this Mac (docs/mac-setup.md), or add an OAuth client for this certificate (docs/production-configuration.md#android-oauth-clients).`,
  );
}

# Running the suite

What the first run on a Mac sets up, how a run replays a cached pass, and how to pass Vitest arguments; the [package README](../README.md#run-the-tests) holds the run commands.

## One-time setup

There is none to do by hand. The first run on a Mac takes several minutes longer and says so in its output:

- It installs the pinned Appium drivers into the git-ignored `qa/mobile-e2e/.appium`. Later runs find it there; an interrupted installation is redone. Appium installs a driver by calling `npm` from `PATH`, so the suite pins npm as a dependency: `pnpm run` puts the package's `node_modules/.bin`, and with it that npm, first on the `PATH` that Appium inherits, which a [unit test](../test-unit/appium-npm.test.ts) checks. A Mac needs no npm of its own: [pnpm's Node runtime](https://pnpm.io/cli/runtime) ships without one, and before the pin the first run failed on a Mac with only that Node (2026-12-06). A [directory lock](isolation.md#separate-platforms), the folder `.appium/.driver-installation.lock` holding its owner's process ID and start time, lets one process at a time check and install drivers, so the Android and iOS processes of a parallel run never write `.appium` at once; a lock whose owner has exited is taken over.
- It creates the suite's own emulator, `cup-mobile-e2e-api37-ram4g` with 4 GB of RAM, in `~/Library/Caches/cup-mobile-e2e/avd`, boots it once and saves its Quick Boot snapshot. The Pixel 8 profile's default 2 GB made the guest swap constantly during the full suite until adbd stopped answering. The RAM is set as the plain number `4096`, because the emulator ignores a unit suffix and falls back to the profile's 2 GB, and it is part of the AVD's name, because the Quick Boot snapshot fixes it. Only the writable emulator that prepares the snapshot saves it, when it quits, under a lock; a marker file written once the snapshot is saved makes an interrupted preparation start over. Every later run, in any checkout, boots a read-only instance from that snapshot in a few seconds, so killing it leaves the snapshot unchanged.
- After booting, every run hides Android's error dialogs (`settings put global hide_error_dialogs 1`): the telemetry tests crash Cup twice within a minute, and the second crash's "Cup keeps stopping" dialog would keep the crashed process alive until answered, so the test's wait for the process to exit passed only when Android killed the cached process for an unrelated reason within 30 seconds.
- The AVD's name carries the system image's API level and the RAM, and pinning a new image renames it in [`emulator.ts`](../src/android/emulator.ts) too, so the next run builds a new emulator and leaves the previous one, such as `cup-mobile-e2e-api36-ram4g`, in the folder unused. `avdmanager` writes `target=android-0` into the AVD's `.ini` for an image whose API level has a dot, such as `37.0`, and the emulator then runs without Hypervisor.framework and crashes while booting, so the setup sets `target` to the image's platform, `android-37.0`. Delete the folder to rebuild the emulator, for example after a system image update.
- It builds the XCUITest driver's WebDriverAgent for the simulator into `~/Library/Caches/cup-mobile-e2e/wda`, in a folder named after the WebDriverAgent version and Xcode's build version. Every later run, in any checkout, starts that build with `xcodebuild test-without-building` and never rebuilds it; a new driver or Xcode version builds a new folder.

## Cached passes

Each platform's task is cached ([ADR 0117](../../../docs/adr/0117-replay-mobile-e2e-passes-per-platform-and-run-the-platforms-one-after-the-other.md)): a run whose inputs are unchanged replays the platform's last pass, from any checkout or worktree on the Mac, with `cache hit` in its output. Its hash covers this package's files (without the other platform's `test/<platform>/` folder), the mobile app's tracked native projects, Capacitor configuration and plugin versions, the web app, the test Worker, the Git-ignored `apps/mobile-app/android/local.properties` (Android only) and `qa/test-worker/.env.local`, and the platform's toolchain key. A failed run is not cached. Add `--force` to run fresh anyway, for example with `E2E_RETAIN_STATE`.

The toolchain key holds the host versions the platform runs on, which no file in the repository records. Before the platform tasks, the uncached task `turbo:e2e:toolchain` runs [`src/toolchain-key.ts`](../src/toolchain-key.ts), which writes them to the Git-ignored `.toolchain/android.json` and `.toolchain/ios.json` in about 0.2 seconds, and each platform task hashes its own file just before it runs:

- iOS: the Xcode version and build, the simulator runtime the preflight check picks (identifier, version and build), and the macOS version and build
- Android: the revisions of Platform-Tools, the SDK platform that the mobile app's `compileSdkVersion` in `variables.gradle` names (36), the emulator (with its build ID) and the system image, the runtime version and vendor of the JDK Gradle uses, and the macOS version and build

The key finds the toolchain as the preflight check does, through `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `JAVA_HOME` and `DEVELOPER_DIR`. A version it cannot read is written as its reason. Each platform task first checks its own key file and, when a version in it is unreadable, fails in about a second, before any device or Appium starts, listing every reason, such as `xcode: xcodebuild -version: …` ([toolchain key check](../../../tooling/toolchain-key/README.md#checking-a-key-file)). The other platform's key is written all the same, so it still runs. The preflight check then reports anything else that is missing once the key is readable. The key's unit test points `DEVELOPER_DIR` at a missing folder to keep its iOS probes off the host's Xcode: `xcrun simctl` starts CoreSimulatorService when it is not running, which took the test past its timeout on a loaded Mac.

## Vitest arguments

To pass Vitest arguments, such as a spec file filter, run the package's runner [`src/run-e2e.ts`](../src/run-e2e.ts). It starts the Android and iOS projects as two Vitest processes, every line prefixed with `[android]` or `[ios]`, or one process for a named `--project`, and passes other arguments to each unchanged. It neither builds nor uses the cache, so build first:

```sh
pnpm run build && pnpm --filter @cup/mobile-e2e test:e2e --project ios test/sign-in.test.ts
```

The two platforms run in separate processes, in Turbo as in the runner, because one Vitest process cannot run them at the same time, as the runner still does: it awaits each project's global setup in turn, and `fileParallelism: false` puts the specs of both projects into one sequential group. [Isolation](isolation.md) lists what the two processes keep apart.

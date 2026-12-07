# Mobile E2E tests

This package drives the debug build of the Android shell on an emulator and of the iOS shell on a simulator with Appium through WebdriverIO, run by Vitest ([ADR 0018](../../docs/adr/0018-test-the-mobile-apps-with-appium-through-webdriverio-on-host-owned-emulators-and-simulators.md)). Each test launches the installed app against its own [test Worker](../test-worker/README.md) and checks what the listener sees in the WebView's DOM and which requests the Worker received.

## Guides

- [Running the suite](docs/running.md): what the first run sets up, cached passes and Vitest arguments
- [Runtime and debugging](docs/debugging.md): the suite's time budget, resetting Cup on iOS and what a failed test leaves behind
- [Isolation](docs/isolation.md): runs in several checkouts, the two platforms' processes, and leftover devices
- [Platform behaviour the suite relies on](docs/platform-behaviour.md): how Appium, Android and WebKit behave and how the device classes work around them
- [Sign-in and shell tests](docs/sign-in-and-shell.md): sign-in, the iOS safe area, external links and native networking
- [Share tests](docs/sharing.md): share intake on both platforms, sharing from Safari and the Android back button
- [Playback (Android)](docs/playback.md): the native player's tests and the seams that keep them short
- [Telemetry](docs/telemetry.md): the Sentry stub tests on both platforms

## Prerequisites

- macOS on Apple Silicon
- Android Studio with these SDK packages, installed through its SDK Manager or `sdkmanager`:
  - Android SDK Platform-Tools, Android Emulator, and Android SDK Command-line Tools (latest)
  - SDK platform 36 and the system image `system-images;android-37.0;google_apis;arm64-v8a`
- Java 21, with `JAVA_HOME` pointing to it. Android Studio includes one at `/Applications/Android Studio.app/Contents/jbr/Contents/Home`.
- Xcode that supports the host macOS, with the iOS simulator runtime of the same version as Xcode's simulator SDK, such as iOS 27.2 for Xcode 27.2: install it with `xcodebuild -downloadPlatform iOS` or in Xcode under Settings > Components. The suite uses that runtime even when newer ones are installed. With the older iOS 26.3.1 runtime on macOS 27.2, WebKit's content process crashed in about one launch in seven and left Cup's WebView blank (2026-11-09); 15 consecutive runs on iOS 27.2 passed. Since version 26, Xcode's major version must be at least macOS's: an older Xcode hangs every XCTest runner, WebDriverAgent included. After an Xcode update, restart CoreSimulatorService with `killall -9 com.apple.CoreSimulator.CoreSimulatorService`.
- Internet access on the first run, for the Appium driver and Chromedriver downloads, and on every run for the Android add-account test, which opens Google's real sign-in screen through Google Play services

The Android system image is Android 17 (revision 8 in `sdkmanager`, though its `source.properties`, which the toolchain key reads, says 7; build `CE2A.260420.051.A3`) because it ships WebView 145.0.7632.218 preinstalled. Capacitor draws the app edge to edge, under the status bar and the gesture bar, only on a WebView of version 140 or later, as on a current phone; on an older WebView it places the WebView between the bars and reports every safe-area inset as 0 ([Capacitor `SystemBars`](https://capacitorjs.com/docs/apis/system-bars)), so an emulator with one cannot reproduce a layout bug in the bars. The Android 16 images ship older ones (`android-36` revision 7 has WebView 133, `android-36.1` revision 4 has 134). The image has Google Play services, which the add-account test needs, but no Play Store, so its WebView never updates and every run sees the same version. The suite's SDK platform stays at 36, the mobile app's `compileSdkVersion`. Verified 2026-12-01: the WebView versions with `adb shell dumpsys webviewupdate` on booted emulators, and the threshold of 140 in Capacitor's documentation.

The suite finds the SDK at `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then Android Studio's default `~/Library/Android/sdk`. A preflight check per platform fails the run before any device starts, naming each missing tool and how to install it, and the Xcode update or CoreSimulatorService restart the iOS run needs; a Mac without one platform's toolchain fails that platform rather than skipping it. `pnpm --filter @cup/mobile-e2e preflight` runs both checks without a run. After an Xcode update, the running CoreSimulatorService is older than `simctl`, which then warns about the mismatch and lists no runtimes; the preflight recognizes the warning and names the restart.

## Run the tests

From the repository root:

```sh
pnpm run test:e2e:mobile:android
pnpm run test:e2e:mobile:ios
```

Each runs one of this package's Turbo tasks, `turbo:e2e:android` or `turbo:e2e:ios`, each one Vitest project, after Turbo has built what they need: the mobile app, the web app it ships and the test Worker. Each platform syncs the production web bundle into its native project, builds the debug app (the APK with Gradle, the simulator app with `xcodebuild`), starts its device and Appium, installs the app and runs its specs one after another. Turbo prefixes every line of output with the task name. The iOS build fetches the app's Swift packages, all public, with `-packageAuthorizationProvider netrc`, so it looks for credentials only in `~/.netrc` and never in the login Keychain: with Xcode's default, `keychain`, a saved github.com password, such as the one git's osxkeychain helper stores, made macOS ask whether `xcodebuild` may read it, and the unattended run waited on that dialog for more than 9 hours on 2026-12-06. Without a `~/.netrc`, the packages download without credentials. The suite runs in the [deploy gate](../../AGENTS.md#validation-gates) as two steps, Android, then iOS. There is no script for both platforms: run the one a change affects, and never both at once, because the emulator (12 GB) and the simulator (about 10 GB) together do not fit a 16 GB Mac ([ADR 0116](../../docs/adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)). Each run command holds the [runtime verification lock](../../tooling/runtime-verification-lock/README.md) for its whole run and waits while another heavy suite on the Mac holds it.

## How the app reaches the test Worker

The suite launches the installed debug build with the test Worker's origin, always `http://localhost:<port>`, as the intent extra `cupTestApiOrigin` on Android and the process arguments `-cupTestApiOrigin <origin>` on iOS; nothing is rebuilt per test. On iOS, a URL that starts Cup passes no launch arguments, so before such a launch `IosAppDevice.storeApiOrigin()` writes the origin into Cup's defaults with `xcrun simctl spawn <udid> defaults write audio.cup.app cupTestApiOrigin <origin>`; the reinstall before each test erases it. The mobile app guide describes what the [Android](../../apps/mobile-app/docs/debug-hooks.md#debug-launch-arguments) and [iOS](../../apps/mobile-app/docs/debug-hooks.md#ios-debug-launch-arguments) debug builds do with it.

## Cost and network boundary

The [test Worker's cost and network boundary](../test-worker/README.md#cost-and-network-boundary) applies to this suite. The fake auth provider stands in for Google and Supabase sign-in, and a [Sentry stub](docs/telemetry.md) for Sentry; a debug build launched without a stub's DSN sends nothing to Sentry.

## Layout

- [`src/run-e2e.ts`](src/run-e2e.ts): the runner behind the package's `test:e2e`, which starts one Vitest process per platform, or one for a named project.
- [`src/toolchain-key.ts`](src/toolchain-key.ts): writes each platform's [toolchain key](docs/running.md#cached-passes) with the readers in `src/<platform>/toolchain-key.ts`.
- [`src/app-device.ts`](src/app-device.ts): the device-control interface every spec uses. Platform-only steps live on the platform's class, such as [`AndroidAppDevice`](src/android/android-app-device.ts).
- [`src/fixtures.ts`](src/fixtures.ts): `useMobileApp()` opens the spec file's session, gives each test its own Worker, and with `sentryStub: true` its own Sentry stub, and keeps a failed test's artifacts.
- [`src/failure-artifacts.ts`](src/failure-artifacts.ts): the output folder and the artifacts captured through the Appium session.
- [`src/journeys.ts`](src/journeys.ts) and [`src/share-assertions.ts`](src/share-assertions.ts): WebView journeys and share assertions that specs of several platforms share.
- [`src/run-owner.ts`](src/run-owner.ts) and [`src/clean-devices.ts`](src/clean-devices.ts): which run a device belongs to, read with the [lock package's](../../tooling/runtime-verification-lock/README.md) `ps` start times, and the sweep of [leftover devices](docs/isolation.md#leftover-devices).
- [`src/android/`](src/android/): the Android preflight check, build, emulator and global setup.
- [`src/ios/`](src/ios/): the iOS preflight check, build, simulator, WebDriverAgent build, `::1` relay, the page Safari shares and global setup.
- [`test/`](test/): specs every platform runs; platform-only specs go in `test/<platform>/`.
- [`test-unit/`](test-unit/): unit tests of the suite's own helpers, which need no device: `pnpm --filter @cup/mobile-e2e test`.

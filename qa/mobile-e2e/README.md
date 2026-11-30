# Mobile E2E tests

This package drives the debug build of the Android shell on an emulator and of the iOS shell on a simulator with Appium through WebdriverIO, run by Vitest ([ADR 0018](../../docs/adr/0018-test-the-mobile-apps-with-appium-through-webdriverio-on-host-owned-emulators-and-simulators.md)). Each test launches the installed app against its own [test Worker](../test-worker/README.md) and checks what the listener sees in the WebView's DOM and which requests the Worker received.

## Prerequisites

- macOS on Apple Silicon
- Android Studio with these SDK packages, installed through its SDK Manager or `sdkmanager`:
  - Android SDK Platform-Tools, Android Emulator, and Android SDK Command-line Tools (latest)
  - SDK platform 36 and the system image `system-images;android-36;google_apis;arm64-v8a`
- Java 21, with `JAVA_HOME` pointing to it. Android Studio includes one at `/Applications/Android Studio.app/Contents/jbr/Contents/Home`.
- Xcode that supports the host macOS, with the iOS simulator runtime of the same version as Xcode's simulator SDK, such as iOS 27.2 for Xcode 27.2: install it with `xcodebuild -downloadPlatform iOS` or in Xcode under Settings > Components. The suite uses that runtime even when newer ones are installed. With the older iOS 26.3.1 runtime on macOS 27.2, WebKit's content process crashed in about one launch in seven and left Cup's WebView blank (2026-11-09); 15 consecutive runs on iOS 27.2 passed. Since version 26, Xcode's major version must be at least macOS's: an older Xcode hangs every XCTest runner, WebDriverAgent included. After an Xcode update, restart CoreSimulatorService with `killall -9 com.apple.CoreSimulator.CoreSimulatorService`.
- Internet access on the first run, for the Appium driver and Chromedriver downloads, and on every run for the Android add-account test, which opens Google's real sign-in screen through Google Play services

The suite finds the SDK at `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then Android Studio's default `~/Library/Android/sdk`. A preflight check per platform fails the run before any device starts, naming each missing tool and how to install it, and the Xcode update or CoreSimulatorService restart the iOS run needs; a Mac without one platform's toolchain fails that platform rather than skipping it. `pnpm --filter @cup/mobile-e2e preflight` runs both checks without a run. After an Xcode update, the running CoreSimulatorService is older than `simctl`, which then warns about the mismatch and lists no runtimes; the preflight recognizes the warning and names the restart.

## One-time setup

There is none to do by hand. The first run on a Mac takes several minutes longer and says so in its output:

- It installs the pinned Appium drivers into the git-ignored `qa/mobile-e2e/.appium`. Later runs find it there; an interrupted installation is redone. A lock, the folder `.appium/.driver-installation.lock` holding its owner's process ID, lets one process at a time check and install drivers, so the Android and iOS processes of a parallel run never write `.appium` at once; a lock whose owner has exited is taken over.
- It creates the suite's own emulator, `cup-mobile-e2e-api36-ram4g` with 4 GB of RAM, in `~/Library/Caches/cup-mobile-e2e/avd`, boots it once and saves its Quick Boot snapshot. The Pixel 8 profile's default 2 GB made the guest swap constantly during the full suite until adbd stopped answering. A Mac that still has the earlier 2 GB `cup-mobile-e2e-api36` creates the new emulator and its snapshot on its next run; the old folder is no longer used and can be deleted. The RAM is set as the plain number `4096`, because the emulator ignores a unit suffix and falls back to the profile's 2 GB, and it is part of the AVD's name, because the Quick Boot snapshot fixes it. Only the writable emulator that prepares the snapshot saves it, when it quits, under a lock; a marker file written once the snapshot is saved makes an interrupted preparation start over. Every later run, in any checkout, boots a read-only instance from that snapshot in a few seconds, so killing it leaves the snapshot unchanged. After booting, the run hides Android's error dialogs (`settings put global hide_error_dialogs 1`): the telemetry tests crash Cup twice within a minute, and the second crash's "Cup keeps stopping" dialog would keep the crashed process alive until answered, so the test's wait for the process to exit passed only when Android killed the cached process for an unrelated reason within 30 seconds. Delete the folder to rebuild the emulator, for example after a system image update.
- It builds the XCUITest driver's WebDriverAgent for the simulator into `~/Library/Caches/cup-mobile-e2e/wda`, in a folder named after the WebDriverAgent version and Xcode's build version. Every later run, in any checkout, starts that build with `xcodebuild test-without-building` and never rebuilds it; a new driver or Xcode version builds a new folder.

## Run the tests

From the repository root:

```sh
pnpm run test:e2e:mobile
```

This runs this package's Turbo tasks `turbo:e2e:android` and `turbo:e2e:ios` at the same time, each one Vitest project, after Turbo has built what they need: the mobile app, the web app it ships and the test Worker. Each platform syncs the production web bundle into its native project, builds the debug app (the APK with Gradle, the simulator app with `xcodebuild`), starts its device and Appium, installs the app and runs its specs one after another. Turbo prefixes every line of output with the task name, so the interleaved logs stay readable, lets one platform finish when the other fails, and exits non-zero unless both passed. The suite runs in the [deploy gate](../../AGENTS.md#validation-gates) as one step, both platforms in parallel, as five consecutive warm parallel runs allowed ([#301](https://github.com/cup-audio/cup/issues/301)).

To run one platform:

```sh
pnpm run test:e2e:mobile:android
pnpm run test:e2e:mobile:ios
```

### Cached passes

Each platform's task is cached ([ADR 0026](../../docs/adr/0026-replay-mobile-e2e-passes-per-platform-and-run-both-platforms-in-parallel.md)): a run whose inputs are unchanged replays the platform's last pass, from any checkout or worktree on the Mac, with `cache hit` in its output. Its hash covers this package's files (without the other platform's `test/<platform>/` folder), the mobile app's tracked native projects, Capacitor configuration and plugin versions, the web app, the test Worker, the Git-ignored `apps/mobile-app/android/local.properties` (Android only) and `qa/test-worker/.env.local`, and the platform's toolchain key. A failed run is not cached. Add `--force` to run fresh anyway, for example with `E2E_RETAIN_STATE`.

The toolchain key holds the host versions the platform runs on, which no file in the repository records. Before the platform tasks, the uncached task `turbo:e2e:toolchain` runs [`src/toolchain-key.ts`](src/toolchain-key.ts), which writes them to the Git-ignored `.toolchain/android.json` and `.toolchain/ios.json` in about 0.2 seconds, and each platform task hashes its own file just before it runs:

- iOS: the Xcode version and build, the simulator runtime the preflight check picks (identifier, version and build), and the macOS version and build
- Android: the revisions of Platform-Tools, the SDK platform that the mobile app's `compileSdkVersion` in `variables.gradle` names (36), the emulator (with its build ID) and the system image, the runtime version and vendor of the JDK Gradle uses, and the macOS version and build

The key finds the toolchain as the preflight check does, through `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `JAVA_HOME` and `DEVELOPER_DIR`. A version it cannot read is written as its reason. Each platform task first checks its own key file and, when a version in it is unreadable, fails in about a second, before any device or Appium starts, listing every reason, such as `xcode: xcodebuild -version: …` ([toolchain key check](../../tooling/toolchain-key/README.md#checking-a-key-file)). The other platform's key is written all the same, so it still runs. The preflight check then reports anything else that is missing once the key is readable. The key's unit test points `DEVELOPER_DIR` at a missing folder to keep its iOS probes off the host's Xcode: `xcrun simctl` starts CoreSimulatorService when it is not running, which took the test past its timeout on a loaded Mac.

### Vitest arguments

To pass Vitest arguments, such as a spec file filter, run the package's runner [`src/run-e2e.ts`](src/run-e2e.ts). It starts the Android and iOS projects as two Vitest processes, every line prefixed with `[android]` or `[ios]`, or one process for a named `--project`, and passes other arguments to each unchanged. It neither builds nor uses the cache, so build first:

```sh
pnpm run build && pnpm --filter @cup/mobile-e2e test:e2e --project ios test/sign-in.test.ts
```

The two platforms run in separate processes, in Turbo as in the runner, because one Vitest process cannot run them at the same time: it awaits each project's global setup in turn, and `fileParallelism: false` puts the specs of both projects into one sequential group. [Isolation](#isolation) lists what the two processes keep apart.

## Runtime

The suite's budget is about 5 minutes for both platforms in parallel on a warm Mac, one with the drivers installed, WebDriverAgent built and the emulator's snapshot saved. Every test pays a fixed cost before its first step, about 7 seconds on iOS and 3 on Android: resetting Cup, starting its own test Worker and fake auth provider, and a cold launch. So the suite keeps one test per native channel and app state, and leaves what the web app does with a share or a sign-in to the component tests, which drive the same code with a faked Capacitor bridge.

Measured on 2026-11-12 on an Apple M4 Max with Xcode 27.2 and the iOS 27.2 runtime, nothing else running, with the workspace build cached:

| Run                                         | Android         | iOS                   | Both, in parallel       |
| ------------------------------------------- | --------------- | --------------------- | ----------------------- |
| Before the cuts below, one platform at once | 18 tests, 133 s | 21 of 22 tests, 333 s | not run                 |
| After, iOS alone                            | 10 tests        | 11 tests, 217 s       | not run                 |
| After, three consecutive parallel runs      | 151 to 170 s    | 245 to 260 s          | 4 min 9 s to 4 min 24 s |

The durations are Vitest's; the parallel rows' last column is the whole `pnpm run test:e2e:mobile`. Vitest reported 191 s of test time for iOS alone after the cuts, down from 291 s before, when the launch test, about 7 s, did not run. Android's "before" is the [uncached deploy gate baseline](https://github.com/cup-audio/cup/issues/296) of the same day. The iOS share test through Safari's Share Sheet takes about 19 seconds. A Mac's first run, which also creates the emulator's snapshot and builds WebDriverAgent, takes several minutes longer.

[cup-audio/cup#310](https://github.com/cup-audio/cup/issues/310) cut 11 tests on iOS and 8 on Android and merged 2 pairs, each with a named test that keeps covering it ([redundant tests research](https://github.com/cup-audio/cup/issues/300), candidate 4): the launch test and the plain and stays-signed-in sign-in tests, which other tests run as their first steps; the share parsing and filtering cases, which the component tests of [`share-plugin.android.ts`](../../apps/web-app/src/platform/share-plugin.android.test.ts) and [`incoming-urls.ios.ts`](../../apps/web-app/src/platform/incoming-urls.ios.test.ts) cover; and the Share Sheet share into a running Cup. Android's `&`, `+` and fragment URL and its URL inside text moved into the stopped and the running share, and iOS's two safe-area tests into one.

### Resetting Cup on iOS

Before each test, `IosAppDevice.clearAppData()` removes Cup, resets the simulator's Keychain and installs Cup again. Emptying Cup's data container, deleting its defaults and resetting the Keychain instead was tried on 2026-11-12 and rejected:

- It saves nothing. The reinstall took 0.38 to 0.69 seconds per test across 21 tests, and 0.40 to 1.01 seconds across 11; emptying the container took 0.31 to 0.79 seconds across 11, since it still needs `simctl` for the defaults and the Keychain. The iOS fixed cost is elsewhere: the test Worker, the cold launch and attaching to the WebView.
- It is not a fresh install. A test that signed in, cleared Cup and compared the container with a fresh install's found the fresh one holding launch screen snapshots, which the system writes into `Library/SplashBoard` after installing, so a cleared container would need its own exceptions. Such a test signs in, which takes 10 to 17 seconds per run on iOS, more than the cleared container could save.

## Debug a test

When a test fails, the suite keeps what the device and the test Worker showed at that moment in the git-ignored `qa/mobile-e2e/test-output/<platform>/<spec>/<test>/` and prints the folder's path:

- `screenshot.png`: the device's screen
- `native-page-source.xml`: the native view hierarchy, which includes system screens such as Google's add-account screen
- `webview-dom.html`: the DOM of the WebView the test was in, or of Cup's WebView when the test was in the native context
- `device.log`: the device log since the test started. On Android it is a one-off `adb -s <serial> logcat -d` dump of the run's emulator. Appium's own logcat capture stays off (`appium:skipLogcatCapture`): it streams the whole log buffer from the session's start, and that stream made the emulator drop its adb connection now and then, as "device offline" at session start or a killed UiAutomator2 server mid-test. On iOS it is the run's simulator's `log show --last <n>m`, in whole minutes since the test started, limited to the processes a test involves: Cup, its share extension, WebKit's processes and Safari. Unfiltered, a new simulator logged 86 MB of system daemons in one minute.
- `worker.log`: the test Worker's Wrangler output, including each request it received

An artifact the suite could not capture, such as the WebView's DOM when Cup shows no page, is written as `<file>.missing.txt` with the reason. Each capture gets 20 seconds; the device log comes first, since it needs no Appium session, and once the session leaves one capture unanswered, the suite skips the remaining captures through it. The fixture captures before its teardown stops the app, and stops the test Worker, the fake auth provider and the Sentry stub even when the device does not answer. Passing tests leave nothing behind, and each platform's run first removes the folder its previous run left. A cached pass replays only the log: the platform tasks declare no outputs, because the artifacts hold the checkout's absolute paths.

To keep a failed test's Worker persistence directory for inspection, run:

```sh
E2E_RETAIN_STATE=1 pnpm run test:e2e:mobile --force
```

The test's folder then holds `worker-persistence-directory.txt` with the retained directory's path.

To stream each test Worker's Wrangler logs to the terminal while a test runs, add `E2E_STREAM_WRANGLER=1`. Both flags are the [web suite's](../e2e/README.md#debug-a-test), so one setting applies to a whole validation gate run.

## Isolation

Runs in several checkouts can go at once. Each run boots its own emulator, which picks its own console port and reports it back, and addresses it by serial; it never kills the shared adb server or touches another run's device while that run still runs. Appium, UiAutomator2, Chromedriver, every test Worker and fake auth provider listen on ports the operating system assigns. `adb reverse` makes each test's Worker and fake auth provider reachable at `http://localhost:<port>` on the emulator. The emulator's own sockets use ports from the same range the Mac assigns from: a minute after booting from the snapshot it held about 60 on such ports, Google Play services' connections and sockets in TIME_WAIT, and `adb reverse` fails with "Address already in use" for any of them (2026-11-10). When the device side of a port is taken, the test starts that server again on another port the operating system assigns, up to five times. So a server a test adds for the app goes through the fixture's `exposeHostPort`, which returns false and exposes nothing for a taken port, and must handle that.

Each iOS run creates its own simulator, named after the run (see [Leftover devices](#leftover-devices)), in the default simulator set, because WebDriverAgent starts through `xcodebuild`, which sees no other set. Because the simulator is the run's own, `IosAppDevice.clearAppData()` resets its whole Keychain along with reinstalling Cup: Cup keeps the account session in the Keychain, which a reinstall leaves in place. The run deletes it afterwards, also when it fails. A detached watcher deletes it when the run is killed. WebDriverAgent and its MJPEG stream listen on ports the operating system assigns.

### Parallel platforms

The Android and iOS processes of one run in one checkout share nothing they write. Each has its own device, ports, test Workers, failure artifacts folder (`test-output/<platform>/`) and leftover-device sweep, which touches only its own platform's devices of exited runs. Both read the built web app read-only: `apps/web-app/dist/web`, which `cap sync` copies, and `apps/cloudflare-worker/dist/client`, which the test Workers serve. The workspace build runs once, before both processes start. What they would share is guarded:

- The Appium drivers in `.appium`: [a lock](#one-time-setup) serializes their check and installation.
- The emulator's Quick Boot snapshot, prepared once per Mac under a lock, and WebDriverAgent, which concurrent builds each build into a folder of their own before the first rename wins.

Each lock is a directory, which `mkdir` creates atomically, holding its holder's process ID, so a dead holder's lock is taken over ([`host.ts`](src/host.ts)). A takeover first takes the lock `<lock>.takeover` and reads the holder again under it, so two waiters that both saw the dead holder cannot remove a lock a new holder took in between. A takeover takes milliseconds, so a takeover lock older than 10 seconds is removed as abandoned.

[`src/run-e2e.ts`](src/run-e2e.ts) ignores SIGINT: Ctrl+C reaches both Vitest processes through the terminal's process group, and a second SIGINT from the runner would make Vitest quit without its teardown, which stops the devices. It sets `FORCE_COLOR` when its own output is a terminal, since Vitest sees a pipe.

`cap sync android` and `cap sync ios` write no file in common. Listing every file in the checkout, ignored files included, that each wrote (2026-11-10, Capacitor 8): `cap sync android` wrote only under `apps/mobile-app/android/` (`capacitor.settings.gradle`, `app/capacitor.build.gradle`, `app/src/main/assets/` with the web bundle under `public/`, `app/src/main/res/xml/config.xml` and `capacitor-cordova-android-plugins/`), and `cap sync ios` only under `apps/mobile-app/ios/App/` (`App/capacitor.config.json`, `App/config.xml`, the web bundle in `App/public/`, and `CapApp-SPM/Package.swift`). Gradle and `xcodebuild` then build within those same folders, `xcodebuild` with a derived data folder of its own.

### Leftover devices

A run that is killed outright, such as with `kill -9` on its process group, can leave its device behind: the emulator keeps running after its parent exits, and the kill can take the simulator's watcher with it. So each platform's setup first removes devices that earlier runs left behind:

- Android: emulators of the suite's AVD whose run has exited, which macOS shows as processes whose parent is `launchd` (process ID 1), since the emulator's launcher is the run's child. The listing uses `ps -ww`, which keeps long command lines such as QEMU's whole. They get SIGTERM, then SIGKILL after 15 seconds, but only those the listing still shows as left-behind emulators, since a freed process ID may belong to another process by then.
- iOS: simulators whose name records a run that no longer runs. The name is `cup-mobile-e2e-<process ID>-<start time>-<random>`, with the run's process ID and its start time to the second as `ps -o lstart` reports it in the C locale, written `YYYYMMDDhhmmss`, because macOS reuses process IDs; a run counts as gone unless `ps` lists its process ID with exactly that start time. The run's watcher is a detached shell outside the run's process group, so Ctrl+C or a killed run leaves it running. Deleting a simulator first stops the `xcodebuild` processes that ran WebDriverAgent on it, which Appium leaves running, matched by `[x]codebuild .*-destination id=<udid>`, whose bracket keeps the pattern from matching the watcher's own arguments. Simulators named `cup-mobile-e2e-<random>`, by checkouts from before the name recorded its run, are never deleted, since their run may still go; delete them by hand with `xcrun simctl delete <udid>` once no run of such a checkout is going.

To remove leftover devices without starting a run:

```sh
pnpm run test:e2e:mobile:clean
```

The simulator shares the Mac's loopback, and on iOS 26.3.1 it connects to `localhost` over `::1` first: a probe with servers on `127.0.0.1` and `::1` at the same port saw the app's request arrive on `::1`, and with only `127.0.0.1` listening it fell back there without a noticeable delay (2026-11-09). The fake auth provider listens on both loopbacks. Wrangler binds one address, so the test Worker listens on `127.0.0.1` alone and each iOS test relays `[::1]:<port>` to it; otherwise another process holding the same port on `::1` would receive the app's requests. When another process holds it, the test starts that server again on another port, as on Android.

## Finding Cup's WebView (Android)

The Appium session sets `ensureWebviewsHavePages` and `enableWebviewDetailsCollection` to `false`, so listing contexts reads the devtools sockets from `/proc/net/unix` and never connects to them. With the defaults, every listing sent an HTTP request through `adb forward` to the devtools socket of each app's WebView. Android's cached-apps freezer freezes background apps such as the Google app, which then never accept those connections. Once a frozen app's listen backlog was full, adbd blocked connecting to it and every later adb call on the emulator hung: a probe reproduced this after about a dozen requests to Cup's own socket while Cup was frozen (2026-11-09). In the full suite, Appium's requests to a frozen WebView of the Google app timed out, and the hang then failed the following specs, which waited 60 seconds for Cup's WebView.

## Relaunching Cup (Android)

`AndroidAppDevice.leaveAndTerminate()` sends Cup to the background and waits until Android reports its activity stopped before it force-stops Cup. `relaunch()` uses it before starting Cup again, and so does the share test that signs in and then shares to a stopped Cup; the plain `terminate()` force-stops at once and serves the teardown only. Secure Storage writes the account session to SharedPreferences with `apply()`, which reaches the disk after the sign-in or sign-out has finished, and Android completes such writes before it reports an activity stopped. A force-stop of Cup in the foreground right after signing in lost the session in 5 of 15 relaunches in a probe (2026-11-10), and the relaunched Cup opened the landing page instead of Recents.

## Swiping Cup out of the recent apps (Android)

`AndroidAppDevice.removeFromRecents()` opens the recent apps, waits until Cup's card stops moving, and swipes it from its center to the top of the screen with `input swipe`. The launcher dismisses a drag that short only as a fling. Under load, `input` sometimes pauses before the release, Android then reads no velocity, and the card snaps back ([research](../../docs/research/android-swipe-from-recents-flake.md)).

When Cup's task stays in `dumpsys activity recents`, the helper reads the input dispatcher's recent events (`dumpsys input`) as they were right after the swipe:

- If they show the swipe delivered, the helper swipes again, up to three swipes in all. Delivered means the release at the swipe's end, preceded only by moves on its path, back to its start when that is still queued.
- Otherwise the helper fails at once with the events it found.

[`input-queue.ts`](src/android/input-queue.ts) reads the events, and its unit tests pin what counts as delivered. A drag held still before the release avoids the fling, but it dismissed the card reliably only from one narrow start on it ([research](../../docs/research/android-swipe-from-recents-flake.md)), so the helper repeats the fling instead. It finds Cup's card by its snapshot, which exists only in the recent apps screen, unlike a "Cup" label in Cup's own screen.

## How the app reaches the test Worker

The suite launches the installed debug build with the test Worker's origin, always `http://localhost:<port>`, as the intent extra `cupTestApiOrigin` on Android and the process arguments `-cupTestApiOrigin <origin>` on iOS; nothing is rebuilt per test. On iOS, a URL that starts Cup passes no launch arguments, so before such a launch `IosAppDevice.storeApiOrigin()` writes the origin into Cup's defaults with `xcrun simctl spawn <udid> defaults write audio.cup.app cupTestApiOrigin <origin>`; the reinstall before each test erases it. The mobile app guide describes what the [Android](../../apps/mobile-app/README.md#debug-launch-arguments) and [iOS](../../apps/mobile-app/README.md#ios-debug-launch-arguments) debug builds do with it.

## Cost and network boundary

The [test Worker's cost and network boundary](../test-worker/README.md#cost-and-network-boundary) applies to this suite. The fake auth provider stands in for Google and Supabase sign-in, and a [Sentry stub](#telemetry) for Sentry; a debug build launched without a stub's DSN sends nothing to Sentry.

## Sign-in

The suite never signs in with real Google. Each test's fake auth provider listens at `http://localhost:<port>` on both loopback addresses and issues tokens for that origin, which the test Worker gets as its `SUPABASE_URL`; `adb reverse` makes its port reachable on the emulator. On Android, the debug build replaces the Google sign-in plugin with a [fake](../../apps/mobile-app/README.md#debug-launch-arguments) that asks the fake auth provider for an ID token, so the sign-in tests cover the Android adapter, Secure Storage and the Worker's token check, not Google. On iOS, the debug build signs in as a release build does, through the `WebAuthentication` plugin's `ASWebAuthenticationSession` ([ADR 0019](../../docs/adr/0019-sign-in-on-ios-through-supabase-oauth-in-a-system-browser-sheet.md)): the fake auth provider's authorize endpoint redirects straight to `audio.cup.app://auth/callback` with a code, so the sheet closes without showing a page, and the app exchanges the code with its PKCE verifier. Before the sheet opens, iOS asks whether Cup may use `localhost` to sign in; `IosAppDevice.continueGoogleSignIn()` taps Continue. The iOS sign-in tests cover the iOS adapter, the plugin, the sheet, Secure Storage and the Worker's token check, not Google's page. The Worker's `LOCAL_TEST_ACCOUNT_*` stay empty ([ADR 0012](../../docs/adr/0012-offer-a-local-test-account-instead-of-google-in-development.md)'s account stays out).

[`src/journeys.ts`](src/journeys.ts) holds the shared WebView journeys: `signInFromLandingPage` starts a conversion from the landing page, signs in with "Continue with Google" and takes the platform's steps after it through `AppDevice.continueGoogleSignIn()`, none on Android. `signInFromHomeLink` signs in the same way from the "Sign in" link under the landing page's start form, without a source URL, and waits for Recents: the link's in-place sign-in lands where home sends a signed-in listener ([authentication](../../docs/architecture/authentication.md#resuming-a-conversion-after-sign-in)), and the test checks that Recents loaded the test Worker's conversions with a bearer token. [`test/sign-in.test.ts`](test/sign-in.test.ts) runs on both platforms. Its refresh test shortens the fake auth provider's access token lifetime to two seconds: supabase-js refreshes before every request once a token expires within 90 seconds, so any shorter lifetime behaves alike, and one second could expire a token issued late in a second before the Worker checks it, since `exp` counts whole seconds. The test sends Cup to the background past that lifetime and brings it back with `AppDevice.bringToForeground()`; the provider must count a refresh within ten seconds, sooner than supabase-js's 30-second refresh tick, and Recents, opened again from a track, must load with a new bearer token that the Worker accepts. The web app signs out only when an account is scheduled for deletion, so the signed-out relaunch test schedules one, which signs in afresh first: on iOS through the sheet and its prompt again.

One Android test launches with the real plugin (`realGoogleSignIn: true`) on the account-less emulator, taps "Continue with Google", waits until Google Play services' add-account screen is in front and has rendered Google's sign-in page, presses Back and checks that Cup's landing page can start another sign-in. The test asserts that Google Play services' package (`com.google.android.gms`) is in front; it waits for the add-account activity only so that Back reaches that screen rather than the sign-in trampoline beneath it. Across the cancel, Cup kept its state on the 2026-11-09 and 2026-11-10 runs: the same page, the filled start form and the open sign-in dialog, which the test then checks shows no error. Should the WebView restart instead, the test starts the sign-in again from the start form.

## Safe area (iOS)

[`test/ios/safe-area.test.ts`](test/ios/safe-area.test.ts) checks in one test that Cup's content stays clear of the status bar, which its WebView reaches under ([safe area](../../apps/mobile-app/README.md#safe-area)). After signing in, the audiobook page's Back link, in the sticky header at the top of the page, must start below the status bar, both at rest and once the page has scrolled: `IosAppDevice.statusBarHeight()` reads the status bar's height from Appium's `mobile: deviceScreenInfo`, and the link's native position is in the same screen points. The test scrolls only within the page's height, because WebKit bounces a page scrolled past its end back, header included, and a position read during the bounce is off by the overshoot. Back on Recents, which has no sticky header, the status bar backdrop must span the top safe area in the WebView; WebKit hit-tests nothing under the status bar, so the test checks the backdrop's position and size rather than what `elementFromPoint` finds there.

## Share intake and the back button (Android)

[`test/android/share.test.ts`](test/android/share.test.ts) shares text to Cup the way another app's Sharesheet does: `AndroidAppDevice.share()` sends an explicit `ACTION_SEND` intent of type `text/plain` with `adb` to Cup's main activity, with the text in `android.intent.extra.TEXT` and the launch arguments as extras, so a share that starts Cup reaches the test Worker too. No real Sharesheet is driven. The spec keeps one test per app state: what the web app does with the shared text, such as repeat shares, text without a URL and `cup.audio` links, is the [component tests'](../../apps/web-app/src/platform/share-plugin.android.test.ts) to cover. Signed in, a share starts a conversion of the shared URL, and Recents lists it once the Add dialog has closed, whether Cup was stopped, with `&`, `+` and a `#fragment` in the URL arriving unchanged through `adb`, or running, with the URL picked out of surrounding text. Signed out, a share that starts Cup reaches the test Worker, fills the landing page's start form and asks to sign in, and starts no conversion.

## Share intake (iOS)

[`test/ios/share.test.ts`](test/ios/share.test.ts) opens `audio.cup.app://share?url=…` links in Cup with Appium's `mobile: deepLink`, as the Share Extension hands a share to Cup; neither Safari nor the extension takes part. `IosAppDevice.openUrl()` sends the link to a running Cup, or starts Cup when it is not running. A link that starts Cup carries no launch arguments, so those cases first store the test Worker's origin with `IosAppDevice.storeApiOrigin()`. The spec keeps one test per app state: what the web app does with the link, such as repeat shares, `cup.audio` links and share links without an HTTP(S) `url`, is the [component tests'](../../apps/web-app/src/platform/incoming-urls.ios.test.ts) to cover. Signed in, a share starts a conversion of the shared URL, which Recents lists, whether it starts Cup or reaches a running one. Signed out, on the landing page, a share fills the start form and asks to sign in whether it starts Cup or reaches a running one, and a share that starts Cup reached the test Worker. The Android and iOS share specs use the same assertions from [`src/share-assertions.ts`](src/share-assertions.ts), which read the source URLs of the conversion starts the test Worker logged: signed in, the share started a conversion of the shared URL exactly; signed out, the start form's URL field equals the shared URL exactly, the sign-in dialog is open and the Worker received no request starting a conversion.

## Sharing from Safari (iOS)

[`test/ios/share-sheet.test.ts`](test/ios/share-sheet.test.ts) shares a page through Safari's real Share Sheet and the `CupShare` extension, which catches an iOS update that breaks the extension's handoff to Cup. `IosAppDevice.shareFromSafari()` opens the page in Safari, taps More, Share and **Cup** in the Share Sheet's app row, and nothing more: the extension opens Cup on its own, and the method waits for Cup in the foreground. The page comes from a server the test starts on `127.0.0.1`, so Safari needs no internet, and the IP address leaves Safari no `::1` to try first. Share sits in Safari's More menu, because the compact toolbar has no Share button, and the menu labels the Share button's icon "Share" too, so the selector asks for a button. Signed in, a share that starts Cup starts a conversion of the page's URL exactly, which Recents lists. Signed out, a share that starts Cup, with `&`, `+` and a `#fragment` in the URL, fills the landing page's start form with the URL exactly and asks to sign in, and the Worker received no request starting a conversion. A share that reaches a running Cup takes the same handoff, so the [share links](#share-intake-ios) cover the running Cup without the Share Sheet's 12 to 20 seconds.

**These tests depend on Safari's system UI** and its element labels and types, which Apple changes without notice. They are expected to fail when an iOS or Xcode update changes that UI: update the selectors in `IosAppDevice` rather than retrying the tests.

[`test/android/back-button.test.ts`](test/android/back-button.test.ts) relaunches a signed-in Cup so Recents is the first screen, which also covers the session in Secure Storage across a relaunch; on iOS, the signed-in share that starts Cup covers it. Back closes the Add dialog and leaves a track's page for Recents; on Recents, Back puts Cup in the background with its page kept, which the test checks by bringing Cup back to the foreground. Android's first Back closes an open on-screen keyboard instead of reaching Cup. The Add dialog focuses itself, not its URL field, so no keyboard opens: the test checks that the dialog holds focus and that no keyboard is on screen before pressing Back.

## Playback (Android)

[`test/android/playback.test.ts`](test/android/playback.test.ts) checks the Android app's [native player](../../apps/mobile-app/README.md#playback). Each test signs in, which converts the test Worker's fixture into a new audiobook whose narration track the Worker serves from its fake synthesis, and checks what Android sees with `adb` through `AndroidAppDevice`, what the player sheet shows in the WebView's DOM, and the listening positions the Worker receives. Every save must be a `PUT /api/audiobooks/{id}/position?token=…` without a bearer token or `Origin`, so none comes from the page:

1. **Play and the session.** A skip before the first Play saves the position but shows no session and runs no service. After Play, `dumpsys media_session` lists Cup's session `PLAYING(3)` with the audiobook's title, `dumpsys activity services` shows `MediaPlaybackService` with `isForeground=true` and `types=0x00000002` (`mediaPlayback`), and `dumpsys notification` shows the cover as the notification's large icon and Cup as its text, the artist. The position moves on from where the skip left it. System UI's media controls, which `readMediaControlsProgress()` reads from the shade as, for example, `9 seconds of 19 seconds`, show the whole duration within a second and the page's position.
2. **System controls.** `KEYCODE_MEDIA_PAUSE` and `KEYCODE_MEDIA_PLAY` turn the player's button and the session's state; the notification's forward 15 and back 15 buttons (`tapMediaControl()`) and a drag on its seek bar (`dragMediaControlsSeekBar()`) move the page's position without playing. Each pause and seek saves: forward 15 saves a later position and back 15 one at or after the pause save, and the drag one later still, ordered by the narration document's unit ids. Since under load the audio stops a few hundred milliseconds after the pause save ([playback](../../docs/architecture/playback.md#androids-native-engine)), the exact check is that a second forward 15 from where back 15 landed saves the first one's position, within a few MP3 frames. A separate test presses Play on the newly opened audiobook, which the plugin has not loaded, and records every label of the player's button with a `MutationObserver`, since a flicker of a few milliseconds escapes polling: it must turn from Play to Pause once. It then taps the notification's Close while playing: the service, notification and session end after a save, and the page keeps the position and plays again.
3. **Locked listen.** With the Worker restarted in its `long-speech` scenario, for a track of several minutes, Cup plays, goes HOME and the screen turns off (`KEYCODE_SLEEP`; the keyguard has no PIN). For 120 seconds Cup's process stays unfrozen (`isFrozen=false` in `dumpsys activity processes`) and the service in the foreground; after waking, unlocking and returning to Cup, the page's position, which it asks the plugin for on becoming visible, has moved on by at least 110 seconds. The Worker received a save every 5 to 5.5 seconds meanwhile on an idle Mac; under load, such as the parallel iOS suite, saves came up to 6.3 seconds apart, so the test accepts gaps of up to 7 seconds. The test turns the screen back on even when it fails, since every later test needs it on.
4. **Audio focus.** An incoming call from the emulator's console (`adb emu gsm call`) pauses the player and `gsm cancel` resumes it; the debug build's [focus probe](../../apps/mobile-app/README.md#playback) pauses and resumes it with a transient request and its `abandon`, and pauses it with a duck request.

5. **Failure paths.** Expired URLs of a paused session, and a track URL the Worker refuses after a seek while playing, stop the service and remove the notification and media session; the next Play fetches the audiobook again and plays. For a lost connection the Worker sends the track at twice its bitrate (`trackBytesPerSecond`), since at loopback speed ExoPlayer holds the whole track within a second and loses nothing; while playing, the test removes the Worker's `adb reverse` and restarts the Worker. The restart ends the connections ExoPlayer holds, which `adb reverse --remove` leaves open: the track's response and idle keep-alive connections, one of which carried a seek's request after the removal on 2026-11-16, so that run played on to the track's end. The page must show "Audio could not be played. Press Play to try again." at a position past the cut, Cup's media session must be `ERROR(7)`, and Play from the notification and then, after a second cut, from the page must play on from there.
6. **Lifecycle.** A playing session survives a swipe from recents (`removeFromRecents()`), and reopening Cup without stopping it (`reopen()`, `am start` without `-S`) takes it over: the page shows Pause and the plugin's moved-on position. Saves go on without an activity. A swipe while paused ends it after the pause's save: the service, the media session and the notification are gone. A swipe during a call keeps the session, which plays on after the call. Signing out, by scheduling the account's deletion, ends the session after a final save through the position URL, which the Worker refuses as the account is blocked; it also saves the position of a session whose pause and native stop could not save without a connection, and which saved nothing once the connection was back. With the shortened grace, a paused session leaves the foreground and keeps its notification, whose Play brings it back; a call longer than the grace keeps it in the foreground; and hiding the media controls after the grace (`hideMediaControls()`: a long press and "Hide", which replaces swiping the notification away since Android 13) ends the session, while the page keeps the position and plays again.

Two debug-only seams, passed like the test origin, keep these cases short: the test Worker's `signedUrlLifetimeSeconds` (`startTestWorker` or `restart`) issues signed URLs that expire that many seconds after it hands them out, and the launch arguments `signedUrlLifetimeSeconds` and `foregroundGraceSeconds` (`cupTestSignedUrlLifetimeSeconds` and `cupTestForegroundGraceSeconds` intent extras) shorten the plugin's URL lifetime and Media3's foreground grace, which Media3 exposes as `setForegroundServiceTimeoutMs`. The plugin's lifetime must equal the Worker's, except in the refused-URL case, which shortens only the Worker's: the plugin keeps its 24 hours, so the Worker's refusal of the expired URL, when a seek past the buffer requests the track again, ends the session.

The tests allow ExoPlayer's position to move up to 100 ms after a seek, a few of the MP3 track's 26 ms frames, and the page's position, which follows ExoPlayer's reports, to differ from it by up to 2.5 seconds; a drag on the media controls' seek bar lands only roughly where it aims, since System UI's bar has margins. The Close test plays a track of several minutes, because finding Close in the shade can take over 10 seconds under load, and the default 19-second track would end and return to its start first.

ExoPlayer's position advances on the emulator started with `-no-audio` (2026-11-16, case 1 and the locked listen), so the suite keeps that flag. Loopback is exempt from Android's background network cut, so the locked listen shows the unfrozen process that keeps network access, not the network access itself. The test Worker logs a `PUT`'s body, as it does a `POST`'s. Under load, wrangler's local dev proxy can drop a save ("Network connection lost"), which the plugin retries after 15 seconds, so the tests wait up to 20 seconds for each save. The cases add about nine minutes to the Android run, two of them the locked listen and five the failure and lifecycle cases.

## External links

[`test/android/external-links.test.ts`](test/android/external-links.test.ts) and [`test/ios/external-links.test.ts`](test/ios/external-links.test.ts) are the only tests of the shells' external-link path. Each signs in, which converts the test Worker's fixture, then opens the narration document's link through its "Open link" popover, and then the top bar's **Open original page**. Each must bring the system browser to the front, not navigate Cup's WebView: on Android the app that `cmd package resolve-activity` names for the link, on iOS Safari (`appState("safari")`). Back in Cup, the audiobook's page must still be open. The test Worker's hosts are unreachable from the browser, so the tests check only which app is in front.

## Native networking

[`test/native-networking.test.ts`](test/native-networking.test.ts), on both platforms, signs in, submits the Add dialog with the source URL the test Worker's fake source preparation accepts, and waits for Recents to list the new conversion. From the Worker's request log it checks that the conversion's `POST /api/account/conversions` arrived without an Origin header but with the `X-Create-Audiobook-From-URL-Request` header and the JSON content type, as only `CapacitorHttp`'s native requests send it, and that every account request since carried a bearer token the test's fake auth provider signed.

## Telemetry

The debug build reports to Sentry only when launched with a Sentry DSN ([Android](../../apps/mobile-app/README.md#debug-launch-arguments), [iOS](../../apps/mobile-app/README.md#ios-debug-launch-arguments)), so every other test sends nothing. Each platform's `telemetry.test.ts` uses `useMobileApp({ sentryStub: true })`: each test then starts its own [Sentry stub](../sentry-stub/README.md) on the host's `127.0.0.1`, exposes its port to the app like the Worker's, and starts the test Worker with the stub's `cup-app` DSN in `SENTRY_TUNNEL_DSNS` through `--var`. The test launches Cup with `testSentryDsn: app.testSentryDsn`, which the device passes as the intent extra `cupTestSentryDsn` on Android and as the process arguments `-cupTestSentryDsn <dsn>` on iOS. [`src/telemetry-assertions.ts`](src/telemetry-assertions.ts) holds what both platforms check.

In one test per platform, after signing in from the home link, it reads the account ID from the test Worker with the app's bearer token, once a request with that token has reached the Worker, since Recents can show before one has, and checks that a JS error thrown in the WebView arrives at the stub with that account ID as its user, through the Worker's telemetry tunnel at `/_/e`, and without `CF-Connecting-IP`, `X-Forwarded-For`, `X-Real-IP` or `X-Sentry-Forwarded-For`. It then crashes Cup twice through the Sentry plugin's own `SentryCapacitor.crash()`, called after the WebView script has returned, and relaunches it after each crash. A native SDK can send a crash both while the process ends and again from disk on the next launch, so the test counts each event ID once.

[`test/android/telemetry.test.ts`](test/android/telemetry.test.ts) checks:

- the first native crash, which `crash()` throws on the Capacitor plugin thread, arrives with the same user, as a fatal event of release `audio.cup.app@…`, without the native SDK's NDK integration;
- the second carries a different `contexts.device.id`, a 32-hex in-memory installation ID. The stub still sees it, since the organisation's scrubbing rule removes it only at ingest;
- Cup's data directory, listed with `run-as`, holds no `INSTALLATION` file and no `.sentry-native` folder.

In a second test, signed in, it crashes the WebView's renderer through the debug build's `CupTestRendererCrash` plugin, which loads `chrome://crash` once the WebView script has returned ([WebView process loss](../../apps/mobile-app/README.md#webview-process-loss)). It then checks that Cup is back on Recents in the foreground with the same process ID, which `AndroidAppDevice.processId()` reads with `pidof`, so Cup recreated its activity instead of Android ending the app. The stub receives one `error` event, a JS event, with the fingerprint `webview-renderer-gone`, the tags `cup.renderer.cause` `crash`, `cup.app.state` `foreground` and `cup.renderer.priority_at_exit`, and the test Worker received a request to `/_/e`. The iOS side is a [manual check](../../apps/mobile-app/README.md#ios-webcontent-check), since nothing public ends the WebContent process.

After each crash the test waits until Cup's process has exited before launching it again: Sentry's crash handler sends the crash, or stores it for the next launch, before Android ends the process, and a launch that force-stopped Cup sooner lost the crash in four of six runs (2026-11-16). The JS error also proves that the native scope has the user, because the web app applies the user to the native SDK in the same plugin queue that the crash call later goes through.

[`test/ios/telemetry.test.ts`](test/ios/telemetry.test.ts) checks:

- both native crashes, a null-pointer access that the Cocoa SDK reports on the next launch, arrive as fatal events of release `audio.cup.app@…` with the account ID as their user, the second from a launch that started signed in, and without a `contexts.device.id`, which Cocoa does not send;
- the Cocoa SDK's in-memory installation ID differs between two launches. Cocoa sends it only as the user of an event without one, so the test reads it from the running app: it unsets the native user through the plugin's `setUser` and reads the ID that `fetchNativeDeviceContexts` then reports in its place;
- `Library/Caches/INSTALLATION` in Cup's data container, found with `xcrun simctl get_app_container`, is an empty directory, and no file in the container holds either installation ID.

A second test per platform covers the "Send crash reports" switch. Signed in, it waits until the native SDK has written its files, turns the switch off in the account dialog, and relaunches Cup, after which none of Sentry's files is left: `cache/sentry/` on Android, `io.sentry`, `SentryCrash` and `async.log` in `Library/Caches` on iOS. It then crashes Cup natively, launches it again, and checks that a JS error still arrives and that no event from a native SDK did, five seconds after that JS error. `expectJsErrorThroughTunnel` throws its error again, each time with its own message, until one arrives with the account ID: right after a launch, the user rule has not loaded the ID yet, and Sentry drops an error that repeats the one before it.

The simulator shares the Mac's loopback, so the native SDK reaches the stub at `127.0.0.1` directly. `IosAppDevice.waitForProcessExit()` waits until Appium reports Cup not running before the relaunch. When `crash()` ran inside the WebView script, Appium waited two minutes for the answer of the crashed page, so the script schedules it and returns first.

## Platform behaviour the suite relies on

The device classes [`AndroidAppDevice`](src/android/android-app-device.ts) and [`IosAppDevice`](src/ios/ios-app-device.ts) work around how Appium, Android and WebKit behave:

- **Appium.** The package's own Appium CLI runs under the suite's Node.js, so stopping the child process stops Appium; [`appium.ts`](src/appium.ts) resolves its path with `createRequire`, since Vitest's module runner has no `import.meta.resolve`. iOS sessions start the prebuilt WebDriverAgent (`appium:usePrebuiltWDA`) and never build it inside a session.
- **Attaching to Cup's WebView.** After an iOS launch, the device waits for rendered text and attaches only to a context whose page Cup rendered, because Appium hangs for minutes when asked to attach to a blank WebView, which a WebContent crash at launch leaves at `about:blank`. After a relaunch the device attaches anew, since the WebView gets a new process. On Android, reopening Cup in a process that still runs, such as one a media session kept, creates a new page in the same context and closes the one Chromedriver was on, and so does a recreated activity after a renderer crash, so the device waits for and switches to the new page.
- **The Android keyboard.** `waitForKeyboard` reads the window manager's `mImeShowing`, which stays true until the keyboard's closing animation ends. The input method's `mInputShown`, which `isKeyboardShown()` reads, turns false as soon as a close is requested, and stayed false when a field lost focus before the keyboard appeared, which then showed and took the next Back press.
- **`adb shell`.** It joins its arguments into one command line for the device's shell, so the device quotes each argument, such as shared text with spaces, `&` or `#`.
- **Google's add-account screen.** It shows "Checking info…" while it loads Google's sign-in page, and a Back pressed then closes only the activities beneath it, so the test waits until Google Play services shows a button of the rendered page.
- **The iOS Add sheet.** WebKit refuses to type into its URL field until its slide-in has finished. The animation holds its end state and stays listed, so the native networking test waits for it to be finished rather than gone.

## Layout

- [`src/run-e2e.ts`](src/run-e2e.ts): the runner behind the package's `test:e2e`, which starts one Vitest process per platform, or one for a named project.
- [`src/toolchain-key.ts`](src/toolchain-key.ts): writes each platform's [toolchain key](#cached-passes) with the readers in `src/<platform>/toolchain-key.ts`.
- [`src/app-device.ts`](src/app-device.ts): the device-control interface every spec uses. Platform-only steps live on the platform's class, such as [`AndroidAppDevice`](src/android/android-app-device.ts).
- [`src/fixtures.ts`](src/fixtures.ts): `useMobileApp()` opens the spec file's session, gives each test its own Worker, and with `sentryStub: true` its own Sentry stub, and keeps a failed test's artifacts.
- [`src/failure-artifacts.ts`](src/failure-artifacts.ts): the output folder and the artifacts captured through the Appium session.
- [`src/journeys.ts`](src/journeys.ts) and [`src/share-assertions.ts`](src/share-assertions.ts): WebView journeys and share assertions that specs of several platforms share.
- [`src/run-owner.ts`](src/run-owner.ts) and [`src/clean-devices.ts`](src/clean-devices.ts): which run a device belongs to, and the sweep of [leftover devices](#leftover-devices).
- [`src/android/`](src/android/): the Android preflight check, build, emulator and global setup.
- [`src/ios/`](src/ios/): the iOS preflight check, build, simulator, WebDriverAgent build, `::1` relay, the page Safari shares and global setup.
- [`test/`](test/): specs every platform runs; platform-only specs go in `test/<platform>/`.
- [`test-unit/`](test-unit/): unit tests of the suite's own helpers, which need no device: `pnpm --filter @cup/mobile-e2e test`.

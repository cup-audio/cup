# Runtime and debugging

The suite's time budget, how each test resets Cup, and what a failed test leaves behind.

## Runtime

The suite's budget was about 5 minutes for both platforms in parallel on a warm Mac, one with the drivers installed, WebDriverAgent built and the emulator's snapshot saved. Every test pays a fixed cost before its first step, about 7 seconds on iOS and 3 on Android: resetting Cup, starting its own test Worker and fake auth provider, and a cold launch. So the suite keeps one test per native channel and app state, and leaves what the web app does with a share or a sign-in to the component tests, which drive the same code with a faked Capacitor bridge.

Measured on 2026-11-12 on an Apple M4 Max with Xcode 27.2 and the iOS 27.2 runtime, nothing else running, with the workspace build cached:

| Run                                         | Android         | iOS                   | Both, in parallel       |
| ------------------------------------------- | --------------- | --------------------- | ----------------------- |
| Before the cuts below, one platform at once | 18 tests, 133 s | 21 of 22 tests, 333 s | not run                 |
| After, iOS alone                            | 10 tests        | 11 tests, 217 s       | not run                 |
| After, three consecutive parallel runs      | 151 to 170 s    | 245 to 260 s          | 4 min 9 s to 4 min 24 s |

The durations are Vitest's; the parallel rows' last column is the whole `pnpm run test:e2e:mobile`, the script that ran both platforms then. Vitest reported 191 s of test time for iOS alone after the cuts, down from 291 s before, when the launch test, about 7 s, did not run. Android's "before" is the [uncached deploy gate baseline](https://github.com/cup-audio/cup/issues/296) of the same day. The iOS share test through Safari's Share Sheet takes about 19 seconds. A Mac's first run, which also creates the emulator's snapshot and builds WebDriverAgent, takes several minutes longer.

The suite no longer fits this budget. On 2026-12-03 ([research](https://github.com/cup-audio/cup/tree/research/runtime-verification-contention/docs/research/runtime-verification-contention)), with the Android 17 emulator and nothing else running, Android alone ran 27 tests in 570 s, iOS alone 14 tests in 306 s, and both in parallel took 10.4 min (Vitest: Android 624 s, iOS 319 s). Most of the growth is the native player's [playback tests](playback.md), added on 2026-11-17: [`test/android/playback.test.ts`](../test/android/playback.test.ts) runs 13 tests in 458 s, the locked listen alone 128 s. The locked listen then stopped waiting 120 seconds for Android's freezer and now makes Settings the previous app first, so that Cup without its service would be frozen about 10 seconds after HOME ([playback tests](playback.md), case 3): in three consecutive Android-only runs later that day, it took 32 s and the file 358 to 363 s. Open: whether to raise the budget or cut the suite again. Since 2026-12-06 the platforms run one after the other, so that the deploy gate fits a 16 GB Mac ([ADR 0116](../../../docs/adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)): a run takes the sum of both platforms, about 14.6 min with the numbers above.

[cup-audio/cup#310](https://github.com/cup-audio/cup/issues/310) cut 11 tests on iOS and 8 on Android and merged 2 pairs, each with a named test that keeps covering it ([redundant tests research](https://github.com/cup-audio/cup/issues/300), candidate 4): the launch test and the plain and stays-signed-in sign-in tests, which other tests run as their first steps; the share parsing and filtering cases, which the component tests of [`share-plugin.android.ts`](../../../apps/web-app/src/platform/share-plugin.android.test.ts) and [`incoming-urls.ios.ts`](../../../apps/web-app/src/platform/incoming-urls.ios.test.ts) cover; and the Share Sheet share into a running Cup. Android's `&`, `+` and fragment URL and its URL inside text moved into the stopped and the running share, and iOS's two safe-area tests into one.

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
E2E_RETAIN_STATE=1 pnpm run test:e2e:mobile:android --force
```

The test's folder then holds `worker-persistence-directory.txt` with the retained directory's path.

To stream each test Worker's Wrangler logs to the terminal while a test runs, add `E2E_STREAM_WRANGLER=1`. Both flags are the [web suite's](../../e2e/README.md#debug-a-test), so one setting applies to a whole validation gate run.

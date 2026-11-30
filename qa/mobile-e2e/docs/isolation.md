# Isolation

Runs in several checkouts can go at once. Each run boots its own emulator, which picks its own console port and reports it back, and addresses it by serial; it never kills the shared adb server or touches another run's device while that run still runs. Appium, UiAutomator2, Chromedriver, every test Worker and fake auth provider listen on ports the operating system assigns. `adb reverse` makes each test's Worker and fake auth provider reachable at `http://localhost:<port>` on the emulator. The emulator's own sockets use ports from the same range the Mac assigns from: a minute after booting from the snapshot it held about 60 on such ports, Google Play services' connections and sockets in TIME_WAIT, and `adb reverse` fails with "Address already in use" for any of them (2026-11-10). When the device side of a port is taken, the test starts that server again on another port the operating system assigns, up to five times. So a server a test adds for the app goes through the fixture's `exposeHostPort`, which returns false and exposes nothing for a taken port, and must handle that.

Each iOS run creates its own simulator, named after the run (see [Leftover devices](#leftover-devices)), in the default simulator set, because WebDriverAgent starts through `xcodebuild`, which sees no other set. Because the simulator is the run's own, `IosAppDevice.clearAppData()` resets its whole Keychain along with reinstalling Cup: Cup keeps the account session in the Keychain, which a reinstall leaves in place. The run deletes it afterwards, also when it fails. A detached watcher deletes it when the run is killed. WebDriverAgent and its MJPEG stream listen on ports the operating system assigns.

## Parallel platforms

The Android and iOS processes of one run in one checkout share nothing they write. Each has its own device, ports, test Workers, failure artifacts folder (`test-output/<platform>/`) and leftover-device sweep, which touches only its own platform's devices of exited runs. Both read the built web app read-only: `apps/web-app/dist/web`, which `cap sync` copies, and `apps/cloudflare-worker/dist/client`, which the test Workers serve. The workspace build runs once, before both processes start. What they would share is guarded:

- The Appium drivers in `.appium`: [a lock](running.md#one-time-setup) serializes their check and installation.
- The emulator's Quick Boot snapshot, prepared once per Mac under a lock, and WebDriverAgent, which concurrent builds each build into a folder of their own before the first rename wins.

Each lock is a directory, which `mkdir` creates atomically, holding its holder's process ID, so a dead holder's lock is taken over ([`host.ts`](../src/host.ts)). A takeover first takes the lock `<lock>.takeover` and reads the holder again under it, so two waiters that both saw the dead holder cannot remove a lock a new holder took in between. A takeover takes milliseconds, so a takeover lock older than 10 seconds is removed as abandoned.

[`src/run-e2e.ts`](../src/run-e2e.ts) ignores SIGINT: Ctrl+C reaches both Vitest processes through the terminal's process group, and a second SIGINT from the runner would make Vitest quit without its teardown, which stops the devices. It sets `FORCE_COLOR` when its own output is a terminal, since Vitest sees a pipe.

`cap sync android` and `cap sync ios` write no file in common. Listing every file in the checkout, ignored files included, that each wrote (2026-11-10, Capacitor 8): `cap sync android` wrote only under `apps/mobile-app/android/` (`capacitor.settings.gradle`, `app/capacitor.build.gradle`, `app/src/main/assets/` with the web bundle under `public/`, `app/src/main/res/xml/config.xml` and `capacitor-cordova-android-plugins/`), and `cap sync ios` only under `apps/mobile-app/ios/App/` (`App/capacitor.config.json`, `App/config.xml`, the web bundle in `App/public/`, and `CapApp-SPM/Package.swift`). Gradle and `xcodebuild` then build within those same folders, `xcodebuild` with a derived data folder of its own.

## Leftover devices

A run that is killed outright, such as with `kill -9` on its process group, can leave its device behind: the emulator keeps running after its parent exits, and the kill can take the simulator's watcher with it. So each platform's setup first removes devices that earlier runs left behind:

- Android: emulators of the suite's AVD whose run has exited, which macOS shows as processes whose parent is `launchd` (process ID 1), since the emulator's launcher is the run's child. The listing uses `ps -ww`, which keeps long command lines such as QEMU's whole. They get SIGTERM, then SIGKILL after 15 seconds, but only those the listing still shows as left-behind emulators, since a freed process ID may belong to another process by then.
- iOS: simulators whose name records a run that no longer runs. The name is `cup-mobile-e2e-<process ID>-<start time>-<random>`, with the run's process ID and its start time to the second as `ps -o lstart` reports it in the C locale, written `YYYYMMDDhhmmss`, because macOS reuses process IDs; a run counts as gone unless `ps` lists its process ID with exactly that start time. The run's watcher is a detached shell outside the run's process group, so Ctrl+C or a killed run leaves it running. Deleting a simulator first stops the `xcodebuild` processes that ran WebDriverAgent on it, which Appium leaves running, matched by `[x]codebuild .*-destination id=<udid>`, whose bracket keeps the pattern from matching the watcher's own arguments. Simulators named `cup-mobile-e2e-<random>`, by checkouts from before the name recorded its run, are never deleted, since their run may still go; delete them by hand with `xcrun simctl delete <udid>` once no run of such a checkout is going.

To remove leftover devices without starting a run:

```sh
pnpm run test:e2e:mobile:clean
```

The simulator shares the Mac's loopback, and on iOS 26.3.1 it connects to `localhost` over `::1` first: a probe with servers on `127.0.0.1` and `::1` at the same port saw the app's request arrive on `::1`, and with only `127.0.0.1` listening it fell back there without a noticeable delay (2026-11-09). The fake auth provider listens on both loopbacks. Wrangler binds one address, so the test Worker listens on `127.0.0.1` alone and each iOS test relays `[::1]:<port>` to it; otherwise another process holding the same port on `::1` would receive the app's requests. When another process holds it, the test starts that server again on another port, as on Android.

# Debug hooks

The launch arguments and debug-only code that point a debug build at a test Worker and a Sentry stub for the mobile E2E suite, and the rules that keep them out of release builds.

## Debug launch arguments

The debug build reads the backend origin from the intent extra `cupTestApiOrigin`, which the mobile E2E suite sets to its test Worker:

```sh
adb shell am start -n audio.cup.app/.MainActivity --es cupTestApiOrigin http://localhost:8787
```

The value must be exactly `http://localhost:<port>`; any other value stops the app at launch with an `IllegalArgumentException` naming the argument, so a broken test setup never reaches production. The debug build stores the origin in its own SharedPreferences and uses the stored origin whenever a later start carries no extra, such as Chrome's sign-in callback starting Cup after Android discarded its task, so a test run never falls back to production; the mobile E2E suite clears the app's data before each test. Without the extra and without a stored origin, a debug build uses `https://cup.audio` as before; after a test launch on your device, `adb shell pm clear audio.cup.app` returns it there. Use `adb reverse tcp:<port> tcp:<port>` to make a port on your Mac reachable at `localhost` on the device.

Only the debug source set (`android/app/src/debug`) handles the argument: before Capacitor loads the page, it sets the global `window.cupTestApiOrigin` that the web app's `apiOrigin()` reads, and lets the `https://localhost` page load `http://localhost` media. The same source set allows plain HTTP to `localhost` and nowhere else. The argument needs Android 10 (API 29) or later, where activity pre-creation callbacks exist. Release builds contain none of this.

With the test origin, the debug build also replaces the native Google sign-in plugin with a fake of the same name (`FakeGoogleSignInPlugin`, debug sources only). Its `signIn` asks the test Worker's fake auth provider, found as the `supabaseUrl` of the Worker's auth configuration, for an ID token carrying the hashed nonce it was given, so the web app's unchanged sign-in, Secure Storage and the Worker's token check run without Google. A debug build launched without the test origin keeps the real plugin and signs in with real Google.

The second launch argument, the boolean extra `cupTestRealGoogleSignIn`, keeps the real plugin under the test origin, so a test can open Google's real add-account screen:

```sh
adb shell am start -n audio.cup.app/.MainActivity --es cupTestApiOrigin http://localhost:8787 --ez cupTestRealGoogleSignIn true
```

It has no effect without `cupTestApiOrigin`.

The third launch argument, the string extra `cupTestSentryDsn`, makes the debug build report to Sentry, which it otherwise never does: the mobile E2E suite passes its Sentry stub's DSN. The value must be exactly `http://<key>@127.0.0.1:<port>/<project>` and needs `cupTestApiOrigin`, or the app stops at launch with an `IllegalArgumentException`. The debug sources set it as the global `window.cupTestSentryDsn` next to `window.cupTestApiOrigin`, and allow plain HTTP to `127.0.0.1`, where the native SDK sends:

```sh
adb shell am start -n audio.cup.app/.MainActivity --es cupTestApiOrigin http://localhost:8787 --es cupTestSentryDsn http://public@127.0.0.1:9000/2
```

JS events go through the test Worker's telemetry tunnel, which must allowlist the DSN in `SENTRY_TUNNEL_DSNS`; native events go straight to the DSN, so its port needs `adb reverse` too.

## iOS debug launch arguments

The debug build reads the backend origin from the process arguments `-cupTestApiOrigin <origin>`, which the mobile E2E suite sets to its test Worker:

```sh
xcrun simctl launch <simulator> audio.cup.app -cupTestApiOrigin http://localhost:8787
```

In Xcode, add the arguments under the App scheme's Run action, Arguments Passed On Launch. The arguments set the defaults key `cupTestApiOrigin` for one launch, and the build reads that key. A launch without arguments, such as one a shared URL starts, reads the key from the app's own defaults, which the E2E suite writes before such a launch and a reinstall erases. The build also copies an origin it was launched with into its own defaults, as the Android debug build stores it, so a later start without arguments, such as a URL opening Cup, keeps the test origin:

```sh
xcrun simctl spawn <simulator> defaults write audio.cup.app cupTestApiOrigin http://localhost:8787
```

As on [Android](#debug-launch-arguments), the value must be exactly `http://localhost:<port>`; any other value stops the app at launch with a fatal error naming the key, and without the key a debug build uses `https://cup.audio`. The simulator shares the Mac's loopback, so `localhost` needs no port forwarding.

Only `#if DEBUG` code in [`MainViewController.swift`](../ios/App/App/MainViewController.swift) handles the key: before Capacitor loads the page, it adds a document-start script that sets the global `window.cupTestApiOrigin`. App Transport Security's built-in exemption for `localhost` allows the plain HTTP, so `Info.plist` is unchanged. Release builds contain none of this.

As on Android, the second argument, `-cupTestSentryDsn <dsn>`, makes the debug build report to Sentry, which it otherwise never does: the mobile E2E suite passes its Sentry stub's DSN. The value must be exactly `http://<key>@127.0.0.1:<port>/<project>` and needs `cupTestApiOrigin`, or the app stops at launch with a fatal error. The same debug code sets it as the global `window.cupTestSentryDsn`. The simulator shares the Mac's loopback, so the native SDK reaches the stub on `127.0.0.1` without forwarding, and App Transport Security lets it send plain HTTP there:

```sh
xcrun simctl launch <simulator> audio.cup.app -cupTestApiOrigin http://localhost:8787 -cupTestSentryDsn http://public@127.0.0.1:9000/2
```

With the test origin, the debug build also replaces the [Apple sign-in plugin](platform-integration.md#ios-sign-in) with a fake of the same JavaScript name (`FakeAppleSignInPlugin`, compiled only under `#if DEBUG`), as Android's debug build does for Google. Its `signIn` asks the test Worker's fake auth provider, found as the `supabaseUrl` of the Worker's auth configuration, for an Apple identity token carrying the hashed nonce it was given, an authorization code, and the given and family name it passes on as Apple's first authorization does, so the web app's unchanged sign-in, the Keychain and the Worker's token check run without Apple. The boolean argument `-cupTestCancelAppleSignIn YES` makes the fake reject as if the person closed Apple's sheet:

```sh
xcrun simctl launch <simulator> audio.cup.app -cupTestApiOrigin http://localhost:8787 -cupTestCancelAppleSignIn YES
```

A debug build launched without the test origin keeps the real plugin.

## Debug hook rules

- Every hook the mobile E2E suite uses lives in the debug source set on Android or under `#if DEBUG` on iOS, and accepts only loopback values; a malformed value stops the app, so a debug build pointed anywhere else never reaches production. The [bundle safety check](release.md#bundle-safety-check) refuses every class of the debug source set in a release bundle.
- [`DebugApplication`](../android/app/src/debug/java/audio/cup/app/DebugApplication.java) registers the hooks before the activity's `onCreate`, and the sign-in fake after it: Capacitor registers the plugins it finds after those registered before `onCreate`, so only a later registration replaces the real `GoogleSignIn` plugin. The fake reads the test origin from the launch intent when it loads, because a later intent, such as a share, carries none.
- `TestApiOriginPlugin` crashes the app when it cannot apply the origin, because Capacitor logs and ignores an exception from a plugin's `load()`, and the app would then talk to production.
- `FocusProbePlugin`'s receiver is exported, because adb broadcasts come from the shell, and is registered only with a test origin. `CupTestRendererCrash` answers its call before it crashes the renderer, because the page that called it dies with the renderer.
- On iOS, [`MainViewController`](../ios/App/App/MainViewController.swift) adds the document-start script in `capacitorDidLoad`, because Capacitor replaces the WebView configuration's content controller while preparing the WebView. It writes both values into a string literal unescaped, which their strict validation makes safe.

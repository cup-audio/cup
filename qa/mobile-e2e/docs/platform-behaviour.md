# Platform behaviour the suite relies on

The device classes [`AndroidAppDevice`](../src/android/android-app-device.ts) and [`IosAppDevice`](../src/ios/ios-app-device.ts) work around how Appium, Android and WebKit behave:

- **Appium.** The package's own Appium CLI runs under the suite's Node.js, so stopping the child process stops Appium; [`appium.ts`](../src/appium.ts) resolves its path with `createRequire`, since Vitest's module runner has no `import.meta.resolve`. iOS sessions start the prebuilt WebDriverAgent (`appium:usePrebuiltWDA`) and never build it inside a session.
- **Attaching to Cup's WebView.** After an iOS launch, the device waits for rendered text and attaches only to a context whose page Cup rendered, because Appium hangs for minutes when asked to attach to a blank WebView, which a WebContent crash at launch leaves at `about:blank`. After a relaunch the device attaches anew, since the WebView gets a new process. On Android, reopening Cup in a process that still runs, such as one a media session kept, creates a new page in the same context and closes the one Chromedriver was on, and so does a recreated activity after a renderer crash, so the device waits for and switches to the new page.
- **The Android keyboard.** `waitForKeyboard` reads the window manager's `mImeShowing`, which stays true until the keyboard's closing animation ends. The input method's `mInputShown`, which `isKeyboardShown()` reads, turns false as soon as a close is requested, and stayed false when a field lost focus before the keyboard appeared, which then showed and took the next Back press.
- **`adb shell`.** It joins its arguments into one command line for the device's shell, so the device quotes each argument, such as shared text with spaces, `&` or `#`.
- **Google's add-account screen.** It shows "Checking info…" while it loads Google's sign-in page, and a Back pressed then closes only the activities beneath it, so the test waits until Google Play services shows a button of the rendered page.
- **The iOS Add sheet.** WebKit refuses to type into its URL field until its slide-in has finished. The animation holds its end state and stays listed, so the native networking test waits for it to be finished rather than gone.

## Finding Cup's WebView (Android)

The Appium session sets `ensureWebviewsHavePages` and `enableWebviewDetailsCollection` to `false`, so listing contexts reads the devtools sockets from `/proc/net/unix` and never connects to them. With the defaults, every listing sent an HTTP request through `adb forward` to the devtools socket of each app's WebView. Android's cached-apps freezer freezes background apps such as the Google app, which then never accept those connections. Once a frozen app's listen backlog was full, adbd blocked connecting to it and every later adb call on the emulator hung: a probe reproduced this after about a dozen requests to Cup's own socket while Cup was frozen (2026-11-09). In the full suite, Appium's requests to a frozen WebView of the Google app timed out, and the hang then failed the following specs, which waited 60 seconds for Cup's WebView.

## Relaunching Cup (Android)

`AndroidAppDevice.leaveAndTerminate()` sends Cup to the background and waits until Android reports its activity stopped before it force-stops Cup. `relaunch()` uses it before starting Cup again, and so does the share test that signs in and then shares to a stopped Cup; the plain `terminate()` force-stops at once and serves the teardown only. Secure Storage writes the account session to SharedPreferences with `apply()`, which reaches the disk after the sign-in or sign-out has finished, and Android completes such writes before it reports an activity stopped. A force-stop of Cup in the foreground right after signing in lost the session in 5 of 15 relaunches in a probe (2026-11-10), and the relaunched Cup opened the landing page instead of Recents.

## Swiping Cup out of the recent apps (Android)

`AndroidAppDevice.removeFromRecents()` opens the recent apps, waits until Cup's card stops moving, and swipes it from its center to the top of the screen with `input swipe`. The launcher dismisses a drag that short only as a fling. Under load, `input` sometimes pauses before the release, Android then reads no velocity, and the card snaps back ([research](https://github.com/cup-audio/cup/blob/research/android-swipe-from-recents-flake/docs/research/android-swipe-from-recents-flake.md)).

When Cup's task stays in `dumpsys activity recents`, the helper reads the input dispatcher's recent events (`dumpsys input`) as they were right after the swipe:

- If they show the swipe delivered, the helper swipes again, up to three swipes in all. Delivered means the release at the swipe's end, preceded only by moves on its path, back to its start when that is still queued.
- Otherwise the helper fails at once with the events it found.

[`input-queue.ts`](../src/android/input-queue.ts) reads the events, and its unit tests pin what counts as delivered. Android 17 writes each event's time with a unit, as `eventTime=378336000000ns`, where Android 16 wrote the bare nanoseconds; the reader accepts both. A drag held still before the release avoids the fling, but it dismissed the card reliably only from one narrow start on it ([research](https://github.com/cup-audio/cup/blob/research/android-swipe-from-recents-flake/docs/research/android-swipe-from-recents-flake.md)), so the helper repeats the fling instead. It finds Cup's card by its snapshot, which exists only in the recent apps screen, unlike a "Cup" label in Cup's own screen.

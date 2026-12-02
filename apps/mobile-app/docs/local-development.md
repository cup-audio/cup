# Local development

How to build, run and test the Android and iOS shells on your own Mac; the [package README](../README.md#build) holds the build commands.

The [mobile E2E tests](../../../qa/mobile-e2e/README.md) launch the debug build on their own emulator or simulator against a local test Worker; [automated and manual checks](checks.md) lists what they cover.

## Package scripts

- The package is CommonJS, because Capacitor loads `capacitor.config.ts` as CommonJS, so every command script in [`scripts/`](../scripts/) is an `.mts` file to run as an ES module.
- Any command that packs or uploads the web build empties it first through [`web-build-output.mts`](../scripts/web-build-output.mts), for the Turbo restore behaviour the [package README](../README.md#build) describes. It keeps the declaration output and its build info, so TypeScript's incremental build keeps working.
- [`android-sdk.mts`](../scripts/android-sdk.mts), exported as `@cup/mobile-app/android-sdk`, is the one SDK lookup that these scripts and the mobile E2E suite share. The scripts pass the SDK to Gradle as `ANDROID_HOME`, so no `local.properties` is needed.
- [`test-jvm.mts`](../scripts/test-jvm.mts) runs `cap update android`, not `cap sync`: it writes the Gradle projects of Capacitor's plugins, which the app's build includes, without copying the web bundle. It still needs the web bundle to exist, so the package's `turbo:test` depends on `^turbo:build`, and it creates the assets folder that only the copy would otherwise create. `turbo:test` hashes the Git-ignored `android/local.properties`, from which Gradle reads `sdk.dir`, and passes `ANDROID_HOME`, `ANDROID_SDK_ROOT` and `JAVA_HOME` through.

## Android locally

Install Android Studio with SDK platform 36 and Java 21. Set `JAVA_HOME` to a Java 21 installation; Android Studio on macOS includes one at `/Applications/Android Studio.app/Contents/jbr/Contents/Home`.

Start an Android emulator in Android Studio, or connect a device with USB debugging enabled, then deploy the debug build to it from the repository root:

```sh
pnpm --filter '@cup/mobile-app' android:run
```

The script builds the web bundle, syncs it into the Android project, installs the debug build, launches it, and fails if the app stops within five seconds of launching. It finds the SDK the way the [mobile E2E suite](../../../qa/mobile-e2e/README.md#prerequisites) does, at `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then `~/Library/Android/sdk`, and passes it to Gradle, so no `local.properties` is needed. It deploys to the only device `adb devices` lists; with several connected, set `ANDROID_SERIAL` to the one to use. The debug build talks to `https://cup.audio`; confirm the landing page renders and the app can close and reopen without a crash.

After changing native Android code, also run its JVM unit tests and Android lint. The plugin's decision logic, such as when the signed URLs expire, lives in plain Java classes without Android imports, which JUnit 4 tests in `android/app/src/test/` cover on the JVM, without Robolectric. The package's `turbo:test` runs them with `./gradlew testDebugUnitTest` through [`scripts/test-jvm.mts`](../scripts/test-jvm.mts), so the review gate runs them; it needs Java 21 and the Android SDK, which `pnpm --filter @cup/mobile-app jvm:check` checks. Set `ANDROID_HOME` when the SDK is not in Android Studio's default location:

```sh
pnpm --filter @cup/mobile-app test
cd apps/mobile-app/android
ANDROID_HOME="${ANDROID_HOME:-${HOME}/Library/Android/sdk}" ./gradlew lintDebug
```

The debug APK is written to `apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk`.

## iOS

After building, open `apps/mobile-app/ios/App/App.xcodeproj` in Xcode and choose a simulator or a device. The project uses Swift Package Manager, matching Content Relay. Both targets, `App` and `CupShare`, sign automatically with the Apple Developer team `4GQ2V3WJW8`, which owns both bundle identifiers; signing for a device or the App Store needs an Xcode account in that team.

The `App` target carries the Sign in with Apple capability in every configuration: the tracked [`App/App.entitlements`](../ios/App/App/App.entitlements), referenced by `CODE_SIGN_ENTITLEMENTS`, holds `com.apple.developer.applesignin`. `CupShare` has no entitlements. Automatic signing adds the capability to the App ID `audio.cup.app` in team `4GQ2V3WJW8`'s provisioning profiles. A developer outside that team builds for their own device by clearing the entitlement next to their own team, without changing the project:

```sh
xcodebuild -project App.xcodeproj -scheme App -destination 'generic/platform=iOS' DEVELOPMENT_TEAM=<team-id> CODE_SIGN_ENTITLEMENTS= build
```

Sign in with Apple doesn't work on such a build: Apple's sheet fails with its unknown error (1000), and Cup shows its ordinary "Apple sign-in could not be completed. Try again." Cup has no code that detects the missing entitlement. Simulator builds, the mobile E2E suite's included, keep the entitlement and need no override.

The app's `Info.plist` names it Cup in both `CFBundleDisplayName`, shown under its icon, and `CFBundleName`, which iOS shows in system prompts such as the one before the sign-in sheet; the target and its product stay named `App`. It declares `ITSAppUsesNonExemptEncryption` as false, because Cup uses only the encryption iOS provides, such as HTTPS and the Keychain, so App Store Connect asks no export compliance question for an uploaded build.

## Brand assets

Edit the canonical artwork in `tooling/brand-assets/assets/` at the repository root. Run `pnpm brand-assets:sync` to regenerate native icons, splash images, the Google Play store listing icon, and web assets, then review the generated changes. Native sync uses the checked-in brand assets without regenerating them. See [the brand asset guide](../../../tooling/brand-assets/README.md) for sources, sizing, and validation.

# Release builds

Android test builds go to Google Play through `android:release` and iOS builds to App Store Connect through [`ios:release`](#build-an-ios-release). Android test builds are signed with Cup's upload key; Play re-signs them with its app signing key before testers install them. Only the operator needs the upload key, and only to release: installs, `env:check` and the [validation gates](../../../AGENTS.md#validation-gates) succeed without it.

## Create the upload key

Run this once, on the operator's Mac, with `JAVA_HOME` set as for [Android locally](local-development.md#android-locally):

```sh
pnpm --filter '@cup/mobile-app' android:upload-key:create
```

It generates a random password, stores it in the macOS Keychain as the generic-password item with service `cup-android-upload-key` and the macOS user as account, and creates the PKCS12 keystore `apps/mobile-app/android/upload-keystore.jks` with the key `upload` (RSA 4096, valid for 10,000 days, `CN=Cup`), which uses that one password for the store and the key. It never prints the password. It prints the certificate's SHA-1 and SHA-256 fingerprints, and names the keystore file and the Keychain item. It refuses, naming what exists and changing nothing, when the keystore or the Keychain item already exists.

Right after creating the key, store the keystore file and its password as one entry in your password manager; `security find-generic-password -s cup-android-upload-key -a "$(id -un)" -w` prints the password. Losing both means asking Google for an [upload key reset](../../../docs/production-configuration.md#upload-key-reset).

Git ignores the keystore (`*.jks` in `android/.gitignore`). In a linked worktree, `pnpm install` copies it from the main checkout when the main checkout has one and the worktree doesn't, as it does for `.env.local`; the Keychain item is shared by every checkout on the Mac. The keystore path is defined once, in [env setup](../../../tooling/env-setup/src/upload-keystore.ts), which must stay free of dependencies because it runs before `pnpm install`; the release scripts import it from there.

## Build a release

On the operator's Mac, with `JAVA_HOME` set as for [Android locally](local-development.md#android-locally), build a release-signed Android App Bundle from the checked-out commit and [upload it](google-play.md#upload-to-the-internal-testing-track) to Google Play's internal testing track:

```sh
pnpm --filter '@cup/mobile-app' android:release
```

The command runs `env:check`, checks the release preconditions, empties the web app's `dist/web` and `dist/source-maps` with the same step as the [`build`](../README.md#build) command, builds the web app, syncs Capacitor for Android, runs Gradle's `bundleRelease`, runs the [bundle safety check](#bundle-safety-check), uploads the release's symbols to Sentry, and uploads the bundle to Google Play. It prints the bundle's path, `android/app/build/outputs/bundle/release/app-release.aab`, and the release name. No [validation gate](../../../AGENTS.md#validation-gates) runs; pick the one that fits the moment yourself.

With `--skip-upload`, the command stops after the bundle safety check, prints the bundle's path, the release name and the `symbols:upload` command for this build, and touches nothing in Sentry or Google Play. Run that command before uploading the bundle to a store by hand. Use it to inspect a build, or for the [first upload](google-play.md#first-upload-by-hand), which Google requires to be made by hand in the Play Console:

```sh
pnpm --filter '@cup/mobile-app' android:release --skip-upload
```

Each build's version comes from its UTC build time ([ADR 0032](../../../docs/adr/0032-derive-mobile-build-versions-from-the-utc-build-time.md)): `versionCode` is the whole minutes since `2026-01-01T00:00Z` and `versionName` the date as `YYYY.MM.DD`. The release name is `<versionName> (<7-character short SHA>)`, for example `2026.11.14 (8e5c815)`; use it as the Play release name, so that you can tell which commit a tester runs. Debug builds keep `versionCode 1` and `versionName "0.0.0"`.

Release builds are shrunk by R8, with resource shrinking and the optimizing default rules (`proguard-android-optimize.txt`) ([decision](https://github.com/cup-audio/cup/issues/437), [research](https://github.com/cup-audio/cup/blob/research/android-release-r8/docs/research/android-release-r8.md)). Measured with a throwaway upload key when R8 was turned on ([#444](https://github.com/cup-audio/cup/issues/444)), the bundle shrank from 4.51 MB to 2.57 MB and `classes.dex` from 8.9 MB to 1.16 MB; Play's download size was not measured. Cup adds no keep rules of its own: Capacitor core's rules keep every plugin class by name, including `AndroidSharePlugin`, so `proguard-rules.pro` stays empty. R8 prints warnings about invalid stack map tables in `play-services-auth`; they don't fail the build. AGP embeds the R8 mapping file in the bundle at `BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map`, so Play deobfuscates crash reports with no separate upload. Sentry has no access to the bundle, so the release build also writes the mapping file's ProGuard UUID into a `sentry-debug-meta.properties` asset, and `android:release` uploads the mapping file to Sentry under it ([upload](google-play.md#upload-to-the-internal-testing-track)). Debug builds, which the mobile E2E suite runs, are not shrunk, so only a release build on a device exercises R8.

Before Gradle starts, the command refuses, listing every failure at once and pointing here, when:

- tracked files have changes (ignored and untracked files don't count), so the release name would not describe what testers run;
- `HEAD` is on no remote-tracking branch, so the commit might become unreachable; any pushed branch, including a feature branch, is fine;
- the upload keystore `android/upload-keystore.jks` is missing;
- the Keychain item `cup-android-upload-key` is missing, or looking it up fails, such as on a locked Keychain.

The command reads the password from the Keychain, where macOS may ask to allow access, and hands it and the keystore's path to Gradle as the environment variables `CUP_UPLOAD_KEYSTORE_PASSWORD` and `CUP_UPLOAD_KEYSTORE_PATH`, and the version as the Gradle properties `cupVersionCode` and `cupVersionName`. A release task run directly, such as `./gradlew bundleRelease`, fails without any of the four and points to `android:release`, so Gradle never produces an unsigned or unversioned release bundle. Debug tasks need none of them.

Check that a bundle is signed with the upload key with `keytool -printcert -jarfile <bundle>`, whose certificate owner is `CN=Cup`, or `jarsigner -verify <bundle>`.

## Build an iOS release

On the operator's Mac, with Xcode signed in to an account of the Apple Developer team `4GQ2V3WJW8`, archive the checked-out commit and upload it to App Store Connect:

```sh
pnpm --filter '@cup/mobile-app' ios:release
```

The command runs `env:check`, refuses on tracked changes or a `HEAD` on no remote-tracking branch as `android:release` does, checks that Xcode works and, unless it skips the uploads, that the Sentry upload token does, empties and builds the web app, syncs Capacitor for iOS, and archives the `App` scheme in the Release configuration to `ios/App/build/release/Cup.xcarchive`, deleting the previous one first. It passes the [ADR 0032](../../../docs/adr/0032-derive-mobile-build-versions-from-the-utc-build-time.md) version as the build settings `MARKETING_VERSION` (the date, `YYYY.MM.DD`) and `CURRENT_PROJECT_VERSION` (the minutes since `2026-01-01T00:00Z`), which the app and the `CupShare` extension both read into their `Info.plist`, so the two always match. It then uploads the archive's symbols with `symbols:upload` and, only if that succeeds, exports and uploads the archive to App Store Connect with [`ios/ExportOptions.plist`](../ios/ExportOptions.plist), which signs it for the App Store automatically and includes the symbols. It prints the archive's path and the release name; App Store Connect has no release name, so note it in the TestFlight build's "What to Test".

With `--skip-upload`, the command stops after the archive, prints the `symbols:upload` command for it, and touches nothing in Sentry or App Store Connect; upload the archive by hand from Xcode's Organizer after running that command.

The project itself keeps `MARKETING_VERSION` `1.0` and `CURRENT_PROJECT_VERSION` `1`, which debug builds and the mobile E2E suite use. An archive made with **Product → Archive** gets those, and App Store Connect refuses it, because earlier uploads already carry higher versions. Agents run `ios:release` without `--skip-upload` only when the operator asks for an upload in the session, as for [Google Play](google-play.md).

## Bundle safety check

After `bundleRelease`, before any upload, the command checks that the bundle carries none of the [debug launch arguments'](debug-hooks.md#debug-launch-arguments) hooks and no native code ([#438](https://github.com/cup-audio/cup/issues/438)). It reads the merged release manifest Gradle writes as plain XML, `android/app/build/intermediates/packaged_manifests/release/processReleaseManifestForPackage/AndroidManifest.xml`, because the bundle holds the manifest as protobuf, and reads the bundle's zip entries in Node, with no extra tools. It refuses the bundle, listing every violation at once and pointing here, when:

- the manifest's `<application>` sets `android:debuggable="true"`;
- it sets any `android:networkSecurityConfig`, which the debug source set uses to allow plain HTTP to `localhost`;
- it sets `android:usesCleartextTraffic="true"`;
- its application class is `DebugApplication`;
- any `.dex` entry contains the class descriptor of a class in the debug source set (`android/app/src/debug/java`, one class per Java or Kotlin file, named after the file), such as the sign-in fake `FakeGoogleSignInPlugin`, the test-origin classes `TestApiOrigin` and `TestApiOriginPlugin`, or the Sentry DSN override `TestSentryDsn`;
- R8's mapping file in the bundle, `BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map`, lists one of those classes under its original name, which catches a class R8 renamed, such as `TestApiOrigin`, which no keep rule covers;
- the bundle contains any `.so` entry, so that a dependency bringing native code is noticed before Google Play's 16 KB page-size rule can block an update ([#436](https://github.com/cup-audio/cup/issues/436)).

A debug class name in any other entry doesn't count. A refused bundle stays at its path for inspection, but the command uploads nothing.

## Release script rules

- `android:release` deletes the previous bundle and merged manifest before Gradle runs, so a stale one cannot pass for this build's.
- The Gradle task `GenerateSentryDebugMetaTask` computes the ProGuard UUID as `sentry-cli proguard uuid` does: a UUIDv5 of the mapping file's bytes in the namespace that is the UUIDv5 of `guardsquare.com` in the DNS namespace. It must stay equal to `sentry-cli`'s, or Sentry cannot match the uploaded mapping file to an event.
- [`bundle-zip.mts`](../scripts/release/bundle-zip.mts) reads only what Gradle's bundles use: stored or deflated entries, no ZIP64, no encryption. It finds an entry's data through its local header's name and extra field lengths, which can differ from the central directory's.
- [`android-upload-key-create.mts`](../scripts/android-upload-key-create.mts) generates a hex password, which needs no quoting in `security -i` and has no leading dash, and passes it to `security -i` on stdin, so it never appears in a process list. It writes the keystore first and deletes it when storing the password fails, so a retry passes the existence check. It runs `keytool` with `-J-Duser.language=en`, because the fingerprint labels it parses are localized.
- [`upload-key.mts`](../scripts/release/upload-key.mts) reads exit status 44 of `security find-generic-password` as no item; any other failure, such as a locked Keychain, stops the script. Its existence check passes neither `-w` nor `-g`, so `security` never prints the password.
- A failure to abandon the Play edit only warns, since the failing step's error is the one the operator needs and an uncommitted edit expires on its own. Impersonating the uploader needs the source credentials' `cloud-platform` scope.

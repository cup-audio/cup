# Google Play internal testing

How a release bundle that [`android:release`](release.md#build-a-release) builds reaches testers through Google Play's internal testing track, and the one-time steps in the Play Console.

## Upload to the internal testing track

Without `--skip-upload`, once the bundle safety check passes, the command first uploads the release's symbols to Sentry with `symbols:upload android` ([native release](../../../docs/production-configuration.md#native-release)): R8's mapping file, under the ProGuard UUID the build embedded in its `sentry-debug-meta.properties` asset, and the source maps of the packed web bundle. It needs the Sentry upload token of the [deploy](../../../docs/production-configuration.md#deploy), and a failure stops the release before Google Play sees it. Then it uploads the bundle to Google Play's internal testing track in one Play edit ([#363](https://github.com/cup-audio/cup/issues/363)): it opens the edit, uploads the bundle, replaces the track's releases with one release of the bundle's `versionCode`, named with the release name and rolled out as `completed` to every invited tester, and commits the edit. Play applies nothing until the commit, so when any step before it fails, the command abandons the edit, reports the error, and Play stays as it was. It checks no higher `versionCode` on Play and adds no release notes; testers get the build as a normal Play update within minutes.

The upload authenticates as the uploader service account `play-publisher@cup-production.iam.gserviceaccount.com`, impersonated through the operator's application-default credentials, so no service account key exists. Sign in once with `gcloud auth application-default login`. Without those credentials, or without a working Sentry upload token (`sentry-cli info` fails), the command fails before Gradle starts. The account, its impersonation and its Play Console invitation are described in [Google Play uploads](../../../docs/production-configuration.md#google-play-uploads).

The internal testing track holds one release, so a build cut from a feature branch replaces every tester's build until a later build from `main` replaces it in turn; upload `main` again once you are done checking the branch.

Agents run `android:release` without `--skip-upload` only when the operator asks for an upload in the session, because an upload replaces every tester's build. `--skip-upload` uploads nothing, so agents may run it freely.

## First upload, by hand

Google requires the first bundle of an app to be uploaded in the Play Console; that upload enrolls the app in Play App Signing ([#356](https://github.com/cup-audio/cup/issues/356)). It is a one-time step for the operator, done for Cup on 2026-11-18 ([#447](https://github.com/cup-audio/cup/issues/447)), and needs the [Play developer account and the app record](../../../docs/production-configuration.md#google-play-developer-account-and-app-record):

1. Run `pnpm --filter '@cup/mobile-app' android:release --skip-upload` on a clean, pushed `main` commit, note the bundle's path and the release name it prints, and run the `symbols:upload` command it prints.
2. In the Play Console, open the app's internal testing track and create a release.
3. Keep Play App Signing with a Google-generated app signing key; the upload key that signed the bundle stays the upload key. On 2026-11-18 the release page didn't ask; its enhancements panel showed "Releases are signed by Google Play".
4. Upload the bundle, name the release with the printed release name, `<versionName> (<short SHA>)`, and roll it out. The app may still be in Draft. If Play asks for App content declarations, fill in only what blocks the internal release; on 2026-11-18 it asked for none.
5. Copy every app signing SHA-1 from the Play app signing page into a new Android OAuth client each, as [Android OAuth clients](../../../docs/production-configuration.md#android-oauth-clients) describes, so that Play-installed builds can sign in with Google. A hybrid key listed under **Previous app signing keys** shows no SHA-1: download its certificates and read each one's with `openssl x509 -inform DER -in <certificate>.der -noout -fingerprint -sha1`.
6. Open the opt-in link from the track's **Testers** tab on the test device and accept. While the Play Store app still answers "Item not found" for a new app, as it did on 2026-11-18, install it from `https://play.google.com/store/apps/details?id=audio.cup.app` in a desktop browser signed in with the same account, which offers the device.

Every later upload is `android:release` without `--skip-upload`.

## Store listing icon

Google Play shows a default icon until the store listing has one. `store-assets/google-play/app-icon-512.png` is that icon, generated from the [brand assets](local-development.md#brand-assets) with the same white square and padding as the Android launcher and iOS app icons. Play asks for a 512 × 512, 32-bit PNG with alpha of at most 1024 KB, and adds the rounded corners and drop shadow itself, so the file is a full square without them ([icon design specifications](https://developer.android.com/distribute/google-play/resources/icon-design-specifications), [preview assets](https://support.google.com/googleplay/android-developer/answer/9866151), checked 2026-11-18). No build reads it; upload it by hand in the Play Console under **Grow users** → **Store presence** → **Main store listing**, in the **Graphics** section, as the **App icon**. The rest of the store listing belongs to [CUP-46](https://linear.app/cup-audio/issue/CUP-46/publish-the-android-app-to-google-play).

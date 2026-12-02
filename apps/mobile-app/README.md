# Mobile app

Capacitor shells for Android and iOS, based on Content Relay's `apps/mobile-app`. Both package Cup from the shared web app in `apps/web-app/dist/web`. Both use the identifier `audio.cup.app`; the iOS Share Extension uses `audio.cup.app.share`.

## Guides

- [Local development](docs/local-development.md): package scripts, running the shells on Android and iOS, JVM unit tests and lint, and brand assets
- [Debug hooks](docs/debug-hooks.md): the debug launch arguments the mobile E2E suite uses, and the rules that keep them out of release builds
- [Platform integration](docs/platform-integration.md): native plugins, Apple sign-in on Android, iOS sign-in, the safe area, links and sharing, backend access and the iOS Share Extension
- [Release builds](docs/release.md): the upload key, building a release bundle, the bundle safety check and the release script's rules
- [Google Play internal testing](docs/google-play.md): uploading to the internal testing track, the first upload by hand and the store listing icon
- [Sentry](docs/telemetry.md): Sentry in the shells, its Android and iOS setup, and the crash reports switch
- [WebView process loss](docs/webview-process-loss.md): how each shell brings the page back after its WebView process is lost, and the manual iOS check
- [Playback](docs/playback.md): the Android app's native Media3 player and its rules
- [Automated and manual checks](docs/checks.md): what the mobile E2E tests cover and what stays manual on physical devices

## Build

From the repository root:

```sh
pnpm --filter '@cup/mobile-app' build
```

This first empties the web app's served build and its source maps, `dist/web` and `dist/source-maps`, because Turbo restores a cached build over a folder's old files without removing them, so a native project and its Sentry upload would otherwise carry every earlier build's files. It then runs the cached shared web build and Capacitor configuration check, and syncs web assets into both native projects. Sync runs outside Turbo and always executes, even when both build tasks hit the cache.

The repository-wide `pnpm build` and every [validation gate](../../AGENTS.md#validation-gates) run `turbo:build` without syncing native projects. Use the mobile package's `build` command above before building or installing a native app.

To sync an already built web bundle:

```sh
pnpm --filter '@cup/mobile-app' native:sync
```

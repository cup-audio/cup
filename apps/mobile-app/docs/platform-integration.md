# Platform integration

How the shells fit Cup into each platform: native plugins, sign-in on Android and iOS, the safe area, links and sharing, backend access and the iOS Share Extension.

## Native plugins

- Cup's own plugins, `AndroidShare`, `CrashReporting`, `WebViewProcessLoss`, `CupMediaPlayback`, `WebAuthentication` and, on iOS, `AppleSignIn`, are not npm packages, so Capacitor does not find them: [`MainActivity`](../android/app/src/main/java/audio/cup/app/MainActivity.java) and `MainViewController`'s `capacitorDidLoad` register them by hand.
- The iOS app links only the npm plugins that `ios.includePlugins` in [`capacitor.config.ts`](../capacitor.config.ts) lists, which keeps the Google sign-in SDK out of it. A plugin the iOS app needs must be listed there, or `cap sync` leaves it out.
- A share or link that cold-starts Cup waits until the web app listens: the Android share plugin notifies with Capacitor's retain flag, and on iOS Capacitor's `SceneDelegateProxy` delivers a cold start's URL once the bridge has loaded its plugins.
- `WebAuthenticationPlugin` holds the running `ASWebAuthenticationSession`, because the session ends when nothing holds it.

## Android sign-in with Apple

Google sign-in stays on Credential Manager; Apple runs Supabase's web flow in a browser tab through Cup's own [`WebAuthenticationPlugin`](../android/app/src/main/java/audio/cup/app/WebAuthenticationPlugin.java), registered in `MainActivity` and named like the iOS plugin ([authentication](../../../docs/architecture/authentication.md#sign-in-and-account-provisioning)). Its `authenticate({ url, sessionStorage, ephemeral })` opens a Custom Tab (androidx.browser) in the default browser, in ephemeral mode when `ephemeral` is true, as for the fresh sign-in that confirms an account deletion (a browser without ephemeral tabs ignores the request), and resolves with the `audio.cup.app://auth/callback` URL Supabase redirects to, or rejects with `CANCELED` when a new sign-in replaces the waiting one, `FAILED` when no tab could open, or `INVALID_URL`. Like the iOS plugin it opens only HTTPS URLs, and in a debuggable build also `http://localhost`, the mobile E2E suite's fake auth provider. The Custom Tab returns through a `VIEW` intent filter on `MainActivity` for exactly that callback URL; `AndroidSharePlugin` reads only `SEND` intents, so share intake never sees it. A Custom Tab never reports that the person closed it, so the web adapter treats Cup returning to the foreground without a callback within 3 seconds as a cancellation. A callback that arrives while no call waits, such as the callback starting Cup after Android killed it, or arriving after Android recreated Cup's activity while the tab was open, waits in the plugin until the web adapter collects it with `takePendingCallback()`, which it does while the account session starts and again whenever the plugin's `pendingCallback` event, retained until a listener is added, says it kept another one, together with the `sessionStorage` snapshot the adapter passed to `authenticate`, which the plugin keeps in the SharedPreferences file `audio.cup.app.web_authentication` only until the sign-in settles or the callback is collected. The plugin finds Chrome through the `CustomTabsService` query in the manifest; without that `<queries>` entry, Android 11 and later hide every browser from `CustomTabsClient`, and the plugin could not pin the tab to the default browser.

The plugin opens only Custom Tabs, never Chrome's Auth Tab (Chrome 137 and later), decided on 2026-11-24 ([#526](https://github.com/cup-audio/cup/issues/526)), so that the path the mobile E2E suite tests is the path production uses. The emulator the suite used then, Android 16 with Chrome 133, could run only the Custom Tab, so with an Auth Tab most real devices would have taken a path no test ran. The emulator now runs Android 17 with WebView 145 ([prerequisites](../../../qa/mobile-e2e/README.md#prerequisites)), but an Auth Tab would still need the Custom Tab as the fallback for browsers without one, a second path. Cup accepts what the Auth Tab would have improved:

- A cancellation is inferred from the 3-second grace period above, never reported by the tab.
- The callback arrives through a custom-scheme `VIEW` intent, which another app could also register; PKCE keeps an intercepted code useless, because only Cup holds the verifier.
- Ephemeral mode depends on the browser: a browser without ephemeral Custom Tabs opens an ordinary one, and Apple may then skip asking for the Apple Account.

## iOS sign-in

The iOS app signs in with Google through Supabase's OAuth flow in an `ASWebAuthenticationSession`, a system browser sheet over Cup, not natively as on Android ([ADR 0019](../../../docs/adr/0019-sign-in-on-ios-through-supabase-oauth-in-a-system-browser-sheet.md)). The app's own [`WebAuthenticationPlugin`](../ios/App/App/WebAuthenticationPlugin.swift), registered in `MainViewController`, opens the authorization URL and returns the `audio.cup.app://auth/callback` URL the sheet ends at; the web app exchanges its code. Before the sheet opens, iOS asks whether Cup may use the auth provider's site to sign in. The plugin opens only HTTPS URLs; a debug build also opens `http://localhost`, the mobile E2E suite's fake auth provider. The Capacitor configuration leaves the Google sign-in plugin out of the iOS app.

Sign in with Apple uses Apple's native sheet instead. The app's own [`AppleSignInPlugin`](../ios/App/App/AppleSignInPlugin.swift), registered in `MainViewController` under the JavaScript name `AppleSignIn`, runs `ASAuthorizationAppleIDProvider` with the email and full-name scopes and the hashed nonce the web app passes, and returns Apple's `identityToken` and `authorizationCode`, plus `givenName` and `familyName` when Apple returns them, which it does only on the first authorization (since 2026-11-24, [#519](https://github.com/cup-audio/cup/issues/519)). It rejects with `CANCELED` when the person closes the sheet, `IN_PROGRESS` while another request runs, and `FAILED` otherwise. The web app exchanges the identity token with Supabase, stores a returned name on the Supabase user for the avatar's initials, and keeps the authorization code in memory, for the Worker to exchange and revoke when the sign-in confirms a deletion or lands in an account scheduled for deletion ([authentication](../../../docs/architecture/authentication.md#sign-in-and-account-provisioning)). It needs the [entitlement](local-development.md#ios).

## Safe area

Cup's WebView fills the whole screen on iOS, under the status bar and the notch. The web app declares `viewport-fit=cover`, so `env(safe-area-inset-*)` reports those areas, and the shell layout pads its content by them. A fixed backdrop in the page's background covers the status bar on every screen, so content scrolled up to it does not show through, and the sticky header extends its background up under the status bar.

## Links and sharing

The apps intentionally don't support trial links ([ADR 0017](../../../docs/adr/0017-keep-trial-links-out-of-the-mobile-apps.md)). Neither app claims web links, so tapping a link to `cup.audio`, such as a trial link, opens the browser, and share intake ignores URLs on Cup's hostnames. Every link that leaves Cup's origin, such as a narration document link opened through its popover or **Open original page**, opens in the system browser through Capacitor's default handling, not in Cup's WebView; the [mobile E2E suite](../../../qa/mobile-e2e/docs/sign-in-and-shell.md#external-links) checks it on both platforms.

The Android app accepts shared plain text containing an HTTP or HTTPS URL, fills a conversion form with it and submits that form right away. A signed-in account gets the Add dialog over Recents (`/recent/add`), which starts the conversion and closes, so the new track appears on Recents. Signed out, the URL fills the landing page's start form, whose submission asks the listener to sign in and starts the conversion once they have. A share that arrives while a start is still pending or rate-limited waits until the form can submit again.

## Backend access and grant sessions

Mobile API requests use ordinary `fetch` calls patched by `CapacitorHttp` to use native networking. The backend origin is `https://cup.audio`, except in a debug build launched with a [test origin](debug-hooks.md#debug-launch-arguments). Browser requests continue using the browser's same-origin fetch.

The browser exchanges trial credentials for persistent Secure, HttpOnly cookies. The apps open no trials ([ADR 0017](../../../docs/adr/0017-keep-trial-links-out-of-the-mobile-apps.md)), so their private account requests rely on the signed-in user's bearer token; Capacitor's native cookie manager still stores any server-issued cookies and sends them on later requests. The `CapacitorCookies` document.cookie patch (<https://capacitorjs.com/docs/apis/cookies>) is not enabled.

Native mutations omit Origin and must include the existing custom request header and JSON content type. Browser mutations must have a matching Origin; cross-site Fetch Metadata is rejected. No cross-origin browser CORS access is enabled. The mobile suite's [native networking test](../../../qa/mobile-e2e/docs/sign-in-and-shell.md#native-networking) checks the native mutation on both platforms.

Capacitor's native HTTP response headers can expose Set-Cookie to JavaScript, so HttpOnly does not provide the same isolation as browser networking.

## iOS Share Extension

The iOS app bundles `CupShare.appex`, displayed as **Cup** in Safari and Chrome's Share Sheets. Share a web page, a web URL or text containing an HTTP(S) URL and choose **Cup**: the extension reads the first HTTP(S) URL from the share, whether the sharing app hands it over as a URL, as a URL's data or as text, and opens the main app with it on its own, which starts converting the URL. Sharing takes no tap after **Cup**.

The handoff uses `audio.cup.app://share?url=<encoded-url>`, the app's only URL scheme. The URL fills and submits a conversion form as on [Android](#links-and-sharing), and Cup links are ignored there too; a URL still pending in memory is discarded when the app closes.

The app uses the UIScene lifecycle, which iOS 27 requires: an app built with the iOS 27 SDK that keeps the app-delegate lifecycle stops at launch. [`SceneDelegate`](../ios/App/App/SceneDelegate.swift) receives incoming URLs, both at a cold start and while Cup runs, and hands them to Capacitor's `SceneDelegateProxy`, which passes them on to the App plugin's `appUrlOpen` event and launch URL.

The extension uses the same responder-chain URL-opening approach as Chromium, calling `openURL:options:completionHandler:` dynamically. Apple does not support this handoff from Share Extensions; test it after iOS updates. A failed handoff stays in the extension with an error, and its **Open in Cup** button retries it; **Cancel** closes the sheet, such as after a share that held no HTTP(S) URL. The extension does not start conversions or access session cookies.

The [mobile E2E tests](../../../qa/mobile-e2e/docs/sharing.md#share-intake-ios) cover what the app does with a share link once it arrives, and a share from Safari through the real Share Sheet and this extension on a simulator; sharing from Chrome and the handoff on a physical iPhone stay [manual](checks.md).

Build the App scheme; it builds, signs, and embeds the extension. A developer outside the project's signing team passes their own `DEVELOPMENT_TEAM` to `xcodebuild` instead of changing the project. Both bundle identifiers need provisioning: `audio.cup.app` and `audio.cup.app.share`. If Cup is hidden in the Share Sheet, look under More in its app row.

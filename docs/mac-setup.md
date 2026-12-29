# Set up a Mac

Everything a new Mac needs, in order, to develop Cup and run every [validation gate](../AGENTS.md#validation-gates). The steps link to the pages that hold the details. A Mac mini M4 with 16 GB went through these steps on 2026-12-06 and 2026-12-07 and then passed the deploy gate on `main` with nothing replayed from the cache.

Each step says what needs it: **develop** (the apps and their tests), **gates** (the review, merge and deploy gates), or **operate** (deploys, releases, Terraform and the operator CLI, done by the operator only).

## Install the tools

1. **pnpm** (develop). Install it with `curl -fsSL https://get.pnpm.io/install.sh | sh -`. No other Node or npm is needed: pnpm downloads the Node that `devEngines.runtime` in the root [`package.json`](../package.json) names, and the mobile E2E suite pins its own npm for Appium ([suite runs](../qa/mobile-e2e/docs/running.md#one-time-setup)).
2. **Homebrew packages**: `uv` (gates: zizmor runs through `uvx`), `gh` (gates and pull requests), `hashicorp/tap/terraform` (operate: Terraform 1.10 or newer, below 2.0, [Terraform guide](../terraform/README.md#local-use)), `cloudflared` (operate: [operator CLI](../apps/operator-cli/README.md)) and the cask `gcloud-cli` (operate: Terraform and [Google Play uploads](../apps/mobile-app/docs/google-play.md)). Optional: Tailscale, to [test on a phone](local-development.md#test-on-a-phone-over-tailscale).
3. **Docker Desktop** (develop and gates), the cask `docker-desktop`. In its settings, set the memory limit under Resources to 4 GB ([ADR 0116](adr/0116-fit-every-gate-into-a-16-gb-mac-with-a-4-gb-docker-vm.md)) and turn on host networking under Resources > Network: the [Playwright Server](../.patricktree-stack/tooling/config-playwright/README.md#shared-playwright-server-container) runs with `--network host`, and without the setting Docker Desktop keeps such a container on its VM's network, out of the Mac's reach. Apply and restart Docker Desktop.
4. **Android Studio** (develop and gates), the cask `android-studio`, with the SDK packages and system image the [mobile E2E prerequisites](../qa/mobile-e2e/README.md#prerequisites) list, and Java 21. Set `JAVA_HOME` to a JDK 21, such as Homebrew's `openjdk@21` or Android Studio's bundled one, and `ANDROID_HOME` to `~/Library/Android/sdk` in your shell profile. `pnpm --filter @cup/mobile-app jvm:check` checks both.
5. **Xcode** (develop and gates) from the App Store, with the iOS simulator runtime that matches its SDK ([mobile E2E prerequisites](../qa/mobile-e2e/README.md#prerequisites)).

## Prepare the checkout

1. Sign in to GitHub with `gh auth login`, then run `gh auth setup-git` so that git pushes over HTTPS with the same login, and set `git config --global user.name` and `user.email`. Install the pull request artifacts extension with `gh extension install github/gh-pr-artifact` (develop: [visual evidence](agents/pull-request-artifacts.md#visual-evidence)).
2. Clone `cup-audio/cup`, then initialize the submodule, install, and create the env files with the Cloudflare credentials as [Set up a checkout](checkout-setup.md) describes.

## Copy from the operator's Mac

- **The debug keystore** (develop), `~/.android/debug.keystore`. Google sign-in in an Android debug build works only for the certificate that has an Android OAuth client ([production configuration](production-configuration.md#android-oauth-clients)), so copy the operator's keystore before the first Android build, which otherwise creates a new one whose certificate has no client.
- **The upload key** (operate: Android releases only), the keystore file `apps/mobile-app/android/upload-keystore.jks` and its password as the Keychain item `cup-android-upload-key`, from the password manager entry the [release guide](../apps/mobile-app/docs/release.md) describes. Store the password with `security add-generic-password -s cup-android-upload-key -a "$(id -un)" -w`, which asks for it.

## Sign in for operating

Only the operator needs these, each once per Mac:

- `wrangler login` and the Sentry CLI login, for [deploying the Worker](production-configuration.md#deploy)
- `gcloud auth application-default login`, for Terraform and Google Play uploads
- the Cloudflare Access login for the [operator CLI](../apps/operator-cli/README.md#authenticate-the-cli), which `cloudflared` opens in the browser when it has no valid session

## Check the Mac

Run `pnpm gate:deploy` in the main checkout on `main`. It checks its prerequisites before its first step and names what is missing. The first mobile E2E runs take several minutes longer, because they install the Appium drivers, create the emulator and build WebDriverAgent ([suite runs](../qa/mobile-e2e/docs/running.md#one-time-setup)).

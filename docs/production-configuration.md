# Production configuration

Use this guide to supply the production Worker's configuration and the provider settings that Terraform does not manage, to find those it does, and to deploy. The [authentication](architecture/authentication.md) and [account deletion](architecture/account-deletion.md) pages explain the behavior this configuration enables. The [Terraform guide](../terraform/README.md) covers infrastructure state, the Supabase project, Supabase's Google and Apple providers, the Resend domain's settings and DNS records, and the Cloudflare R2 bucket, DNS records, operator Access application and AI Gateway, the Google Play uploader service account, Supabase's [Apple client secret](#apple-client-secret-rotation) and the identity of the workflow that rotates it, and [Sentry](../terraform/README.md#sentry)'s projects, keys, inbound filters, spike protection, privacy settings, alerts and monitors. Sentry's personal notification settings are the one Sentry setting set by hand ([personal notifications](../terraform/README.md#personal-notifications)). Sign in with Apple is being built ([spec #519](https://github.com/cup-audio/cup/issues/519)): the web flow, native iOS sign-in with its [entitlement](../apps/mobile-app/docs/local-development.md#ios), Supabase's Apple provider, the client secret rotation and the Apple revocation on account deletion from the web exist in this checkout, while Android Apple sign-in and the revocation of a native iOS sign-in's credential are planned.

## Worker configuration

The [Worker configuration](../apps/cloudflare-worker/wrangler.jsonc) declares plain variables, including rate limits and the Supabase URL, and lists the required secrets. A [configuration test](../apps/cloudflare-worker/test/wrangler-config.test.ts) pins its custom domains, compatibility and asset settings, Durable Object and Workflow bindings, Durable Object migrations, required secrets, Sentry DSN and telemetry tunnel allowlist, and observability settings, so changing them means updating that test deliberately. Cloudflare Workers Observability is off (invocation logs, Workers Logs, traces and Issues), and no source maps are uploaded to Cloudflare: the Worker reports to Sentry instead ([observability](architecture/observability.md), [ADR 0030](adr/0030-observe-production-with-sentrys-own-sdks-and-turn-cloudflares-observability-off.md)). `SENTRY_DSN` is a plain variable holding the public `cup-worker` DSN, and the `CF_VERSION_METADATA` binding gives every event its release. `SENTRY_TUNNEL_DSNS` is a plain variable listing, comma-separated, the DSNs the [telemetry tunnel](architecture/observability-clients.md#telemetry-tunnel) forwards to: exactly the public `cup-app` DSN; Sentry's projects and keys are managed in the [Terraform guide's Sentry section](../terraform/README.md#sentry). The API server's [environment contract](../libs/api-server/src/api-server-environment.ts) defines every value it reads. Supply secrets with Wrangler; they never belong in committed files or browser configuration.

| Secret                     | Purpose                                                                                                                                                                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_PUBLISHABLE_KEY` | Browser SDK configuration; intentionally public                                                                                                                                                                                                                                   |
| `SUPABASE_SECRET_KEY`      | Server-only identity administration and deletion                                                                                                                                                                                                                                  |
| `GOOGLE_WEB_CLIENT_ID`     | Web OAuth client and native Android ID-token audience                                                                                                                                                                                                                             |
| `RESEND_API_KEY`           | Sending-only transactional email access                                                                                                                                                                                                                                           |
| `CLOUDFLARE_API_KEY`       | AI Gateway access for narration content selection                                                                                                                                                                                                                                 |
| `SOURCE_PAGE_COOKIES_JSON` | Cookies sent when visiting source pages                                                                                                                                                                                                                                           |
| `MEDIA_URL_SIGNING_KEY`    | Signs [signed media URLs](architecture/authentication.md#signed-media-url) and [signed position URLs](architecture/authentication.md#signed-position-url); a random value of at least 32 bytes, such as `openssl rand -base64 32`. Rotating it invalidates every outstanding URL. |
| `APPLE_SIGN_IN_KEY`        | The Sign in with Apple key `6Y358M9M9A` as the PEM of its `.p8` file; the Worker signs a short-lived client secret with it for each call to Apple when it [revokes an Apple sign-in on account deletion](architecture/account-deletion.md#confirmation-and-recovery)              |

`APPLE_WEB_CLIENT_ID` is a plain variable holding Apple's Services ID `audio.cup.app.web`; when it is set, the public auth configuration advertises Apple sign-in and the web app offers "Continue with Apple". Local development leaves it empty. The Worker validates and revokes a web sign-in's Apple refresh token as that Services ID. The plain variable `APPLE_NATIVE_CLIENT_ID` holds the App ID `audio.cup.app`, as which the Worker exchanges the iOS sheet's authorization code and revokes the refresh token it returns. The plain variables `APPLE_KEY_ID` (`6Y358M9M9A`) and `APPLE_TEAM_ID` (`4GQ2V3WJW8`) complete what the Worker's Apple client secrets name, and `APPLE_ORIGIN` is Apple's origin `https://appleid.apple.com`, which only the [test Worker](../qa/test-worker/README.md) overrides to reach its fake Apple. Before the first deploy that carries the Apple revocation, put the `.p8` key into the Worker with `pnpm --filter @cup/cloudflare-worker exec wrangler secret put APPLE_SIGN_IN_KEY`; the configuration lists it as required.

The Worker's Resend key is sending-only; Terraform uses a separate management key.

## Identity providers

Use Supabase project `evwjipxgacwotgbmqtla` exclusively. Terraform configures its Google and Apple providers, JWT lifetime, and redirect settings in the [Supabase configuration](../terraform/production/supabase.tf); see the [Google sign-in configuration](../terraform/README.md#google-sign-in-configuration) and the [Apple sign-in configuration](../terraform/README.md#apple-sign-in-configuration). Configure ES256 JWT signing, which Terraform does not manage. Keep Google client secrets in Supabase and Terraform.

### Google Auth Platform branding

The Google sign-in consent screen is configured by hand on the Branding page of the Google Auth Platform in the `cup-production` Google Cloud project; Terraform does not manage it. Its developer contact email, where Google sends notices about the project, is `gcp@cup.audio`, which [Email Routing](#email) forwards to the operator. Its user support email, which users see on the consent screen, accepts only the signed-in Google account's own address or a Google Group that account manages ([Google's rule](https://support.google.com/cloud/answer/15549049)), so it is the Google Group `support@cup.audio` in [Cloud Identity](#cloud-identity), picked while signed in as the group's owner `admin@cup.audio`. Being the Cloud Identity administrator is not enough: the dropdown listed the group only once `admin@cup.audio` was a member of it with the Owner role. Save later Branding changes as `admin@cup.audio` too: whether a save by the operator's personal account keeps a group that account does not manage is untested ([research](https://github.com/cup-audio/cup/blob/research/cloud-identity-support-group/docs/research/cloud-identity-support-group.md)).

### Cloud Identity

`cup.audio` is a Cloud Identity Free domain, which gives it Google accounts and Google Groups without Gmail; mail to every `cup.audio` address still goes to Cloudflare [Email Routing](#email). Its only account is the administrator `admin@cup.audio`, used for admin tasks only, with 2-Step Verification by security key, the operator's private address as recovery email, and its password and backup codes in the operator's password manager. Its only group is `support@cup.audio`, with `admin@cup.audio` as a member with the Owner role, with posting, viewing and joining restricted to the group's owners and no external members; it exists for the Branding page and receives no mail. `admin@cup.audio` has the Writer role on `cup-production`, the basic role that replaced the legacy Editor. The [research note](https://github.com/cup-audio/cup/blob/research/cloud-identity-support-group/docs/research/cloud-identity-support-group.md) records Google's sources and the open questions.

The first time a `cup.audio` account uses the Google Cloud console, Google creates an Organization resource for `cup.audio`, with that account as Organization Administrator and Google's default security policies for new organizations. `cup-production` stays under "No organization"; moving it into the Organization is a separate decision.

As of 2026-11-22 this is set up, and the consent screen's user support email is `support@cup.audio` ([CUP-35](https://linear.app/cup-audio/issue/CUP-35/change-the-google-oauth-support-email-to-supportcupaudio-before-launch)); the domain verification record is `cloudflare_dns_record.cup_audio_google_site_verification`. The setup, for a rebuild:

1. Apply Terraform so that `admin@cup.audio` forwards to the operator.
2. Sign up for [Cloud Identity Free](https://workspace.google.com/gcpidentity/signup?sku=identitybasic) with the operator's private address as the current work email, `cup.audio` as the domain and `admin@cup.audio` as the administrator username, and secure the account as above.
3. In the Admin console under Account, Domains, start the domain verification and copy the `google-site-verification=…` value; decline Google's offer to add the record by signing in to Cloudflare, since Terraform owns the zone. Add it as a TXT record on `cup.audio` in the [Cloudflare configuration](../terraform/production/cloudflare.tf), apply, and verify; Google may take up to 72 hours to see it. Keep the record after verification.
4. Check the Admin console's users and transfer tool for unmanaged accounts with `cup.audio` addresses; none is expected, and one named `support@cup.audio` would block the group.
5. Create the group `support@cup.audio` under Directory, Groups, with the settings above, and check under its members that `admin@cup.audio` is listed with the Owner role; in the first setup it was not added automatically.
6. Grant `admin@cup.audio` Writer on `cup-production`, sign in to the Google Cloud console as `admin@cup.audio`, and pick `support@cup.audio` as the user support email on the [Branding page](#google-auth-platform-branding).

### Android OAuth clients

Native Google sign-in on Android needs an Android OAuth client for package `audio.cup.app` and the SHA-1 of the certificate that signed the installed app; a client registered for the former package `com.cup_audio.app` does not match. A client takes one SHA-1, so each certificate gets its own client, all in `cup-production` next to the web client ([#357](https://github.com/cup-audio/cup/issues/357), [research](https://github.com/cup-audio/cup/blob/research/release-google-sign-in/docs/research/release-google-sign-in.md)). The app passes only the web client's ID, so the Worker, Supabase and Terraform never see the Android clients' IDs, and an Android client's downloadable JSON, which holds no secret, is not needed. Terraform cannot manage OAuth clients ([#357](https://github.com/cup-audio/cup/issues/357)), so create, rename and delete them in the Google Cloud console. Fingerprints are not secret.

| Display name                                                  | Certificate                                                                  | SHA-1                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `Android audio.cup.app – Play app signing key`                | Play's app signing key, in use (RSA)                                         | `04:3B:D3:C8:A3:95:C8:F2:B1:B2:B9:C7:55:69:1D:0D:55:5E:15:36` |
| `Android audio.cup.app – Play hybrid signing key (classical)` | Classical part (RSA) of Play's quantum-ready hybrid app signing key          | `B7:83:B3:AF:34:0D:EE:16:50:48:4B:F9:86:C9:63:60:1F:06:DF:52` |
| `Android audio.cup.app – Play hybrid signing key (ML-DSA)`    | Post-quantum part (ML-DSA-65) of Play's quantum-ready hybrid app signing key | `74:E1:C1:CE:99:DE:56:EA:76:3E:9E:B8:36:2C:A3:B5:CC:EA:17:52` |
| `Android audio.cup.app – debug keystore (operator's Mac)`     | The operator Mac's `~/.android/debug.keystore`                               | `A3:38:65:6D:37:74:87:30:B2:1F:17:29:F5:F4:27:08:91:BE:4B:90` |

Builds installed from Google Play carry Play's app signing certificate, not the upload key's, so Cup keeps no client for the upload key and checks sign-in on Play-installed builds ([#366](https://github.com/cup-audio/cup/issues/366)).

- **Play's certificates.** The [first manual upload](../apps/mobile-app/docs/google-play.md#first-upload-by-hand) on 2026-11-18 enrolled Play App Signing with hybrid signing: the Play app signing page shows the key in use, and lists a quantum-ready hybrid key under **Previous app signing keys** with a classical and an ML-DSA certificate. Which of them Play services checks at sign-in is unconfirmed, so each has a client, created on 2026-11-18; Google sign-in on a Play-installed build passed the same day ([#447](https://github.com/cup-audio/cup/issues/447)).
- **Names.** Each client's display name is `Android audio.cup.app – <certificate>`. The debug-keystore client was created as `cup` and renamed in [#447](https://github.com/cup-audio/cup/issues/447); renaming keeps its client ID and fingerprint. The web client keeps its name `cup`.

- **Adding a client.** To let a build signed with another certificate sign in, such as a locally installed release build or a debug build from another machine, create an Android client for `audio.cup.app` with that certificate's SHA-1, name it `Android audio.cup.app – <certificate>`, and add a row here. `pnpm --filter '@cup/mobile-app' android:upload-key:create` printed the upload key's SHA-1, which `keytool -list -v -keystore apps/mobile-app/android/upload-keystore.jks -alias upload` prints again and the Play app signing page also lists. `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android` prints a machine's debug keystore SHA-1.
- **Unused clients.** Google deletes an OAuth client unused for six months, emailing 30 days before; a deleted client can be restored for 30 days. A client for a certificate that never signs an installed app, such as an app signing key that no device matches, may lapse this way, which is harmless. The hybrid key's two clients may stay unused until a device checks that key; if Google deletes one, restore it, or recreate it from its row.
- **Delay.** A new or changed client can take minutes to hours to apply.
- **Diagnosis.** When no client matches the installed certificate, the account picker opens but sign-in fails once an account is picked: Cup shows "Google sign-in could not be completed. Try again." and logcat shows `[16] Account reauth failed`. Add the missing fingerprint.

## Email

Deletion notices go to the Resend API at the `RESEND_BASE_URL` variable, `https://api.resend.com`, from the Resend domain described in the [Terraform guide](../terraform/README.md#resend-domain). Inspect notification outcomes with the [operator CLI](../apps/operator-cli/README.md#list-account-deletions); provider acceptance is not proof of inbox delivery.

`support@cup.audio`, the Google Play developer email, `github@cup.audio`, the contact email of the `cup-audio` GitHub organization, `gcp@cup.audio`, the developer contact email of the [Google Auth Platform](#google-auth-platform-branding), and `admin@cup.audio`, the [Cloud Identity](#cloud-identity) administrator, are received by Cloudflare Email Routing and forwarded to the operator's private address, as the [Terraform guide](../terraform/README.md#support-mail) describes. No other `cup.audio` address receives mail.

## Google Play developer account and app record

Cup's Android app is distributed through the Google Play developer account `Cup Audio`, a personal account owned by the Google account behind Cup's Google Cloud project, with `support@cup.audio` as its developer email. Test builds reach testers through the internal testing track only; the store listing and a production release belong to [CUP-46](https://linear.app/cup-audio/issue/CUP-46/publish-the-android-app-to-google-play). Its app icon is already generated from the brand assets ([store listing icon](../apps/mobile-app/docs/google-play.md#store-listing-icon)).

- **Account.** Identity verification finished on 2026-11-17, about a day after registration ([#364](https://github.com/cup-audio/cup/issues/364)).
- **App record.** A free app named Cup, created on 2026-11-18 ([#365](https://github.com/cup-audio/cup/issues/365)). The first upload fixed its package name `audio.cup.app` ([#447](https://github.com/cup-audio/cup/issues/447)).
- **Automatic protection.** Turned off when the app was created, so that testers run exactly the code the [bundle safety check](../apps/mobile-app/docs/release.md#bundle-safety-check) vetted and the R8 mapping in Sentry describes ([#365](https://github.com/cup-audio/cup/issues/365)). It can be turned on under App integrity with [CUP-46](https://linear.app/cup-audio/issue/CUP-46/publish-the-android-app-to-google-play).
- **Testers.** The internal testing track's testers come from an email list; its opt-in link is on the track's **Testers** tab once a release exists ([#365](https://github.com/cup-audio/cup/issues/365)).
- **App content declarations.** None blocked the first internal release on 2026-11-18 ([#447](https://github.com/cup-audio/cup/issues/447)).
- **Temporary name.** Until a store listing has been reviewed, testers see the name `audio.cup.app (unreviewed)` and a default icon, as on 2026-11-18 ([#447](https://github.com/cup-audio/cup/issues/447)).

## Upload key

Google Play accepts only bundles signed with the app's upload key, and re-signs them with the app signing key that Google generates and keeps when the [first manual upload](../apps/mobile-app/docs/google-play.md#first-upload-by-hand) enrolls the app in Play App Signing. The upload key is a keystore on the operator's Mac, `apps/mobile-app/android/upload-keystore.jks`, whose password is in the macOS Keychain, with a backup of both in the operator's password manager; the mobile app README describes [creating it](../apps/mobile-app/docs/release.md#create-the-upload-key).

### Upload key reset

When the upload key is lost or compromised, Google can replace it; the app signing key, and with it every installed app, stays the same. Configuring Play App Signing needs admin permission in the Play Console, and Google states no turnaround for a reset.

1. Remove what is left of the old key, because the create command refuses while either part exists: the keystore file, and the Keychain item, with `security delete-generic-password -s cup-android-upload-key -a "$(id -un)"`.
2. Create a new key with `pnpm --filter '@cup/mobile-app' android:upload-key:create`, and back it up as the command says.
3. Export its certificate with `keytool -export -rfc -keystore apps/mobile-app/android/upload-keystore.jks -alias upload -file upload_certificate.pem`, entering the password that `security find-generic-password -s cup-android-upload-key -a "$(id -un)" -w` prints.
4. On the Play app signing page (**Protected with Play** → **Play Store protection** → **Manage Play app signing**), choose **Request upload key reset**, give the reason, and upload `upload_certificate.pem`.
5. Re-register any [Android OAuth client](#android-oauth-clients) made for the old upload certificate with the new certificate's SHA-1. Cup keeps none by default.

## Google Play uploads

Scripted uploads of Android test builds authenticate as the uploader service account `play-publisher@cup-production.iam.gserviceaccount.com`, which Terraform creates without keys, as the [Terraform guide](../terraform/README.md#google-play-uploader) describes. The release command impersonates it through the operator's application-default credentials (`gcloud auth application-default login`); no JSON key exists to store, back up or rotate. Google Play accepts the impersonated tokens: the first scripted upload succeeded on 2026-11-18 ([#448](https://github.com/cup-audio/cup/issues/448)). It bills minting the account's tokens to `cup-production`, whatever quota project the operator's application-default credentials name: on 2026-11-18 the first scripted upload failed with a 403 because those credentials named another project, which lacked the IAM Service Account Credentials API ([#448](https://github.com/cup-audio/cup/issues/448)).

Google Play grants the account nothing until it is invited, which Terraform cannot do. Once the account exists, invite it in the Play Console under **Users and permissions** → **Invite new users**, with the service account's email as the address. Grant it **View app information and download bulk reports (read-only)** and **Release apps to testing tracks**, either for the `audio.cup.app` app or account-wide, and send the invitation; a service account needs no acceptance. Grant nothing more: the account must not release to production or change the store listing.

## Apple client secret rotation

Supabase's Apple provider needs a client secret for Apple sign-in on the web and on Android, a JWT signed with the Sign in with Apple key `6Y358M9M9A` that Apple accepts for at most six months. The GitHub Actions workflow [`rotate-apple-client-secret.yml`](../.github/workflows/rotate-apple-client-secret.yml), Cup's only CI, replaces it at 06:17 UTC on the 1st of every month, and on demand through **Run workflow** (`workflow_dispatch`) on `main` ([ADR 0118](adr/0118-rotate-supabases-apple-client-secret-from-a-scheduled-github-actions-workflow.md)). Each run:

1. Fetches the source of the commit it runs on with plain `git`, without a token or the submodule.
2. Fails at once, with a message to move the job to a newer runner image, when the runner's `node` is older than 22.18 (or 23.0 to 23.5), the versions that cannot run the TypeScript CLI without flags; the job installs no Node of its own, since its only actions are the two below.
3. Fails from 30 days before the Supabase access token expires, with a message to [renew it](#renew-the-supabase-access-token).
4. Signs a secret valid for 179 days with [`tooling/apple-client-secret`](../tooling/apple-client-secret/README.md), using the runner's `node`, and masks it in the log.
5. Authenticates to the Terraform state bucket through Workload Identity Federation as `apple-client-secret-rotation@cup-infrastructure.iam.gserviceaccount.com` and applies the [apple-client-secret root](../terraform/README.md#apple-client-secret), which writes only `external_apple_secret`.
6. Checks in to the Sentry cron monitor `apple-client-secret-rotation` through the public `cup-worker` DSN key.

A run that fails leaves the previous secret in place, valid for about five more months. GitHub mails the failure, and the cron monitor opens an issue, which the [alerts](architecture/observability.md#alerts-and-monitors) email, for a missed or failed month, including when GitHub disables the schedule after 60 days without repository activity. Native iOS sign-in and the Worker do not use this secret.

The job runs with no `GITHUB_TOKEN` permission but `id-token: write`, which Workload Identity Federation needs. It reads secrets only through `env:`, has no pull request trigger, and its only actions are `hashicorp/setup-terraform` v4.0.1 and `google-github-actions/auth` v3.0.0, pinned by commit SHA; the comment ban ([ADR 0037](adr/0037-ban-code-comments-and-ratchet-the-ones-left.md)) leaves out the usual version comment next to each SHA, so record a bumped version here. The review gate's zizmor step audits the workflow; zizmor's auditor persona additionally asks for a comment explaining `id-token: write`, which this paragraph replaces.

### Rollout

These steps need the operator's accounts and are not done by any change; as of 2026-11-23 none has run. Do them in this order:

1. **Bootstrap.** Apply `terraform/bootstrap` ([Terraform guide](../terraform/README.md#github-actions-identity)) and check that its outputs match the `workload_identity_provider` and `service_account` the workflow names.
2. **Sentry.** Apply `terraform/sentry`, which creates the cron monitor ([Terraform guide](../terraform/README.md#alerts-and-monitors)). In the Sentry UI, check that the monitor's slug is `apple-client-secret-rotation`; if Sentry gave it another, change the check-in URL in the workflow to match.
3. **Supabase access token.** In the Supabase dashboard under **Account** → **Access Tokens**, create a scoped token limited to project `evwjipxgacwotgbmqtla` with **Auth Config** and **Project Settings**, both Read-write, and nothing else, expiring in at most a year. The endpoint the provider calls needs both permissions; a leaked token can therefore change any auth setting and delete or pause the project, which no narrower Supabase credential avoids. Note its expiry date.
4. **Environment.** In the repository's **Settings** → **Environments**, create `production`. Under **Deployment branches and tags**, choose **Selected branches and tags** with the single rule `main`; turn **Allow administrators to bypass configured protection rules** off; add no required reviewers, which would block every scheduled run. Add two environment secrets, never repository secrets: `APPLE_SIGN_IN_PRIVATE_KEY`, the whole `.p8` file of key `6Y358M9M9A` as PEM, and `SUPABASE_ACCESS_TOKEN`, the token from step 3.
5. **Expiry variable.** Under **Settings** → **Secrets and variables** → **Actions** → **Variables**, add the repository variable `SUPABASE_ACCESS_TOKEN_EXPIRES_ON` with the token's expiry date as `YYYY-MM-DD`.
6. **Actions allow-list.** Under **Settings** → **Actions** → **General**, keep **Allow select actions and reusable workflows** with SHA pinning required, and allow exactly `hashicorp/setup-terraform@dfe3c3f87815947d99a8997f908cb6525fc44e9e` and `google-github-actions/auth@7c6bc770dae815cd3e89ee6cdf493a5fab2cc093`. A bumped action needs its new SHA here too.
7. **First run.** Once the workflow is on `main` and Supabase's Apple provider is configured, run it by hand from the **Actions** tab on `main`, check that the cron monitor shows the check-in, then sign in with Apple on <https://cup.audio/app>.

### Replace the Sign in with Apple key

The key never expires and is never rotated on a schedule. When it leaks, is lost or is revoked:

1. In the Apple Developer console under **Certificates, Identifiers & Profiles** → **Keys**, create a new key with Sign in with Apple enabled for the primary App ID, and download its `.p8` file once; keep it in the password manager.
2. Replace the Worker secret `APPLE_SIGN_IN_KEY` with Wrangler, and the `production` environment secret `APPLE_SIGN_IN_PRIVATE_KEY` with the new file.
3. Change the key ID `6Y358M9M9A` to the new key's ID in [`tooling/apple-client-secret`](../tooling/apple-client-secret/src/client-secret.ts) and in the Worker's `APPLE_KEY_ID`, merge, deploy, and run the rotation workflow by hand.
4. Revoke the old key in the Apple Developer console. Revoking it first breaks web and Android sign-in, and the Worker's exchange and revocation, until both copies are replaced.

### Renew the Supabase access token

About once a year the workflow starts failing 30 days before the token expires. Create a new token as in [rollout step 3](#rollout), replace the `production` environment secret `SUPABASE_ACCESS_TOKEN`, update the repository variable `SUPABASE_ACCESS_TOKEN_EXPIRES_ON`, run the workflow by hand, and delete the old token in the Supabase dashboard.

## Deploy

Deploys are manual: no CI workflow deploys, and pushing to `main` deploys nothing. Deploy from the main checkout, on exactly the `main` commit that the [deploy gate](../AGENTS.md#validation-gates) passed on:

```sh
pnpm gate:deploy
```

Once per machine, log Sentry CLI in to the `cupaudio` organisation with `--global`. Without it, Sentry CLI writes the token into the `.sentryclirc` it finds above the working directory, which in a checkout is the committed one:

```sh
pnpm --filter '@cup/cloudflare-worker' exec sentry-cli login --global
```

The link the login opens lacks the organisation and fails; create the token at <https://cupaudio.sentry.io/settings/auth-tokens/> instead. Sentry creates an organisation auth token with the source map upload scope only (`org:ci`), and Sentry CLI stores it in `~/.sentryclirc`, outside every checkout. The committed `.sentryclirc` holds only the organisation and the Germany region URL; keep the token out of it, out of `.env.local` (`pnpm env:check` fails on a `SENTRY_AUTH_TOKEN` there) and out of the deploying shell. An organisation auth token names `https://sentry.io`, and Sentry CLI uses that URL instead of the configured one, with a warning; `sentry.io` forwards the organisation's requests to the Germany region.

Then deploy that commit:

```sh
pnpm --filter '@cup/cloudflare-worker' run deploy
```

The [deploy script](../apps/cloudflare-worker/scripts/deploy.ts) runs these steps in order, and the first that fails aborts the deploy before anything goes live. There is no flag to deploy anyway; fix the cause and run it again.

1. `sentry-cli info` checks the Sentry token.
2. It empties the folders that hold the served build and its source maps, because Turbo restores a cached build over a folder's old files without removing them, which would otherwise upload and deploy every earlier build's files.
3. It builds the web app and the Worker. The Worker serves the web app's build output as its static assets, and `cap sync` packs the same folder into the shells, so Turbo builds the web app first and the Worker build fails when its `index.html` is missing. Each build injects debug IDs and moves its source maps out of what is served and deployed ([release tracking](architecture/observability-operations.md#release-tracking)).
4. It uploads the web app's source maps to the `cup-app` project and the Worker's to `cup-worker`.
5. `wrangler deploy` deploys the Worker with the [Worker configuration](../apps/cloudflare-worker/wrangler.jsonc), which sets `LOCAL_DEVELOPMENT` to `"false"`.

The script makes no release API calls: Sentry creates a release from the first event that names it, and matches source maps by debug ID, not by release. Wrangler authenticates with the operator's own login (`wrangler login`). Keep the Cloudflare credentials from `apps/cloudflare-worker/.env.local` out of the deploying shell: that token covers development AI calls only, and Wrangler fails the asset upload with "No access to the specified resource" when it uses it. `wrangler deployments list`, run in `apps/cloudflare-worker`, shows the version now serving traffic.

## Native release

iOS builds go to App Store Connect through [`ios:release`](../apps/mobile-app/docs/release.md#build-an-ios-release) and Android test builds to Google Play through [`android:release`](../apps/mobile-app/docs/release.md); each uploads its symbols to Sentry before the store sees the build, and with `--skip-upload` prints the `symbols:upload` command for its build instead. Before a store upload, Sentry needs the files to read the release's stack traces: the source maps of the web bundle packed into the build, on iOS the archive's dSYMs, and on Android R8's mapping file ([release tracking](architecture/observability-operations.md#release-tracking)). Sentry CLI needs the same login as the [deploy](#deploy).

An iOS archive made by hand, such as with `--skip-upload`, needs its symbols uploaded before its store upload, passing the archive's absolute path:

```sh
pnpm --filter '@cup/mobile-app' symbols:upload ios "/absolute/path/to/Cup.xcarchive"
```

Upload the build to App Store Connect only if that command succeeded.

`symbols:upload` runs [`upload-shell-symbols`](../tooling/source-maps/README.md#upload-shell-symbols). It refuses source maps whose debug IDs are not all in the bundle packed into the build, which happens when the web app was rebuilt after the sync; it checks the Sentry token with `sentry-cli info`; on iOS it uploads every dSYM of the archive and waits until Sentry has processed them; on Android it refuses an R8 mapping file whose ProGuard UUID differs from the one the build embedded, then uploads it; and it uploads the source maps to `cup-app`. The first failing step stops it with a message saying not to upload the build to the store; fix the cause and run it again. There is no Xcode build phase that uploads, and the script makes no release API calls.

**Store-side symbols.** The stores read crash reports themselves, which covers listeners who turned "Send crash reports" off. `ios:release` uploads with symbols included; keep "Include symbols for your app" on when uploading from Xcode's Organizer instead, so App Store Connect receives the dSYMs and Xcode Organizer's crash reports are symbolicated. The upload warns "Upload Symbols Failed" because the archive has no dSYM for `Sentry.framework`; the warning is expected and the upload succeeds. The Sentry package links Sentry as a static library into the app binary, whose dSYM covers Sentry's code, and Xcode embeds `Sentry.framework` with an empty stub binary ("Injecting stub binary into codeless framework" in the archive log), which has no code and so no dSYM (seen on the 2026-11-25 release). Android release builds are shrunk by R8 ([#444](https://github.com/cup-audio/cup/issues/444)). AGP embeds the mapping file in the bundle, so the Play Console's Android vitals read Java stack traces without a separate upload. Sentry gets the same mapping file through `symbols:upload`: the release build writes the mapping file's ProGuard UUID into its `sentry-debug-meta.properties` asset (`GenerateSentryDebugMetaTask` in the app's `build.gradle`), and the Android SDK sends it with every event, so Sentry deobfuscates Java frames with that mapping file.

**Store privacy forms**, filled in by the operator at the first release with Sentry and checked at every release:

- Apple's App Privacy labels in App Store Connect declare Diagnostics (crash data, performance data and other diagnostic data), linked to the user, not used for tracking, for app functionality. The app's [privacy manifest](../apps/mobile-app/ios/App/App/PrivacyInfo.xcprivacy) declares the same.
- Google Play's Data safety form declares App info and performance (crash logs and diagnostics), collected, not shared, for app functionality.

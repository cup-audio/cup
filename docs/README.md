# Cup documentation

Start with the [glossary](GLOSSARY.md) for Cup's vocabulary and the [system overview](architecture/README.md) for the components and their relationships. These pages describe the current checkout; they do not establish what is deployed in production.

## Understand the system

| Page                                                                 | What it explains                                                                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [Glossary](GLOSSARY.md)                                              | Canonical concepts, terminology, and rejected synonyms                                                                          |
| [System overview](architecture/README.md)                            | Runtime components, API definitions, storage ownership, external services, and development boundaries                           |
| [Authentication and authorization](architecture/authentication.md)   | Google and Supabase sign-in, Cup account provisioning, media access, trials, and operator authentication                        |
| [Durable Object schemas](architecture/durable-object-storage.md)     | SQLite tables, relationships, and naming conventions for all three Durable Object stores                                        |
| [R2 objects and key layout](architecture/r2-storage.md)              | Account and trial prefixes, stored objects, metadata, access, and cleanup                                                       |
| [Conversion](architecture/conversion.md)                             | Source preparation through delivery, duration accounting, retries, and failure boundaries                                       |
| [Playback](architecture/playback.md)                                 | The web player and host, listening-position saves, and the system media controls                                                |
| [Account deletion](architecture/account-deletion.md)                 | Fresh authentication, recovery, write fencing, cleanup, and notification retries                                                |
| [Conversion deletion](architecture/conversion-deletion.md)           | Fencing one conversion with a durable marker, releasing its open reservations, and its cleanup                                  |
| [Web application screens](architecture/web-app.md)                   | Routes and redirects, Recents with its Add and account dialogs, account recovery, and the detail view                           |
| [Observability](architecture/observability.md)                       | What the Worker sends to Sentry, the capture and correlation rules, privacy, alerts, and why nothing is sent outside production |
| [Client observability](architecture/observability-clients.md)        | What the web app and the mobile shells send, crash reports and their switch, and the telemetry tunnel                           |
| [Observability operations](architecture/observability-operations.md) | Stuck checks, log records, conversion durations, going-live checks, and build and release tracking                              |

## Operate and develop Cup

| Guide                                                                                | Purpose                                                                                                                                   |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [Repository setup and validation](../AGENTS.md)                                      | Prepare a checkout and run checks                                                                                                         |
| [Coding standards](../CODING_STANDARDS.md)                                           | Judgement calls that reviews enforce                                                                                                      |
| [Local development](local-development.md)                                            | Run the web application against local services, also from a phone over Tailscale                                                          |
| [Web application](../apps/web-app/README.md)                                         | Develop, build, and manually verify the shared UI; run component tests                                                                    |
| [Web app screen rules](../apps/web-app/docs/screens.md)                              | Accessibility, design and browser rules the screens and the sheet follow                                                                  |
| [Web app navigation and data rules](../apps/web-app/docs/navigation-and-data.md)     | Router and history, conversion starts, failures, conversion deletion order, and the account session                                       |
| [Web player rules](../apps/web-app/docs/player.md)                                   | Media element behaviour the web player relies on, and the player host's details                                                           |
| [UI gallery](../apps/web-app/ui-gallery/README.md)                                   | Keep gallery stories and component tests deterministic in Chromium and WebKit                                                             |
| [Worker development and integration tests](../apps/cloudflare-worker/AGENTS.md)      | Run the Worker locally and test it without external services                                                                              |
| [Application E2E tests](../qa/e2e/README.md)                                         | Run the complete local conversion path and update screenshots                                                                             |
| [Mobile E2E tests](../qa/mobile-e2e/README.md)                                       | Run the debug Android and iOS shells on their own emulator and simulator against a local test Worker                                      |
| [Mobile E2E suite runs](../qa/mobile-e2e/docs/running.md)                            | What the first run sets up, cached passes per platform, and Vitest arguments                                                              |
| [Mobile E2E runtime and debugging](../qa/mobile-e2e/docs/debugging.md)               | The suite's time budget, resetting Cup on iOS, and what a failed test leaves behind                                                       |
| [Mobile E2E isolation](../qa/mobile-e2e/docs/isolation.md)                           | Runs in several checkouts, both platforms in parallel, and leftover devices                                                               |
| [Mobile E2E platform behaviour](../qa/mobile-e2e/docs/platform-behaviour.md)         | How Appium, Android and WebKit behave and how the device classes work around them                                                         |
| [Mobile sign-in and shell tests](../qa/mobile-e2e/docs/sign-in-and-shell.md)         | Sign-in, the iOS safe area, external links and native networking                                                                          |
| [Mobile share tests](../qa/mobile-e2e/docs/sharing.md)                               | Share intake on both platforms, sharing from Safari, and the Android back button                                                          |
| [Mobile playback tests](../qa/mobile-e2e/docs/playback.md)                           | The Android native player's tests and the seams that keep them short                                                                      |
| [Mobile telemetry tests](../qa/mobile-e2e/docs/telemetry.md)                         | The Sentry stub tests on both platforms                                                                                                   |
| [Sentry stub](../qa/sentry-stub/README.md)                                           | Record what a test would have sent to Sentry                                                                                              |
| [Test Worker](../qa/test-worker/README.md)                                           | The test-only Worker with deterministic fakes, its Wrangler harness, the fake auth provider, and the E2E cost boundary                    |
| [Recorded source pages](../libs/prepare-source-material/test-e2e/fixtures/README.md) | Replay source-page fixtures in source-material E2E tests                                                                                  |
| [Narration evals](../libs/narration-source-analysis/test/evals/README.md)            | Run the paid narration content selection and narration language detection evals                                                           |
| [Production configuration](production-configuration.md)                              | Supply Worker secrets, provider settings, Google Play setup and the Apple client secret rotation, and deploy                              |
| [Mobile development](../apps/mobile-app/README.md)                                   | Build native shells, configure platform links and sharing, and see which checks stay manual                                               |
| [Mobile local development](../apps/mobile-app/docs/local-development.md)             | Package scripts, running the shells on Android and iOS, JVM unit tests and lint, and brand assets                                         |
| [Mobile debug hooks](../apps/mobile-app/docs/debug-hooks.md)                         | Debug launch arguments for the mobile E2E suite and the rules that keep them out of release builds                                        |
| [Mobile platform integration](../apps/mobile-app/docs/platform-integration.md)       | Native plugins, Apple sign-in on Android, iOS sign-in, the safe area, links and sharing, backend access and the iOS Share Extension       |
| [Android release builds](../apps/mobile-app/docs/release.md)                         | The upload key, building a release bundle, the bundle safety check and the release script's rules                                         |
| [Google Play internal testing](../apps/mobile-app/docs/google-play.md)               | Uploading to the internal testing track, the first upload by hand and the store listing icon                                              |
| [Mobile Sentry setup](../apps/mobile-app/docs/telemetry.md)                          | Sentry in the shells on Android and iOS, and the crash reports switch                                                                     |
| [WebView process loss](../apps/mobile-app/docs/webview-process-loss.md)              | How each shell brings the page back after its WebView process is lost, and the manual iOS check                                           |
| [Android native playback](../apps/mobile-app/docs/playback.md)                       | The Android app's Media3 player, its manifest entries, debug seams and rules                                                              |
| [Mobile automated and manual checks](../apps/mobile-app/docs/checks.md)              | What the mobile E2E tests cover and what stays manual on physical devices                                                                 |
| [Account migrations](../libs/accounts/README.md#database-migrations)                 | Change account Drizzle schemas and validate account storage                                                                               |
| [Grant migrations](../libs/conversion-grants/README.md)                              | Change trial Drizzle schemas and validate grant storage                                                                                   |
| [Registry migrations](../libs/registry/README.md)                                    | Change the shared registry schema and preserve deployed registry storage                                                                  |
| [Conversion contracts](../libs/conversion-contracts/README.md)                       | Shared conversion types, schemas, and duration calculations                                                                               |
| [Listener API contracts](../libs/listener-api.routes/README.md)                      | Change listener routes and error codes, and update the OpenAPI snapshot                                                                   |
| [Operator API contracts](../libs/operator-api.routes/README.md)                      | Change operator routes and error codes, and update the OpenAPI snapshot                                                                   |
| [API server](../libs/api-server/README.md)                                           | Request trust, cross-site guards, error capture, and narration track delivery rules of the Worker's HTTP edge                             |
| [API RPC client](../libs/api-rpc.client/README.md)                                   | How the listener and operator clients are typed without bundling the contracts, and their shared error handling                           |
| [Conversion workflows](../libs/create-audiobook-from-url-workflow/README.md)         | Rules the preparation and segment Workflows follow because of how Cloudflare Workflows store and replay steps                             |
| [Source material preparation](../libs/prepare-source-material/README.md)             | Loading publisher pages and cover images in a browser, and what the library trusts                                                        |
| [Narration source analysis](../libs/narration-source-analysis/README.md)             | Gemini calls for narration content selection and narration language detection                                                             |
| [Narration document creation](../libs/narration-document-creation/README.md)         | Frozen segmentation versions, presentation rules, and the rendering CPU budget                                                            |
| [Audiobook production](../libs/audiobook-production/README.md)                       | Audio segment format, speech policies, and narration language speakability                                                                |
| [MP3 encoding](../libs/mp3-encoding/README.md)                                       | Build the reproducible LAME WebAssembly module and keep its bridge in step                                                                |
| [Time stretching](../libs/time-stretching/README.md)                                 | Build the reproducible Sonic WebAssembly module and its padding and range rules                                                           |
| [Duration ledger](../libs/duration-ledger/README.md)                                 | Shared allowance, reservation, and charge storage for accounts and grants                                                                 |
| [Operator CLI](../apps/operator-cli/README.md)                                       | Manage conversion grants, list accounts and account deletions, delete a lost Apple Account's account, read ledgers, and adjust allowances |
| [Terraform infrastructure](../terraform/README.md)                                   | Manage infrastructure state, provider configuration, and manual prerequisites                                                             |
| [Declaration builds](declaration-builds.md)                                          | Understand source and declaration package scopes, compiler settings, and build caching                                                    |
| [Validation gates](../tooling/validation-gates/README.md)                            | How the gate runner composes gates, runs them and prints the summary; the gates themselves are in AGENTS.md                               |
| [Toolchain key](../tooling/toolchain-key/README.md)                                  | Write the host toolchain versions an E2E suite runs on, for its cached Turbo task to hash                                                 |
| [Brand assets](../tooling/brand-assets/README.md)                                    | Maintain generated application branding                                                                                                   |
| [Apple client secret](../tooling/apple-client-secret/README.md)                      | Sign Supabase's Apple client secret and check the rotation workflow's Supabase access token expiry                                        |
| [Source maps](../tooling/source-maps/README.md)                                      | Inject Sentry debug IDs into a build and move its source maps out of what is served                                                       |
| [oxlint configuration](../tooling/config-oxlint/README.md)                           | Extend the repository's lint configuration and import restrictions from a package                                                         |
| [Workspace checks](../qa/workspace-checks/README.md)                                 | Tests for invariants across all packages, such as the package export check                                                                |
| [Loading state recorder](../qa/loading-state-recorder/README.md)                     | Fail a Playwright test on a loading flash, however briefly it shows                                                                       |
| [Fidelity check](../qa/fidelity-check/README.md)                                     | Compare a rendered screen with the design's image                                                                                         |
| [Migration generator](../tooling/drizzle-migrations/README.md)                       | Generate SQLite migrations, snapshots, Worker bundles, and schema diagrams                                                                |
| [Submodule check](../.patricktree-stack/tooling/submodule-check/README.md)           | Reject commits that move a submodule pointer backwards                                                                                    |
| [Mermaid check](../.patricktree-stack/tooling/mermaid-check/README.md)               | Parse Mermaid diagrams in documentation                                                                                                   |

## Decisions and evidence

[ADRs](adr/README.md) record why the code is the way it is, one decision the code follows today per ADR; research is dated history that keeps investigations with their sources and observation dates on unmerged `research/<name>` and `prototype/<name>` branches, linked from the pages they inform. A decision may not be fully built, and a research recommendation may have been superseded; architecture pages identify material implementation gaps and link to the relevant decisions.

## Maintain this documentation

Agents maintain these pages by the [wiki schema](agents/domain.md).

| Page                                                      | Purpose                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| [Wiki schema](agents/domain.md)                           | Layers, size budget, decisions and evidence, health review          |
| [Documentation search](agents/documentation-search.md)    | Find every page that describes a concept before changing it         |
| [Issue tracker](agents/issue-tracker.md)                  | Linear backlog; GitHub Issues for specs, tickets and wayfinder maps |
| [Triage labels](agents/triage-labels.md)                  | Label strings for the canonical triage roles                        |
| [Cloudflare documentation guidance](agents/cloudflare.md) | Product references and the AI Gateway binding requirement           |

Run `pnpm docs:check` for Markdown, local-link, and [Mermaid diagram](../.patricktree-stack/tooling/mermaid-check/README.md) validation.

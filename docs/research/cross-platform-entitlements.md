# One entitlement across web, App Store and Google Play subscriptions

Research date: 2026-12-11, for [cup-audio/cup#585](https://github.com/cup-audio/cup/issues/585) of the [monthly minutes plan map](https://github.com/cup-audio/cup/issues/582). Repository observations describe `origin/main` at `abb0712`. Vendor facts were read on 2026-12-11 from the pages linked beside them; npm registry facts come from `registry.npmjs.org` on the same day. Nothing was bought, installed or run.

Each statement is marked by how it was established: **docs** (the vendor's or platform's own documentation), **registry** (npm metadata), **repo** (Cup's code or docs), or **unverified** (neither; an inference).

## Question

Compare services that merge web, App Store and Google Play subscriptions into one per-account entitlement (RevenueCat and its alternatives) with building that layer on Cup's API server: pricing, how purchases reach Cup's server, how a store purchase is tied to a Cup account, and what Cup would still have to build in each case.

## Answer

Two families. A **subscription service** (RevenueCat, Adapty, Qonversion) validates store receipts, listens to Apple's and Google's server notifications and Stripe's webhooks, and sends Cup one normalized webhook per subscription event keyed by an app user ID that Cup sets to its own account ID. **Building it ourselves** means Cup's Worker receives Apple App Store Server Notifications v2, Google Play Real-time developer notifications through Cloud Pub/Sub, and Stripe webhooks, verifies each, calls each store's server API for the full state, and maps all three onto one entitlement. In both families Cup still builds the part that matters most to the map: turning "account X has an active plan until T" into a period allowance in the [duration ledger](../../libs/duration-ledger/README.md) that lapses at the period's end. Stripe itself offers no App Store or Google Play receipt handling; it only offers link-out web checkout from the apps, in the US (docs).

| Option | Price (docs, 2026-12-11) | How purchases reach Cup | Tie to a Cup account | Capacitor 8 SDK (registry) |
| --- | --- | --- | --- | --- |
| RevenueCat | Free under $2.5K monthly tracked revenue (MTR), then 1% of MTR; web billing adds Stripe's processing fee | One webhook for all stores, optional HMAC signature, 5 retries over about 80 minutes; docs advise re-reading `GET /subscribers` | `logIn(cupAccountId)` in the SDK; web checkout with the same app user ID | `@revenuecat/purchases-capacitor` 15.2.0 (2026-12-10), peer `@capacitor/core >=8.0.0` |
| Adapty | Free under $5K/month, then 1% of revenue (billing continues if revenue later drops) | Webhook with a static `Authorization` header, up to 9 retries over 24 hours, out of order possible | `identify(cupAccountId)`; Stripe via `customer_user_id` in subscription or Checkout Session metadata | `@adapty/capacitor` 4.7.0 (2026-12-10) needs Capacitor `>=9.0.0`; SDK 3.16+ supports Capacitor 8 (docs) |
| Qonversion | Free up to $7K MTR, then 0.8% of all tracked revenue | Webhook with `user_id`, `custom_user_id`, `identity_id`; event `id` as idempotency key | Identity ID; Stripe subscriptions pushed by Cup's server to Qonversion's API | `@qonversion/capacitor-plugin` 1.10.0 (2026-09-23), peer `>=7.0.0 <9.0.0` |
| Build it ourselves | No vendor fee; Apple's and Google's commission and Stripe's fees apply in every option | Apple ASSN v2 (signed JWS, 5 retries over about 7 days), Google RTDN through Pub/Sub push (purchase token only), Stripe webhooks | Apple `appAccountToken` (a UUID), Google `obfuscatedAccountId` (64 chars, no PII), Stripe customer or metadata | A StoreKit 2 and Play Billing plugin, own or third party (for example `@capgo/native-purchases`, whose latest 9.0.0 needs Capacitor 9) |

## Cup's starting point (repo)

- The iOS and Android apps are Capacitor 8 shells around the web app (`apps/mobile-app/package.json`: `@capacitor/core ^8.6.2`), not separate native apps, so an in-app purchase SDK is a Capacitor plugin called from the shared web code, and any native StoreKit or Play Billing code is plugin code.
- Sign-in is Supabase with Google only; the API resolves each Supabase identity to a separate Cup account ID through the registry ([authentication](../architecture/authentication.md)). That Cup account ID, not the Supabase user ID or an email, is the natural app user ID, `appAccountToken` source, or `obfuscatedAccountId` source.
- Every account owns a Durable Object with an append-only duration ledger. Allowance is the sum of grant and adjustment events; nothing in it expires today ([ADR 0112](../adr/0112-keep-each-owners-duration-allowance-in-a-shared-append-only-ledger.md), [duration ledger](../../libs/duration-ledger/README.md)).
- No billing code, Stripe, StoreKit or Play Billing dependency exists in the repository.

## Subscription services

### RevenueCat

- **Pricing (docs, [pricing](https://www.revenuecat.com/pricing/)).** Pro: 0% below $2.5K MTR, 1% of MTR at or above it. MTR is measured in USD before the store's cut and includes subscriptions, renewals and one-time purchases. Enterprise is negotiated. RevenueCat's own web checkout ("Web Billing", formerly RevenueCat Billing) charges Stripe's processing fee (for example 2.9% + $0.30 in the US) plus the normal RevenueCat fee, but no Stripe Billing or Checkout fee (docs, [RevenueCat Billing](https://www.revenuecat.com/docs/web/revenuecat-billing)). That web revenue counts toward MTR is **unverified** but implied.
- **Web purchases (docs, [Stripe](https://www.revenuecat.com/docs/web/integrations/stripe), [Web SDK](https://www.revenuecat.com/docs/web/web-billing/web-sdk)).** Either RevenueCat's Web Billing on Cup's connected Stripe account, sold through the Web SDK, Web Purchase Links or Web Funnels, or Cup's own Stripe Billing subscriptions imported into RevenueCat. The Web SDK accepts identified or anonymous customers; anonymous web IDs do not carry across platforms, so Cup would pass its account ID.
- **Account linking (docs, [identifying customers](https://www.revenuecat.com/docs/customers/identifying-customers), [restore behavior](https://www.revenuecat.com/docs/projects/restore-behavior)).** Configure the SDK with, or `logIn()` to, Cup's account ID; the docs advise configuring with a custom ID and never calling `logOut()` to avoid anonymous IDs. When a store account's purchase is restored under another app user ID, the project's transfer behavior decides: **Transfer to new App User ID** (default for new projects), **Transfer if there are no active subscriptions**, **Keep with original App User ID** (returns `receipt_already_in_use`; "Use with caution", for apps where every customer must have an account before purchasing, which is Cup's case), or the legacy sharing mode.
- **Webhooks (docs, [webhooks](https://www.revenuecat.com/docs/integrations/webhooks), [event types](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields)).** One HTTPS endpoint for all stores. Optional authorization header and optional HMAC `X-RevenueCat-Webhook-Signature`. Return 200 within 60 seconds; failed deliveries are retried 5 times (about 2.5, 5, 10, 20, 40 minutes); at-least-once, so deduplicate on event `id`. Events include `INITIAL_PURCHASE`, `RENEWAL`, `CANCELLATION`, `UNCANCELLATION`, `EXPIRATION`, `BILLING_ISSUE`, `PRODUCT_CHANGE`, `SUBSCRIPTION_PAUSED`, `SUBSCRIPTION_EXTENDED`, `TRANSFER`, `REFUND_REVERSED`. Fields include `app_user_id`, `original_app_user_id`, `aliases`, `transferred_from`/`transferred_to`, `entitlement_ids`, `expiration_at_ms`, `store` (`APP_STORE`, `PLAY_STORE`, `STRIPE`, `RC_BILLING`) and `environment`. The docs recommend calling `GET /subscribers` after any webhook instead of per-event logic.
- **Capacitor (registry, docs).** Official `@revenuecat/purchases-capacitor` 15.2.0, released 2026-12-10, peer `@capacitor/core >=8.0.0`; that release added Capacitor 9 support.

### Adapty

- **Pricing (docs, [pricing](https://adapty.io/pricing/)).** Pro: free under $5K/month, then 1% of monthly tracked revenue, and billing continues even if revenue later drops below $5K. Enterprise is custom. Web payments through Stripe and Paddle.
- **Account linking (docs, [Stripe](https://adapty.io/docs/stripe)).** `activate()` or `identify()` with Cup's account ID; a Stripe subscription or Checkout Session carries `{ customer_user_id: <id> }` in its `metadata` (Payment Links use `client_reference_id` instead).
- **Webhooks (docs, [setup](https://adapty.io/docs/set-up-webhook-integration)).** A static `Authorization` header value set in the dashboard, no signature mentioned. Retries on statuses outside 200–404, connection errors or no response within 10 seconds: about 1 minute doubling, up to 9 retries within 24 hours; at-least-once and possibly out of order; repeated failures pause delivery.
- **Capacitor (registry, docs).** `@adapty/capacitor` 4.7.0 (2026-12-10) declares `@capacitor/core >=9.0.0`; the [installation page](https://adapty.io/docs/sdk-installation-capacitor) says SDK 3.16+ works with Capacitor 8. Staying on Capacitor 8 means pinning an older Adapty release.

### Qonversion

- **Pricing (docs, [pricing](https://qonversion.io/pricing)).** Pro: free up to $7K MTR, then 0.8% of all tracked revenue (for example $64 at $8K). Enterprise is custom. Stripe and Paddle integrations.
- **Web purchases and linking (docs, [Stripe purchases](https://documentation.qonversion.io/docs/initiate-purchase-stripe), [webhooks](https://documentation.qonversion.io/docs/webhooks)).** Cup's server creates the Stripe Checkout Session and then sends the subscription to Qonversion's API under a Qonversion user ID, so Cup's server is in the web path either way. Webhooks carry `user_id`, `custom_user_id` and `identity_id`; Qonversion warns to use unique identity values or a user can inherit another's premium status.
- **Capacitor (registry).** `@qonversion/capacitor-plugin` 1.10.0, 2026-09-23, peer `>=7.0.0 <9.0.0`: Capacitor 8 yes, Capacitor 9 not yet.

## Building it on Cup's API server

### App Store (docs)

- **Notifications.** App Store Server Notifications v2 POST a `signedPayload` JWS to an HTTPS URL set in App Store Connect, per environment ([enabling](https://developer.apple.com/documentation/appstoreservernotifications/enabling-app-store-server-notifications)). Respond 200–206 for success; otherwise production retries 5 times, at 1, 12, 24, 48 and 72 hours after the previous attempt; sandbox sends once. Missed notifications are recovered with the Get Notification History endpoint ([responding](https://developer.apple.com/documentation/appstoreservernotifications/responding-to-app-store-server-notifications)).
- **Verification.** The JWS carries an `x5c` certificate chain to Apple's root; Apple's Node library `@apple/app-store-server-library` 3.1.0 (registry, 2026-05-06) depends on `jsonwebtoken`, `jsrsasign` and `node-fetch`, so whether it runs on Workers is **unverified**; a WebCrypto port of the chain check may be needed.
- **Account linking.** The app passes an `appAccountToken` UUID with the purchase; the App Store returns it in transaction and renewal info ([appAccountToken](https://developer.apple.com/documentation/appstoreserverapi/appaccounttoken)). The Set App Account Token endpoint (App Store Server API 1.16) sets or replaces it after the fact, for example for an offer code redeemed in the App Store; for auto-renewable subscriptions it applies to the current and later renewals ([set app account token](https://developer.apple.com/documentation/appstoreserverapi/set-app-account-token)). Cup's account IDs would need a UUID form or a mapping.

### Google Play (docs)

- **Notifications.** RTDN publishes to a Cloud Pub/Sub topic; a `SubscriptionNotification` holds only `notificationType` (for example `SUBSCRIPTION_PURCHASED` 4, `RENEWED` 2, `CANCELED` 3, `ON_HOLD` 5, `IN_GRACE_PERIOD` 6, `REVOKED` 12, `EXPIRED` 13) and a `purchaseToken`. Google says to call `purchases.subscriptionsv2.get` after every notification for the full state, and to deduplicate on `messageId` ([RTDN reference](https://developer.android.com/google/play/billing/rtdn-reference)).
- **Delivery to a Worker.** A Pub/Sub push subscription can POST to Cup's Worker with an OIDC JWT in `Authorization: Bearer`, which the endpoint verifies against Google's keys and its `aud`, `email` and `iss` claims ([push authentication](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions)). Calling the Play Developer API needs a Google Cloud service account (OAuth with a signed JWT).
- **Account linking.** `BillingFlowParams.Builder.setObfuscatedAccountId()`: at most 64 characters, no PII in cleartext or purchases are blocked; Google recommends a hash or encryption ([BillingFlowParams.Builder](https://developer.android.com/reference/com/android/billingclient/api/BillingFlowParams.Builder)). It comes back as `externalAccountIdentifiers.obfuscatedExternalAccountId` in `SubscriptionPurchaseV2`, alongside `subscriptionState`, `lineItems[].expiryTime`, `acknowledgementState` and `linkedPurchaseToken` ([subscriptionsv2](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2)). Play refunds purchases that are not acknowledged in time, so the server or the app must acknowledge (**unverified** here; not read on the research date).

### Web (docs)

- Stripe Billing subscriptions with Stripe webhooks; the Stripe customer or subscription metadata carries Cup's account ID. Stripe's [mobile digital goods](https://docs.stripe.com/mobile/digital-goods) page offers link-out Checkout from iOS apps and in-app Stripe payments on Android, both **US only**; Stripe does not validate App Store or Play purchases.

## What Cup still builds

In every option:

- A per-account **plan entitlement** on the account Durable Object: which plan, which store, current period start and end, and status (active, grace, on hold, cancelled at period end, expired, refunded).
- An **expiring period allowance** in the duration ledger: a grant per paid period that lapses unused at the period end. The ledger has no expiry today (ADR 0112), so this is a ledger change regardless of who handles the stores.
- An **idempotent event endpoint** on the Worker that maps events (or re-read state) to ledger grants exactly once per period, survives duplicate and out-of-order deliveries, and handles refunds and revocations.
- **Purchase and manage-plan UI** in the web app, plus the native purchase sheet in the shells, the app user ID set to Cup's account ID before any purchase, and links to each store's own subscription management.
- **Account deletion** handling for an active store subscription (a map item that is not yet specified): Cup cannot cancel an App Store or Play subscription on the user's behalf (**unverified** for Play, which offers a server-side cancel).

With a service, Cup skips: Apple JWS and Google Pub/Sub verification, both stores' server APIs and credentials, receipt validation, cross-store normalization, store-specific lifecycle states, and the Capacitor purchase plugin (the service ships one). Cup gains: a vendor fee above the free tier, a third party holding purchase history, and the service's own transfer rules for one store account shared by two Cup accounts.

Building it, Cup adds on top: three verified ingress endpoints (Apple, Pub/Sub, Stripe), Google Cloud and App Store Connect API credentials as Worker secrets, reconciliation for missed notifications (Apple's notification history, Play's subscriptionsv2 reads), purchase acknowledgement on Play, and its own or a third-party Capacitor plugin for StoreKit 2 and Play Billing that passes `appAccountToken` and `obfuscatedAccountId`.

## Surprises

- Cup's apps are Capacitor shells, so the deciding SDK constraint is Capacitor support: Adapty's latest needs Capacitor 9, Qonversion's latest excludes it, RevenueCat's supports both.
- Stripe has no answer for App Store or Play purchases; its mobile offering is US-only link-out or Android in-app payments.
- Apple now lets the server set or replace `appAccountToken` after the purchase, which removes the main reason a self-built path needed the app to get the token right at purchase time.

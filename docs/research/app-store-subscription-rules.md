# What the App Store and Google Play require for selling a subscription (December 2026)

Research for [#584](https://github.com/cup-audio/cup/issues/584) on the map [Subscribe to a monthly minutes plan](https://github.com/cup-audio/cup/issues/582). Sources were read on 2026-12-11. Both stores changed their rules several times in 2025 and 2026 and are still changing them (a US Supreme Court case is argued in January 2027), so recheck every figure before building on it.

Cup's case: a one-person Austrian business, registered as a business, selling an auto-renewing monthly plan of generated narration minutes in the web app, the iOS app and the Android app, with users in the EU and elsewhere. Earnings are far below US$1M a year, so every small-developer rate applies once enrolled.

## Summary

| Question | App Store (iOS) | Google Play (Android) |
| --- | --- | --- |
| Must the app sell through the store's billing? | Yes, if the app sells the plan at all (3.1.1), except where linking out is allowed. | Yes, if the app sells the plan at all (Payments policy section 2), except in the alternative-billing and link programmes. |
| Store commission on a subscription bought in the app | Outside the EU: 15% in the Small Business Program (30% standard, 15% after a subscriber's first year). EU from 2026-10-01: 15% for Small Business Program members (26% standard). | US, EEA, UK since 2026-06-30: 10% service fee on auto-renewing subscriptions plus a 5% billing fee for Play Billing, so 15%. Rest of the world: the older 15% on subscriptions until the new fees roll out there (2027-09-30 for most countries). |
| Link out to the web checkout: US | Allowed, no entitlement needed, and currently no commission while the courts set one. | External content links programme: allowed, Play Billing not required; since 2026-10-01 10% on subscriptions bought within 24 hours of the link tap, plus a per-install fee only for app-download links. |
| Link out: EU / EEA | Allowed under the unified EU terms from 2026-10-01: 10% for Small Business Program members (15% standard) on sales within 7 days of the link tap; monthly sales reports; keep the chosen options for 12 months. | Either the external offers programme (10% on subscriptions within 24 hours, Play Billing not allowed alongside) or the billing choice programme (Play Billing must be offered alongside, 10% on subscriptions). Business registration required. |
| Link out: elsewhere | Not allowed, except the reader-app account link and region-specific entitlements; Cup is probably not a reader app. | UK, and from 2026-09-30 Australia and Japan: billing choice programme. Elsewhere not allowed yet. |
| May a web-bought plan unlock minutes in the app? | Yes (3.1.3(b) multiplatform services), but only if the plan is also sold as an in-app purchase in the app. | Yes: any app may be consumption-only, even when it sells nothing in the app. |
| May the app mention buying on the web? | US storefront: yes, with buttons and links. EU: yes, under the link-out terms. Elsewhere: no call to action in the app or its metadata. Outside the app (email): always. | A consumption-only app may say "go to our website" without a direct link; an app that sells in-app may not mention or link to other payment methods outside the programmes. Outside the app: always. |

## Apple App Store

### When in-app purchase is required

App Review Guideline 3.1.1, last updated 2026-10-16: "If you want to unlock features or functionality within your app, (by way of example: subscriptions, ...), you must use in-app purchase." A monthly minutes plan is a digital subscription, so selling it inside the app means In-App Purchase unless a link-out rule below applies. ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [2026-10-16 change log](https://developer.apple.com/news/?id=92th7e5i))

### Commissions outside the EU

The App Store Small Business Program charges 15% on in-app purchases for developers with no more than US$1M in proceeds in the previous and the current calendar year, new developers included; enrolment is by application. ([Small Business Program](https://developer.apple.com/app-store/small-business-program/)) The standard rate (30%, 15% for auto-renewing subscriptions after a subscriber's first year) does not matter for Cup once enrolled.

### United States storefront

- Guidelines 3.1.1(a) and 3.1.3 exempt the US storefront from the ban on "buttons, external links, or other calls to action" toward other purchasing methods; no entitlement is needed there. ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/))
- Commission on linked purchases: none today. Since the district court's contempt order of 2025-04-30 in *Epic v. Apple*, Apple may not charge a commission on US link-out purchases until the court approves one. The Ninth Circuit upheld that the 27% link-out fee violated the injunction but allowed a tailored commission on remand. In August 2026 Apple proposed to the district court 15% standard, 10% for partner programmes and renewals, and 5% for the Small Business Program; that proposal was pending on 2026-11-16. (Secondary report: [Tech Times, 2026-11-16](https://www.techtimes.com/articles/330796/20261116/apple-supreme-court-contempt-epic-says-27-link-fee-defied-order-solicitor-general-disagrees.htm); the August filing is [docket 1708](https://9to5mac.com/wp-content/uploads/sites/6/2026/08/Epic_Games_Inc_v_Apple_Inc__candce-20-05640__1708.0.pdf), not read because its text could not be extracted.)
- Supreme Court: *Apple v. Epic Games*, No. 25-1311, certiorari granted 2026-06-30 limited to question 1 (whether the 27% fee violated the injunction); Apple's application to stay the district court proceedings was denied 2026-08-13; argument is set for 2027-01-11. ([Supreme Court docket 25-1311](https://www.supremecourt.gov/search.aspx?filename=/docket/docketfiles/html/public/25-1311.html)) A decision, likely by mid-2027, and the remand can introduce a US link-out commission.

### European Union (unified terms from 2026-10-01)

Apple announced on 2026-08-18 a single set of EU business terms (Attachment 14 of the Apple Developer Program License Agreement), effective 2026-10-01. They replace the Alternative Terms Addendum and the StoreKit External Purchase Link Entitlement (EU) Addendum, remove the Initial Acquisition Fee and Store Services Fee, and replace the Core Technology Fee with a 5% Core Technology Commission that applies only to apps distributed outside the App Store. ([Apple Newsroom, 2026-08-18](https://www.apple.com/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/), [developer news](https://developer.apple.com/news/?id=gmws0jgp), [Apps in the EU](https://developer.apple.com/support/apps-in-the-eu/))

| Option for an App Store app in the EU | Standard | Small Business Program and other programmes | Subscriptions after year one |
| --- | --- | --- | --- |
| Apple In-App Purchase | 26% | 15% | 15% |
| Alternative payment processing in the app | 20% | 10% | 10% |
| Link out to the web (store services) | 15% | 10% | 10% |

Conditions, per [Apps in the EU](https://developer.apple.com/support/apps-in-the-eu/):

- The link-out commission applies to sales made within 7 days of the link tap.
- The developer tracks and reports alternative transactions to Apple monthly, within 15 days after month-end, and collects and remits taxes on sales it processes itself.
- A developer must keep the payment options it chose (In-App Purchase, alternative processing, linking out, or a combination) for 12 months.
- Child safety: no out-of-app offers for under-13s or in the Kids category; a parental gate for 13–17.
- Not settled by the page: whether an app may link out without also offering In-App Purchase, the exact entitlement name, and link placement and disclosure-sheet rules. Attachment 14 of the License Agreement is the binding text and was not read for this note.

### Rest of the world

Outside the US storefront and the regions with an External Purchase Link Entitlement, "apps and their metadata may not include buttons, external links, or other calls to action that direct customers to purchasing mechanisms other than in-app purchase" (3.1.1(a)). Developers may still tell their users about other purchase methods outside the app (3.1.3). ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)) Region-specific entitlements beyond the EU and US (for example Japan, South Korea) were not researched.

### Web-bought subscriptions in the iOS app

- 3.1.3(b) Multiplatform Services: apps "may allow users to access content, subscriptions, or features they have acquired ... on other platforms or your web site ... provided those items are also available as in-app purchases within the app." So the iOS app may honour a plan bought on the web, but only if it also sells the plan through In-App Purchase. ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/))
- 3.1.3(a) Reader apps (magazines, newspapers, books, audio, music, video) may skip In-App Purchase and may request the External Link Account Entitlement. Cup sells generation of narration from the user's own source material, which is a service rather than access to a content catalogue, so it probably does not qualify; App Review decides.
- 3.1.3(f) covers only free companion apps for VoIP, cloud storage, email and web hosting, so it does not apply.

## Google Play

### When Play Billing is required

The Payments policy requires Google Play's billing system for in-app purchases of digital goods "unless Section 3, 8, or 9 applies"; sections 8 and 9 allow alternative billing and leading users outside the app in eligible regions for enrolled developers; otherwise "apps may not lead users to a payment method other than Google Play's billing system". ([Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en))

### Fees since mid-2026 (US, EEA, UK)

On 2026-06-30 Google split its fee into a service fee, charged on every payment method including external links, and a billing fee charged only on Play Billing transactions. ([Android Developers Blog, June 2026](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html), [Understanding Google Play's lower service fees](https://support.google.com/googleplay/android-developer/answer/16954621?hl=en))

- Service fee on auto-renewing subscriptions: 10%; also 10% on everything within a developer's first US$1M of annual earnings.
- Billing fee for Play Billing: 5% in the US, UK and EEA. A subscription bought through Play Billing therefore costs 15%; through alternative billing or an external link 10%.
- Other (non-recurring) items: 20% for new installs, 25% for existing installs, lower in the Apps & Games programmes. Irrelevant to a subscription.
- Rollout: US, EEA, UK on 2026-06-30; Australia and Japan on 2026-09-30; South Korea, Turkey, South Africa on 2026-12-31; rest of the world on 2027-09-30. Until then other countries keep the older 15% subscription fee.

### United States: external content links programme

Enrolled US apps may link to a web checkout "in lieu of or alongside Google Play Billing". Since 2026-10-01 the developer reports transactions (free-trial $0 transactions included) through the external links APIs and pays fees on transactions within 24 hours of a link tap: 10% on subscriptions and on the first US$1M. Per-install fees (US$2.85 for apps) apply only to links that download another app. The link must tell the user its destination and purpose before leaving the app; the developer provides support, a dispute process and refunds. ([External content links programme, US](https://support.google.com/googleplay/android-developer/answer/16470497?hl=en))

### EEA: two routes

- External offers programme: link out (or use alternative billing without a choice screen); Play Billing and user choice billing may not be offered alongside. From 2026-06-04: 0% initial acquisition fee, 10% on auto-renewing subscriptions within 24 hours of a link tap, 10% on the first US$1M; transactions reported within 24 hours. The developer must be registered as a business, the app must not target only children, and the store listing must not mention purchases outside Google Play. ([External offers programme](https://support.google.com/googleplay/android-developer/answer/14372887?hl=en))
- Billing choice programme (EEA and UK from 2026-06-30, Australia and Japan from 2026-09-30): Play Billing must be offered alongside alternative billing or an external web link; 10% service fee on subscriptions, plus the 5% billing fee only when the user picks Play Billing; transactions reported within 24 hours. In the EEA, the external-link side of it runs through the external offers programme. ([Billing choice programme](https://support.google.com/googleplay/android-developer/answer/17161464))

### Web-bought subscriptions in the Android app

Google Play "allows any app to be consumption-only, even if it is part of a paid service": the app may let a signed-in user use what they paid for elsewhere without selling anything in the app. A consumption-only app may tell users about other purchase options without direct links ("Go to our website to upgrade your subscription"). An app that does sell digital items may not lead users to other payment methods outside the programmes above, though links to administrative pages are allowed if they never lead to a payment. ([Understanding Google Play's Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en))

## Consequences for Cup's options (input for the decision, not a decision)

- Web-only sales with consumption-only apps: allowed on Android everywhere (no link, a plain "subscribe on our website" text is allowed). Not allowed on iOS: 3.1.3(b) requires the plan to be sold as an in-app purchase too, unless App Review accepts Cup as a reader app.
- Selling in the iOS app means In-App Purchase at 15% (Small Business Program), with US and EU link-outs as an addition: US at 0% for now, EU at 10% on link-tapped sales within 7 days.
- On Android, a 10% route (link out or alternative billing) exists in the US, EEA and UK; Play Billing costs 15% there. Selling in the Android app needs the organisation Play account ([#362](https://github.com/cup-audio/cup/issues/362)).
- Each store-billed sale has the store as merchant of record, which collects VAT; each web sale leaves VAT (OSS) and refunds with Cup. Link-out programmes also add reporting duties (Apple monthly, Google within 24 hours).
- One subscription bought in three places means three sources of entitlement to reconcile (App Store Server Notifications, Play Real-time Developer Notifications, the web provider), each feeding the duration ledger.

## Open points

- Attachment 14 of Apple's License Agreement: whether an EU app may link out without also offering In-App Purchase, and the link presentation rules.
- The outcome of the US remand and of *Apple v. Epic Games* (argued 2027-01-11), which can add a US link-out commission.
- Whether App Review would treat Cup as a reader app.
- Apple and Google rules in other regions (Japan, South Korea, India) were not researched.

# Web payment providers for an Austrian seller of a monthly subscription

Research date: 2026-12-11, for [Which web payment providers fit an Austrian seller of a monthly subscription?](https://github.com/cup-audio/cup/issues/583) on the map [Subscribe to a monthly minutes plan](https://github.com/cup-audio/cup/issues/582). Sources are the providers' own pricing pages, documentation and legal pages, the providers' npm packages, and Austrian and UK tax authority pages, all read on the research date. Nothing was signed up for. Points marked _unverified_ were not confirmed by a primary source. This is not tax advice: the Austrian VAT points are for the grilling ticket and a tax adviser (Steuerberater) to confirm.

## Question

Compare Stripe Billing with merchants of record (Paddle, Lemon Squeezy, Polar and any other serious option) for selling a monthly minutes plan (for example €5 a month for 300 minutes) from Cup's web app on Cloudflare Workers: who handles EU VAT/OSS and invoices, fees at a €5 price point, recurring billing and renewal webhooks, customer self-service (cancel, change plan), refunds, and whether their SDKs and webhook verification run on Cloudflare Workers. Which constraints would rule each out for a one-person Austrian business?

## Answer

Four options remain viable: **Stripe Billing** (Cup is the seller and owns VAT), **Stripe Managed Payments** (Stripe's own merchant of record, sold through Link), **Paddle** and **Polar** (merchants of record). Creem and Dodo Payments are smaller merchants of record with credible pricing, listed for completeness. **Lemon Squeezy is ruled out**: it closed sign-ups on 2026-11-16 and stops processing on 2027-03-31.

| | Stripe Billing | Stripe Managed Payments | Paddle | Polar | Lemon Squeezy |
| --- | --- | --- | --- | --- | --- |
| Seller to the consumer | Cup | Stripe, shown as Link ("Sold through Link") | Paddle | Polar | Lemon Squeezy (Link, LLC) |
| EU VAT/OSS, invoices | Cup; Stripe Tax calculates (0.5%), Cup registers and files | Stripe, 80+ countries; Link sends receipts and invoices | Paddle | Polar | – |
| Fee formula (EUR card, standard) | 1.5% + €0.25, plus Billing 0.7%, optional Tax 0.5% | Stripe processing (1.5% + €0.25) plus 3.5%; Billing fee stacking _unverified_ | 5% + $0.50; "contact us" for prices under $10 | Starter 5% + $0.50, plus 1.5% for non-US cards; paid plans from $20/month lower it | 5% + $0.50 |
| Approx. fee on €5 | €0.36 (7%), €0.39 (8%) with Tax | €0.50 (10%), €0.54 (11%) if Billing stacks | ≈ €0.68 (14%) | ≈ €0.76 (15%) plus payout fees | n/a |
| Self-service | Customer portal: cancel, switch plan, payment method, invoices | Link website: cancel or update, payment method; Stripe customer portal also works | Customer portal: cancel, payment method, invoices; plan change only as a cancellation-flow offer | Customer portal: cancel, change plan, payment method, invoices | n/a |
| Refunds | Cup, any time, via API | Cup via API; Stripe may refund within 60 days, auto-approved by default | Cup requests via adjustments API; Paddle approves (auto under $400 if verified) | Cup via API; Polar may refund to prevent a chargeback; fees not returned | n/a |
| Workers SDK | `stripe` exports `workerd`/`worker` | same SDK | `@paddle/paddle-node-sdk` exports `workerd`/`worker` | `@polar-sh/sdk` is fetch-based; Workers support not stated (_unverified_) | n/a |
| Webhook verification | `constructEventAsync` with SubtleCrypto | same | HMAC-SHA256 over `ts:body`; SDK `unmarshal` | Standard Webhooks (HMAC-SHA256); SDK `validateEvent` | n/a |

The €5 figures assume a €5 gross card charge from an EEA consumer and a rate of roughly $1 ≈ €0.86 for the fixed USD parts; they are rough and ignore VAT. Whether a merchant of record's percentage applies to the VAT-inclusive amount is not stated on the pricing pages (_unverified_).

What decides between them is a trade:

- **Stripe Billing** is cheapest per transaction by a wide margin at €5, but makes Cup the seller to every consumer, so Cup owns VAT in every country it sells to, consumer-facing invoices, chargebacks and fraud. Inside the EU, while Cup's cross-border B2C sales stay at or under €10,000 a year, Austrian VAT rules apply to them (and the Austrian small-business exemption, up to €55,000 gross turnover, can cover them); above that it needs OSS returns. Outside the EU, countries such as the UK require VAT registration from the first consumer sale. The remedy is to restrict sales to the EU, or to add registrations later.
- **Merchants of record** cost roughly 2-2.5 times as much per €5 charge but take VAT, invoices, chargebacks and consumer support off a one-person business. Cup then sells only to the merchant of record (a B2B supply), which keeps Cup's own VAT position simple. Their fixed USD part (Paddle, Polar, Creem, Dodo) weighs heavily at €5.
- **Stripe Managed Payments** sits between the two: the merchant-of-record model at about 10% on €5, Austria is a supported business location, and an "AI as a service" tax code fits Cup. Its costs are that the buyer sees Link, not Cup, as the seller and on the card statement (`LINK.COM* …`), the integration must use Checkout or Payment Links (no custom domain, no Elements), and Stripe may refund within 60 days without asking.

Constraints that could rule an option out for Cup:

- **Lemon Squeezy:** closed to new sellers and shutting down; ruled out.
- **Stripe Billing:** ruled out only if Cup is not willing to own VAT compliance (registrations, OSS, UK and others) and consumer invoicing.
- **Stripe Managed Payments:** ruled out if Cup needs its own embedded checkout (Elements), a custom checkout domain, or Cup as the visible seller. Eligibility is decided by a Stripe review "by business type and region"; nothing found excludes a sole trader, but nothing confirms one either (_unverified_).
- **Paddle:** accepts individuals and sole traders, but asks prices under $10 to contact sales, restricts generative AI ("voice impersonations" prohibited) and infringing "content copying", and requires a domain review with public terms, privacy and refund pages. Converting third-party articles to audio may draw questions in review (_unverified_).
- **Polar:** "AI Content Generation tools (text, image, video, voice)" are a restricted category needing closer review; the 1.5% non-US card surcharge applies to most of Cup's European customers; payouts go through Stripe Connect Express, which supports Austria and individuals.

The App Store and Google Play rules for linking from the apps to a web checkout are out of scope here; the [Managed Payments mobile guide](https://docs.stripe.com/payments/managed-payments/set-up-mobile) notes that linking out from iOS is allowed only "in some countries".

## Stripe Billing (Cup as seller)

Pricing for an Austrian account ([Stripe pricing, AT][stripe-pricing]): standard EEA cards 1.5% + €0.25, UK cards 2.5% + €0.25, SEPA Direct Debit €0.35; Billing subscriptions 0.7% of subscription volume; Stripe Tax Basic 0.5% per transaction, Tax Complete from €80 a year. On €5: €0.075 + €0.25 + €0.035 = €0.36, plus €0.025 with Stripe Tax.

VAT and invoices: Cup is the seller. Stripe Tax calculates and collects tax but Cup holds the registrations and files returns; the Managed Payments comparison table lists indirect tax compliance for "other Stripe products" as "available with Tax", with Cup as the merchant ([Managed Payments overview][mp-overview]).

Self-service: the Stripe customer portal lets customers update billing details and tax ID, update payment methods, update, pause and resume subscriptions, cancel immediately or at period end, and view and pay invoices. Portal sessions are created by API and expire after 5 minutes unused; the portal cannot be shown in an iframe; a subscription using usage-based billing can be cancelled in the portal but not changed ([customer portal][stripe-portal]). A plain monthly price per plan avoids that restriction.

Workers: the `stripe` package 23.3.0 (published 2026-12-08) declares `workerd` and `worker` export conditions alongside `deno`, `bun` and `browser` ([npm registry][npm-stripe]). Cloudflare's announcement shows the pattern still used: `Stripe.createFetchHttpClient()`, `Stripe.createSubtleCryptoProvider()` and `stripe.webhooks.constructEventAsync(body, signature, secret, undefined, cryptoProvider)` ([Cloudflare blog, 2021-11-19][cf-stripe]). The current README documents only synchronous `constructEvent()` and the raw-body requirement ([stripe-node README][stripe-node]), so the async/Web Crypto path rests on the Cloudflare post and the package's export conditions.

## Stripe Managed Payments (Stripe as merchant of record)

What it is: Stripe's merchant-of-record product for "digital products such as SaaS, software and digital content"; it handles sales tax, VAT and GST compliance in more than 80 countries, fraud, disputes and transaction-level support ([overview][mp-overview]). The buyer sees Link as the merchant of record, purchases are labelled "Sold through Link", and the statement reads `LINK.COM* [your statement descriptor]` ([how it works][mp-how]).

Fee: 3.5% per successful transaction "in addition to your standard Stripe processing fees"; Billing and local payment methods are "available separately" ([Managed Payments page][mp-page], [Stripe pricing, AT][stripe-pricing]). Whether the 0.7% Billing fee is charged on top for subscriptions is _unverified_. Lemon Squeezy merchants who migrate get 1.5% until 2027-12-01 ([Lemon Squeezy migration][ls-migration]); Cup does not qualify.

Eligibility ([eligibility][mp-eligibility]): Austria (AT) is a supported business location. Access is decided by an eligibility review "considering factors such as business type and region"; Connect platforms and Express accounts are excluded. Products must be fully automated digital products sold directly to customers, with an approved tax code; the list includes `txcd_10105001` "Artificial Intelligence as a Service (AIaaS) - Cloud Based - Personal Use" and `txcd_10103000` SaaS personal use. Customers can buy from more than 195 countries except a restricted list (including China and Russia). Stripe may refund within 60 days of purchase "in certain cases, including to reduce chargebacks".

Integration limits ([overview][mp-overview], [how it works][mp-how]): Checkout or Payment Links only; not Elements with Checkout Sessions or advanced Payment Intents integrations; no subscription created outside Checkout or Payment Links; no one-off invoice items on a Managed Payments subscription; custom domains are not supported for Managed Payments checkout. Existing subscriptions cannot be switched to Managed Payments ([mobile guide][mp-mobile]).

Self-service and support: customers manage orders on link.com (history, cancel or update subscriptions, payment method, billing address); the seller can also offer the Stripe customer portal. Link sends receipts, invoices with PDFs, refund notices and certain subscription emails itself. Link support handles payment questions; if Stripe asks the seller for input and gets no answer within 48 hours, Stripe may refund without consent. Eligible refund requests are auto-approved by default, changeable in settings ([how it works][mp-how]).

Payment methods: cards, Apple Pay, Google Pay and Link globally, recurring supported; SEPA Direct Debit is in private preview; no PayPal ([how it works][mp-how]).

Workers: same `stripe` SDK and webhook verification as Stripe Billing; renewals arrive as the usual Stripe subscription and invoice events, and `checkout.session.completed` signals a completed checkout ([mobile guide][mp-mobile]).

## Paddle (merchant of record)

Fee: 5% + $0.50 per checkout transaction, no monthly fee; "for products under $10" Paddle invites a call for bespoke pricing; includes tax filing and remittance, fraud protection, chargebacks and buyer support ([Paddle pricing][paddle-pricing]). On €5: €0.25 + about €0.43 ≈ €0.68.

Sellers: individuals and sole traders sign up; business verification is skipped for them and the individual passes an identity check (personal details, date of birth, home address; ID and liveness via Sumsub if needed). A domain review must approve the website, which needs public terms, privacy and refund pages, before live checkout works ([identity verification][paddle-idv], [business verification][paddle-bizv], [go-live checklist][paddle-golive]).

Acceptable use (last updated 2026-04-13): "Paddle is built to serve software companies". Content generation is restricted, with prohibited items including "Voice Impersonations", deep fakes and content using a person's likeness without consent; products that infringe or enable infringement of copyright, including "content copying", are prohibited; "Virtual currency or stored value" is listed under trading and financial services ([Paddle AUP][paddle-aup]). Text-to-speech of user-supplied articles is not named either way.

Self-service: the customer portal shows payments and PDF invoices, updates payment methods and shows subscriptions; cancelling runs a cancellation flow that can offer a plan switch; authenticated portal links can be generated by API ([Paddle customer portal][paddle-portal]). A direct plan change in the portal is not documented on that page.

Refunds: the seller creates an adjustment with `action: refund`; "most refunds for live accounts have to be approved by Paddle", auto-approved when the account is verified and active and the amount is at most $400 and within the balance ([Paddle refunds][paddle-refunds]).

Workers: `@paddle/paddle-node-sdk` 3.13.0 (published 2026-12-01) declares `workerd` and `worker` export conditions ([npm registry][npm-paddle]). Webhooks carry `Paddle-Signature: ts=…;h1=…`, an HMAC-SHA256 over `ts:rawBody` with the destination's secret; the SDK's `paddle.webhooks.unmarshal(rawBody, secret, signature)` verifies it with a five-second tolerance ([Paddle signature verification][paddle-webhooks]). The docs do not mention Workers; manual verification with Web Crypto is plain HMAC-SHA256.

## Polar (merchant of record)

Fee ([Polar pricing][polar-pricing]): Starter free, 5% + $0.50; Pro $20/month, 3.8% + $0.40; Growth $100/month, 3.6% + $0.35; Scale $400/month, 3.4% + $0.30; organizations created before 2026-05-27 keep 4% + $0.40 plus 0.5% on subscriptions. All plans add 1.5% for non-US cards. Payouts pass Stripe's fees through: $2 per month with active payouts, 0.25% + $0.25 per payout, 0.25% (EU) currency conversion. On €5 with an EU card on Starter: €0.33 + about €0.43 ≈ €0.76.

Sellers: Polar pays out through Stripe Connect Express "to individuals and businesses"; Austria is a supported payout country ([supported countries][polar-countries]). Acceptable use (effective 2026-10-01): software and SaaS accepted; "AI Content Generation tools (text, image, video, voice)" and "Audio / music / chatbot generators" are restricted categories that get closer review; content generation that infringes copyright is prohibited ([Polar acceptable use][polar-aup]).

Self-service: the customer portal lets customers cancel and undo a cancellation, change plan (on by default), update payment methods and download or edit invoices (company name, tax ID, address); portal links are created only by API ([Polar customer portal][polar-portal]).

Refunds: full or partial via dashboard or API, up to the net amount excluding tax; "Payment fees aren't returned"; Polar may refund on its own to prevent a chargeback, which also cancels the subscription ([Polar refunds][polar-refunds]).

Workers: `@polar-sh/sdk` 1.6.0 (published 2026-12-07) declares `engines.node >=24` and version-pinned entry points such as `./2026-10`, with no `workerd` condition ([npm registry][npm-polar]); whether it runs on Workers is _unverified_. Webhooks follow Standard Webhooks: headers `webhook-id`, `webhook-timestamp`, `webhook-signature` with `v1,` + base64 HMAC-SHA256 of `id.timestamp.body`; the SDK helper is `webhooks.validateEvent(rawBody, headers, secret)` from `@polar-sh/sdk/2026-10`. Polar's docs warn that Cloudflare Bot Fight Mode blocks its webhook requests and must be turned off ([Polar webhook delivery][polar-webhooks]); that matters if Cup's zone has it on.

## Lemon Squeezy (ruled out)

The pricing page banner reads "Lemon Squeezy is no longer accepting new sign-ups and will shut down on March 31, 2027" ([Lemon Squeezy pricing][ls-pricing]). The migration docs set the dates: sign-ups closed 2026-11-16, processing including renewals stops 2027-03-31, no extensions, and the recommended destination is Stripe Managed Payments ([Lemon Squeezy migration][ls-migration]).

## Other merchants of record

- **Creem** (Armitage Labs OÜ, Estonia): 3.9% + $0.40 per successful transaction, no international card fees, payouts on the 1st and 15th ([Creem pricing][creem-pricing]). On €5 ≈ €0.54. Acceptable use, eligibility and Workers support not researched.
- **Dodo Payments:** 4% + $0.40, plus 1.5% for cards outside the US and 0.5% for subscriptions; a $5 fee on payouts under $1,000 per the FAQ ([Dodo pricing][dodo-pricing]). On €5 ≈ €0.65. Not researched further.

Both are younger and smaller than Paddle or Stripe; the comparison above does not depend on them.

## Austrian and foreign VAT background (Stripe Billing only)

- Small-business exemption: since 2025-01-01 the Austrian Kleinunternehmergrenze is €55,000 gross turnover (previously €35,000), with a 10% tolerance within the year ([USP: Kleinunternehmen][usp-kleinunternehmen]).
- Electronically supplied services to consumers are taxed where the consumer is, except that a business established in only one member state whose cross-border B2C sales stay at or under €10,000 a year taxes them where it is established; the One-Stop-Shop is the optional way to declare other member states' VAT ([USP: elektronisch erbrachte Dienstleistungen][usp-esd]).
- UK: a non-UK business supplying digital services to UK consumers "will need to register for UK VAT", with no threshold mentioned ([GOV.UK][gov-uk-digital]). Other non-EU countries with similar rules were not researched.

With a merchant of record, Cup's customer is the merchant of record, not the consumer; how Cup's supply to a foreign merchant of record is treated (reverse charge, and whether it counts towards the Kleinunternehmergrenze) is for a tax adviser (_unverified_).

## Open points for the grilling ticket

- Whether Stripe Managed Payments accepts Cup on review, and whether Billing's 0.7% stacks on its 3.5%.
- Whether Paddle and Polar accept article-to-audio narration under their AI content restrictions, and what bespoke Paddle pricing under $10 looks like.
- Whether Cup will own VAT (Stripe Billing) or pay roughly 3-8 percentage points more to hand it off.
- Whether showing Link, not Cup, as the seller (Managed Payments) is acceptable.

[stripe-pricing]: https://stripe.com/at/pricing
[mp-overview]: https://docs.stripe.com/payments/managed-payments
[mp-how]: https://docs.stripe.com/payments/managed-payments/how-it-works
[mp-eligibility]: https://docs.stripe.com/payments/managed-payments/eligibility
[mp-mobile]: https://docs.stripe.com/payments/managed-payments/set-up-mobile
[mp-page]: https://stripe.com/managed-payments
[stripe-portal]: https://docs.stripe.com/customer-management
[stripe-node]: https://github.com/stripe/stripe-node
[cf-stripe]: https://blog.cloudflare.com/announcing-stripe-support-in-workers/
[npm-stripe]: https://registry.npmjs.org/stripe/latest
[paddle-pricing]: https://www.paddle.com/pricing
[paddle-idv]: https://www.paddle.com/help/start/account-verification/what-is-identity-verification
[paddle-bizv]: https://www.paddle.com/help/start/account-verification/what-is-business-verification
[paddle-golive]: https://developer.paddle.com/build/set-up-checklist
[paddle-aup]: https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle
[paddle-portal]: https://developer.paddle.com/concepts/customer-portal
[paddle-refunds]: https://developer.paddle.com/build/transactions/create-transaction-adjustments
[paddle-webhooks]: https://developer.paddle.com/webhooks/signature-verification
[npm-paddle]: https://registry.npmjs.org/@paddle/paddle-node-sdk/latest
[polar-pricing]: https://polar.sh/resources/pricing
[polar-countries]: https://polar.sh/docs/merchant-of-record/supported-countries
[polar-aup]: https://polar.sh/docs/merchant-of-record/acceptable-use
[polar-portal]: https://polar.sh/docs/features/customer-portal
[polar-refunds]: https://polar.sh/docs/features/refunds
[polar-webhooks]: https://polar.sh/docs/integrate/webhooks/delivery
[npm-polar]: https://registry.npmjs.org/@polar-sh/sdk/latest
[ls-pricing]: https://www.lemonsqueezy.com/pricing
[ls-migration]: https://docs.lemonsqueezy.com/migration
[creem-pricing]: https://www.creem.io/pricing
[dodo-pricing]: https://dodopayments.com/pricing
[usp-kleinunternehmen]: https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html
[usp-esd]: https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/umsaetze-mit-auslandsbezug/grenzueberschreitende-dienstleistungen/elektronisch-erbrachte-dienstleistungen_telekommunikations_rundfunk--und-fernsehdienstleistungen.html
[gov-uk-digital]: https://www.gov.uk/guidance/the-vat-rules-if-you-supply-digital-services-to-private-consumers

# Require active grant access for trial audiobooks

Trial audiobook links used to let anyone with the link read prepared text and replay completed audio, even after the conversion grant expired or was revoked. The user chose to restrict this access to holders of a session for the owning grant, for as long as that grant is unexpired and unrevoked.

## Decision

- Require a valid session for the conversion's owning grant for audiobook JSON, segment state and media delivery. A link alone, another grant's session, or account sign-in alone does not authorize trial audiobook access.
- Consult the authoritative grant state on each request. Expiry and revocation block reading, replay, generation and preparation retries through the audiobook API, including HEAD, range and conditional media requests.
- Keep allowing reading and replay when duration is exhausted or fully reserved. New synthesis still requires enough available duration; replay does not consume allowance again.
- Keep grant inspection available to holders of an otherwise valid session, so the client can explain grant expiry or revocation. This does not authorize reading its audiobooks or listing all its conversions.
- Permit credentialed CORS only for the configured application origins. Media requests carry a [signed media URL](0108-authorize-media-and-position-requests-with-stateless-signed-urls.md) instead of a cookie, and its principal still passes these checks on every request.
- Serve audiobook responses with `private, no-store`. The one exception is successful cover responses, which the browser caches for a day ([ADR 0013](0013-cache-cover-images-in-the-browser-for-a-day.md)), so a cover can stay visible from a device's cache for up to a day after the grant ends. Every request that reaches the Worker still runs the checks above.
- Keep stored artifacts and the existing duration accounting. Already reserved synthesis may finish and reconcile normally. Expiry or revocation neither refunds spent allowance nor deletes artifacts.

## Considered options

- **Link-only reading and replay**, the earlier rule: the link was enough to read and play completed audio, and access survived grant expiry and revocation. Dropped because sharing a link shared access indefinitely.

## Consequences and verification

Sharing an audiobook link no longer shares access; recipients must first open the owning trial link to establish their own grant session. The rule applies to existing and new trial conversions because authorization is enforced at delivery rather than recorded as a per-conversion visibility flag. Account-owned audiobooks keep their own ownership checks.

The Worker checks authorization before accessing audiobook storage. Tests cover missing, invalid and foreign grant sessions; expired and revoked grant states; reading and media delivery with exhausted allowance; HEAD, byte ranges and conditional ETags; credentialed CORS; and grant-validation failures. Worker integration tests verify that revoking a grant blocks subsequent audiobook and audio requests. Browser tests verify that trial holders can read and play while readers without the owning grant session cannot.

Access checks apply to subsequent requests and cannot retract text or audio already delivered or stop playback of bytes already buffered. See [authentication and authorization](../architecture/authentication.md#trial-access) for current request behavior.

# Authorize media and position requests with stateless signed URLs

The web player, the Android and iOS apps and the native players load the narration track and the cover image with plain `<audio>` and `<img>` elements, which cannot send the listener's bearer token, and the Android app saves the listening position from a native player that does not hold the listener's session. Signed media URLs came with the single narration track in [cup-audio/cup#73](https://github.com/cup-audio/cup/pull/73), the day-anchored issue time with the cover cache in [cup-audio/cup#101](https://github.com/cup-audio/cup/pull/101) ([ADR 0013](0013-cache-cover-images-in-the-browser-for-a-day.md)), and signed position URLs with the native Android player in [cup-audio/cup#401](https://github.com/cup-audio/cup/pull/401) (CUP-41, CUP-71). This decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)).

## Decision

- **A stateless token in the URL.** The listener API hands out URLs whose `token` query parameter is an HMAC, under `MEDIA_URL_SIGNING_KEY`, over one audiobook, one principal (the account or grant that owned the audiobook when the URL was issued), an expiry and an optional purpose. Nothing is stored per URL.
- **The token proves issuance, not access.** Every request re-checks the principal's current access authoritatively, so a URL works only while its principal still owns the audiobook as an active account or an unexpired, unrevoked grant.
- **A purpose binds a token to its routes.** A token without a purpose is a media token and authorizes only the media routes; a `"position"` token authorizes only the listening-position route and is issued to accounts only. The purpose is added to the payload last, so media tokens stay byte-identical to those issued before purposes existed.
- **Issue time is the start of the UTC day.** Within one UTC day the same audiobook, resource and principal get a byte-identical URL, which lets browsers cache cover images (ADR 0013), and every URL stays valid for at least 24 hours after it is handed out.

[Signed media URL](../architecture/authentication.md#signed-media-url) and [signed position URL](../architecture/authentication.md#signed-position-url) describe the verification order, the answers and the cross-origin policy.

## Considered options

- **Cookies.** Rejected: the apps embed media from their own origins (`https://localhost`, `capacitor://localhost`), and the Android native player fetches outside the WebView, so a cookie would not reach the Worker.
- **Stored per-URL tokens.** Rejected: every handed-out URL would be a row to write, look up and expire, while access is re-checked on every request anyway.

## Consequences

- A leaked URL works for anyone until it expires, but only while its principal keeps access; sign-out does not revoke it, and rotating the signing key is the only way to revoke every URL at once.
- Changing the token encoding or payload order breaks the browsers' cover cache for one day.

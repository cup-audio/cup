# Navigation and data rules

Rules the web app's routing, data fetching and account session code follow for reasons the code cannot show. [Web application screens](../../../docs/architecture/web-app.md) describes the routes, the query cache and where screens load; [authentication](../../../docs/architecture/authentication.md#client-session-lifecycle) describes the account session lifecycle and [resuming a conversion after sign-in](../../../docs/architecture/authentication.md#resuming-a-conversion-after-sign-in).

## Router and history

- **A reload of the masked Add dialog opens it again.** The mask in [`createAppRouter`](../src/app/global-providers.tsx) keeps `unmaskOnReload` false, so the URL bar shows `/recent` while the history entry still holds `/recent/add`.
- **One close per dialog route.** Several events can ask to close a dialog over Recents, such as the Add dialog's Cancel and its successful start, but only one may move the history. The system Back gesture leaves without closing, and the Add dialog's start can still succeed afterwards, so a close once the router has left the dialog does nothing ([`useCloseRecentsDialog`](../src/app/use-close-recents-dialog.ts)).
- **The account dialog cannot be left while a deletion or recovery step runs**, because leaving would lose the return from Google or Apple, which comes back to the dialog's URL. Its Close button takes the initial focus, because the first tabbable button can be a step such as "Confirm recovery", which one Enter would run; the "Delete account?" step focuses its email field instead, whose button stays disabled until the field holds the account's email address, compared without case or surrounding spaces. Both steps close with a close icon beside the title, as the Add sheet does, and closing the "Delete account?" step closes the whole dialog and drops a pending deletion challenge ([account dialog](../src/routes/_shell.recent.account.tsx)).
- **A deletion resumes once, on the return from the fresh sign-in.** The "Delete account?" step opens on its own when this tab holds a deletion challenge for the signed-in account, or one whose sign-in landed in another Cup account, for which it shows the provider's mismatch copy and confirms nothing. A challenge that leaves the choice to the listener, such as an Apple-linked account's, shows one button per accepted method, Apple first, and the sign-in starts from that button; a challenge counts as returned from the sign-in only once it records the chosen method. On the web it confirms the challenge it found when it opened after the redirect back, never one it started itself, since the browser resolves the sign-in before it leaves the page; in the mobile apps the sign-in completes in place, so it confirms once that sign-in has finished ([account auth](../src/platform/account-auth.ts)). Either way it confirms once the page has settled, with no query fetching and its images loaded, since scheduling blocks the account and anything Recents still loads behind the dialog would fail with 403; the server accepts it only after a fresh sign-in, so a challenge left from an abandoned sign-in fails with an error and a "Try again" button instead of deleting ([delete account confirmation](../src/app/components/delete-account-confirmation.tsx)).
- **The account recovery page does not finish a dialog's deletion.** A deletion begun in the account dialog but not confirmed stays stored for this tab, and the recovery page must not offer to confirm it ([account settings](../src/app/components/account-settings.tsx)).

## Starting a conversion

- **A source URL form takes a shared URL only when it can submit it**, not while a start is pending or a rate limit counts down, so the guard in `onSubmit` cannot drop it; the share waits until the form can submit ([source URL form](../src/app/components/source-url-form.tsx)). The home page's form waits until auth settles, because a signed-in listener may still be redirected to the Add dialog, which takes the shared URL instead, and a closing Add sheet leaves it for the next form.
- **A rate limit never resubmits on its own.** When it expires, the start form enables a manual retry and never submits a saved URL automatically ([rate limit](../src/data-fetching/rate-limit.ts)).

## Failures

- **Toast unless the screen shows the failure in place.** The [query client](../src/data-fetching/query-client.ts) shows a failed mutation, and a failed refetch of shown data, with a toast; a query without data throws to its route's error screen instead. A query or mutation whose component shows the failure in place sets `meta.errorDisplay: "inline"`, or the failure shows twice.
- **One toast per failing query.** The toast's ID is the query's, so a poll that keeps failing while the connection is down shows one toast, which closes once the query succeeds.
- **Wording.** Server failures, lost connections and app bugs carry no message meant for users; a server failure shows the reference that finds it in Sentry ([errors](../src/errors.ts)).
- **The player's audiobook request bypasses the audiobook query**, because a failed query that has data always shows a toast. `fetchAudiobookForPlayer` in the [reader data](../src/data-fetching/reader.ts) resolves to `null` when the conversion no longer exists, which the player shows in place, toasts any other failure itself, and shares a response with the page through the cache.
- **History membership never polls.** Whether the signed-in account's history lists a conversion tells the account's own conversion from a trial one the listener can also open; the lookup loads further history pages until it finds the conversion or runs out, and is `false` until then ([account history](../src/data-fetching/account-history.ts)).

## Deleting a conversion

`useDeleteConversion` in the [reader data](../src/data-fetching/reader.ts) and the [detail view](../src/routes/_shell.audiobooks.$conversionId.tsx) order the steps so that no screen shows or requests the deleted track; any new query that holds a conversion must be stopped or dropped in the same order.

1. Confirming releases the track from the player host before the request, so nothing plays a track being deleted. The dialog gives Cancel the focus, and Escape cannot abandon a deletion that runs.
2. The detail view stops polling the audiobook before the request, since a poll answered during or after the deletion would find the track gone and report a failure.
3. A conversion already gone counts as deleted; any other failure shows in the dialog in place of a toast.
4. The cached history pages drop the conversion before the page is left, so Recents never renders it from the cache. Dropping it cancels history requests in flight, because one sent before the deletion would put the conversion back.
5. The page is left before its audiobook query is dropped, so the page cannot request the deleted audiobook again; the account's queries are invalidated last.
6. "Track deleted." is announced once the dialog is gone, because the open dialog hides the rest of the page from screen readers.

Scheduling account deletion blocks the account, so only the account snapshot is requested again before the sign-out clears the cache; a recovery invalidates every account query, so Recents behind the account dialog lists the history it failed to list for the blocked account ([account confirmation](../src/data-fetching/account-confirmation.ts)).

## Account session

- **Auth changes reach only the states that handle them**, so changes Supabase reports during sign-out are ignored without unsubscribing ([account session machine](../src/auth/account-session-machine.ts)).
- **Effect placeholders are typed `void`.** The facade provides the machine's effects through `machine.provide(...)`; a placeholder that only throws would infer `never`, which `provide` would then require.
- **App state reports favour the newer change.** [`watchAppState`](../src/platform/account-auth.native.ts) drops the state it read once a change was reported meanwhile.
- **The detail view needs no `beforeLoad`.** The audiobook request waits for any session itself (`requestApi("optional")`), and grant-session access must not wait on account auth initializing when no account is signed in.
- **Recents keeps only the subject in its route context**, because query options built there would outlive an account switch.
- **Google is the only sign-in method offered until account auth initializes**, since the methods come from the auth configuration it loads.
- **A share at app start treats failing auth as signed out**, like the home page, because the restored session is not known yet ([bootstrap](../src/bootstrap.tsx)).

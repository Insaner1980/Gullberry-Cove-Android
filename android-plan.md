# Gullberry Cove for Android

Implementation plan, 28 December 2026. No Android app or store configuration has been created as part of this plan.

**Goal.** Release a free Android version through Google Play, with Google AdMob and a single permanent purchase that removes all ads. Keep the existing web releases and their saves independent.

**Recommendation.** Package the current TypeScript game inside a small Kotlin app. Offer one optional rewarded ad at the first rescue that would cost coins in each ordinary attempt. Owners get that same rescue instantly, including offline after the purchase has been verified. This gives the purchase a visible benefit without interrupting play or making unlimited rescues free.

## Project boundaries

Keep two independent projects. The Android project must build, run and pass its tests with the browser project absent.

| Location | Role |
| --- | --- |
| `C:\Dev\Gullberry Cove` | Existing browser and portal game. Read-only reference for the initial import. |
| `C:\Dev\Gullberry Cove Android` | Android Studio project root. Keep the Gradle wrapper, settings and this plan here. |
| `app/` | Kotlin app, WebView host, Android resources, AdMob, consent and Google Play Billing. |
| `game/` | Android project's own TypeScript game, assets, npm lockfile, Vite configuration and game tests. |

### Initial import and future updates

1. At implementation time, take a one-time copy from the current local browser game. Inspect its working tree first. The local version may include edits and assets missing from Git. Record the source revision and any additional imported changes in the Android project.
2. Copy the game sources, HTML entry point, public assets, required configuration, npm manifest and lockfile, and relevant tests and helpers into `game/`. Include the loading logo referenced by `index.html`. Check the actual asset paths before building. Leave out Git metadata, credentials, installed dependencies, previous builds, marketing files, reports and the archived game.
3. Adapt only the Android copy. Keep the browser project's source, Vite profiles, npm scripts, tests and release files untouched. Do not link the folders, read a sibling build from Gradle or copy files from the browser game automatically during a build.
4. For later fixes or new levels, review the changes against the last import, port the relevant changes deliberately and rerun Android checks. Preserve Android-specific controls, purchase handling and saves. Changes in either project do not propagate automatically.

Local source links below point to the original browser implementation for reference. After import, edit the corresponding files under `game/` in this project.

## 1. What the player sees

| Situation | Free version | After buying Remove ads |
| --- | --- | --- |
| Launch, island, active puzzle, win, daily challenge | No ads | No ads |
| Rescue already free under the game rules | Keep the free rescue | Keep the free rescue |
| First rescue that would cost coins in this attempt | Offer **Watch an ad to put three back** if ready, alongside existing choices | Show **Put three back for free** immediately in place of both the ad and coin charge |
| Later rescues in the same attempt | Existing coin prices | Same coin prices |
| No ad available or player skips it | Keep the coins, offer retry and any affordable coin rescue | The included rescue never depends on ad availability |
| Settings | **Remove ads** with the local Play price and **Restore purchase** | **Ads removed** and no purchase prompt |

Always keep the free retry. No banners, automatic interstitials, launch ads or purchase pop-ups after a loss. The placement and limit are proposals for Android only. With voluntary ads alone, some players may never see an ad. Check whether testers understand the value of the purchase before launch.

Suggested store and in-game wording before purchase

> Remove ads with one payment. Once per attempt in regular levels, put three tiles back without watching an ad or spending coins. This is in addition to any free rescue the level already gives you.

### Map the offer to the current rules

The [rescue screen](../Gullberry%20Cove/src/ui/play.ts) already bypasses rewards in the daily challenge. Its ad button currently requires CrazyGames Full or GamePix. Adding a platform adapter alone will leave that button hidden on Android.

Use the existing [rescuePrice and saved rescue count](../Gullberry%20Cove/src/save/progress.ts). The offer applies to the first priced rescue, even if the player has no coins.

```ts
const firstPricedRescue = rescuePrice(level, 0) === 0 ? 1 : 0
const eligible = !daily && price > 0 && rescues === firstPricedRescue
```

- At level 8 the first rescue stays free for everyone. The second can use the offer. At level 11 the first rescue can use it immediately.
- A successful ad or owner rescue calls the existing `rescue(0)` once. It returns three tiles, records assistance, increments the count and saves through the normal move path. A coin rescue at the same opportunity also advances the count.
- Skipping or failing an ad spends nothing. Reloading the board preserves the count. Retrying starts a new attempt. No new save field or change to difficulty is needed.

## 2. First build a playable offline app

The browser game separates platform services through [Vite](../Gullberry%20Cove/vite.config.ts) and [Platform](../Gullberry%20Cove/src/platform/platform.ts). Reuse those patterns in the Android copy. Preserve the rules, artwork, WebGL and 2D painters, workers, sound and HTML controls.

1. In `game/`, add an Android Vite mode, `src/platform/android.ts` and an npm build command producing `game/dist/android/` relative to the project root. Select the adapter through `#platform`. Keep the relative base and bundle the loading logo, fonts, sound, images and worker scripts. Exclude portal SDKs and [web packaging](../Gullberry%20Cove/scripts/package.ts) from the Android build.
2. Create the Kotlin application module in `app/` with one activity and AndroidX WebKit. Have Gradle build the local `game/` project and sync only its fresh `dist/android/` output into generated app assets before packaging. Use [WebViewAssetLoader](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content) at a stable HTTPS origin such as `https://appassets.androidplatform.net/assets/index.html`. The app must start in airplane mode on its first run.
3. Enable JavaScript and DOM storage for the bundled game. Keep [browserStore](../Gullberry%20Cove/src/platform/platform.ts) and the [existing save and backup](../Gullberry%20Cove/src/save/store.ts) on the same origin across updates. A browser island does not transfer automatically. Clearing app data or uninstalling can lose the island. Restoring a Play purchase restores the paid benefit only.
4. Restrict game navigation and resource requests to packaged content, including the game's own image blobs. Reject missing local paths without falling through to the network. Disable file access and release WebView debugging. Use an [origin-restricted message listener](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge) for the main frame only. Validate named actions and payloads. Keep purchase tokens, credentials and ad SDK calls out of JavaScript. If the bridge is unavailable, keep play and saves working and explain unavailable services in Settings.
5. In [main.ts](../Gullberry%20Cove/src/main.ts), combine background, dialog and native overlay pause states. Resume input, sound and combo timing only when all pauses clear. Back closes the top [sheet](../Gullberry%20Cove/src/ui/sheet.ts), then follows the game's home action, then leaves the app from the island. Respect cutouts, gesture areas and rotation.
6. Test [Save photo](../Gullberry%20Cove/src/ui/photo.ts) early. It currently clicks an HTML download link. If WebView cannot save it, send only the generated JPEG through a bounded export action and use Android's system document picker. Preserve cancellation and avoid broad storage permissions.

**Milestone.** Install a debug APK on a physical phone. Finish a level offline, force-close mid-board, reopen, rotate, save a postcard and install an update over the same app. Verify progress and audio before introducing payments or ads. Check the ES2023 build, module workers and both painters against the oldest supported WebView.

## 3. Make the purchase authoritative before enabling ads

Create one [non-consumable one-time product](https://developer.android.com/google/play/billing/one-time-products) in Play Console. Suggested ID `remove_ads`, permanent buy option, no subscription and no consumption. Confirm the permanent application ID, selling countries and base price before configuring production. Show the formatted Play price in [Settings](../Gullberry%20Cove/src/ui/settings.ts). If unavailable, disable checkout and allow retry. Never hard-code a currency or price.

| Ownership state | Android behaviour |
| --- | --- |
| Checking or Play unreachable | Start the game immediately. Suppress ads and duplicate checkout. Honour a previously verified local purchase offline. Without a verified purchase, keep the ordinary free and coin choices. |
| Confirmed unowned | Allow purchase and, separately, check eligibility for ads. |
| Checkout open or payment pending | Suppress ads and repeat checkout. Explain pending payment. Grant no new benefit until verified. |
| Verified owner | Persist the benefit privately outside the island save. Remove ad controls, discard preloaded ads, ignore late loads and redraw any open rescue screen. |
| Cancelled checkout or failed payment | Return to the last verified state. Allow another attempt without changing progress. |
| Confirmed loss of ownership | Clear the cached benefit after authoritative reconciliation. Recheck ad eligibility. A timeout alone never revokes ownership. |

1. Follow the [Play Billing integration guide](https://developer.android.com/google/play/billing/integrate). Query current purchases on connection, foreground return and **Restore purchase**. Handle purchase callbacks and already-owned responses through the same reconciliation path. Reinstalling on the same purchasing Play account must restore access without another charge.
2. Recommended production design per [Google's verification guidance](https://developer.android.com/google/play/billing/security) is a small verification service. Validate the token against Google Play for the expected package, product and completed purchase. Store the grant once per token and return the same result on retries. Keep service credentials server-side. Do not send island data or log purchase tokens. This adds hosting and maintenance to budget before release.
3. Grant only verified `PURCHASED` transactions. Acknowledge promptly after granting, with durable retries inside Google's three-day window from completion. Never acknowledge `PENDING` or consume `remove_ads`. Recover after process death between payment and delivery.
4. Reconcile cancellations, refunds and revocations against the [one-time purchase lifecycle](https://developer.android.com/google/play/billing/lifecycle/one-time). Recheck Play state on notifications and restore. Keep cached ownership out of device backup and separate from **Start over**.

**Milestone.** With [Play license testers](https://developer.android.com/google/play/billing/test), prove success, cancellation, declined and delayed payments, duplicate callbacks, interrupted verification, acknowledgement retry, restore on a second device, offline restart, reset and revocation. No real charge is needed.

## 4. Connect AdMob only for eligible free players

1. Confirm the actual audience before configuring advertising. If children are in scope, apply [Play Families requirements](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en) to SDK selection, age handling, identifiers and ad requests. Review the merged manifest. Do not request location for this game.
2. Create an AdMob Android app and one rewarded unit. Configure privacy messages. Refresh [UMP consent information](https://developers.google.com/admob/android/next-gen/privacy) on launch, show required forms at a safe break and expose **Privacy options** in Settings when required. Never interrupt a running board. A purchase and privacy consent are separate decisions.
3. Require confirmed non-ownership, permitted audience settings and `canRequestAds()` before [initializing the ads SDK](https://developers.google.com/admob/android/next-gen/quick-start) or loading ads. Initialize once on a background thread. Recheck before showing. Invalidate loaded ads on purchase or permission changes. A verified owner must generate zero ad requests, including on cold start.
4. Preload at most one [rewarded ad](https://developers.google.com/admob/android/next-gen/rewarded) when a priced rescue becomes relevant. Show it only after an [explicit choice with the reward stated](https://support.google.com/admob/answer/7313578?hl=en). Refresh affected controls when native readiness changes without replacing the board or stealing focus.
5. Allow one request per active rescue at a time. Associate responses with the request and round. Record the SDK's earned reward separately from dismissal. Closing alone pays nothing. Deliver a valid reward once when control returns. Reuse the [existing reward contract](../Gullberry%20Cove/src/platform/reward.ts) where applicable. Recover controls on failure or timeout and ignore duplicate or stale responses.

**Milestone.** Use [Google demo ads or registered test devices](https://developers.google.com/admob/android/next-gen/test-ads). Check earned, skipped, no fill, load failure, lost connectivity, double tap, background and return, changed privacy choices and purchase while an ad is ready. Verify the owner path with ad request counters and the same full shelf, including offline.

## 5. Release checks

- **Game tests.** Adapt the [platform tests](../Gullberry%20Cove/tests/unit/platform.test.ts) and [full-shelf test pattern](../Gullberry%20Cove/tests/e2e/portal.spec.ts) in `game/` for the Android build with a fake bridge. Cover levels 10 and 11, no coins, a second rescue, reload, retry, daily play and owner transitions.
- **Independent build.** From a clean checkout of the Android project alone, run `npm ci`, type checking, lint, unit tests, content validation and Android-mode browser tests in `game/`. From the project root, run Gradle unit tests, lint, device tests and the release bundle build. Verify the app contains the local game and no portal SDKs. Browser release packaging is outside this workflow.
- **Devices.** Check a phone and tablet in portrait and landscape. Test 320 dp width, 200% system font scale and both together, plus the game's Large text option. Verify actual WebView text scaling, scrolling, reachable retry and purchase controls, TalkBack labels, touch targets, system bars, vibration and mute. Play a late board with sound and check heat and frame pacing.
- **Toolchain.** At planning time Google lists [target API 36 or higher for new phone apps](https://developer.android.com/google/play/requirements/target-sdk), and the [GMA Next-Gen setup](https://developers.google.com/admob/android/next-gen/quick-start) lists minimum API 24. Recheck these limits and compatible stable [Ads](https://developers.google.com/admob/android/next-gen/rel-notes) and [Billing](https://developer.android.com/google/play/billing/release-notes) versions at implementation and before submission. Confirm the minimum supported device with the WebView test.
- **Play and AdMob.** Prepare the signed Android App Bundle, Play App Signing, English listing, device screenshots, age rating, target audience, ads declaration, purchase description, public privacy policy and [Data safety answers including SDKs](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en). Publish the AdMob entry in the developer website's root `app-ads.txt`, link the store listing when available and track [verification and app readiness](https://support.google.com/admob/answer/14538460?hl=en) separately from Play approval.
- **Rollout.** Verify the Play-installed build on the internal track with license testers and test devices. Meet any further testing requirements shown for the account. Check production IDs, signing, version code and removal of debug overrides before the first production release. Record the tested build, device, WebView version, purchase results and ad request counts. Treat real ad serving as unverified until AdMob approves the app and serving is observed.

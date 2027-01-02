# Gullberry Cove

## English Play listing draft

**Short description**

Match three finds at a time and bring a little island back to life.

**Full description**

There’s a hole in the boathouse roof, the windmill has stopped and the shore is quiet. Start with a pile of things left behind.

Tap a tile to put it on your shelf. Three of a kind disappear. Space is tight, so look under the top layer and leave room for the third match. If the shelf fills up, you can always try again for free.

Each finished puzzle brings another part of Gullberry Cove back to life. Mend the finds, meet the islanders and see what they ask for next. Visit other islands, choose decorations and save a postcard of your favourite season.

Play a daily puzzle without helpers, or take your time with the regular levels. Regular puzzles work offline. Your island is saved on this device. Uninstalling or clearing app data can erase it.

**Add only when enabled and tested**

The first ten levels are ad-free. From level 11 you can watch an ad to put three tiles back once per regular attempt, spend coins or retry for free. From level 15 an ad may appear when you move to the next regular level after a win. These breaks are at least five wins apart and can start only five minutes or more after the previous ad. There are no banners, island ads or daily challenge ads.

**One-time product**

Gullberry Cove Premium

One payment removes all ads permanently. Moor the exclusive Golden Sail in your cove. Put three tiles back for free once per regular attempt in addition to any free rescue the level gives you. Later rescues still cost coins. Receive 500 welcome coins once per local save. Starting over keeps the gift marked as claimed. Restoring Premium restores the permanent benefits. It does not replace spent coins or restore local progress.

## Privacy notice draft for the configured release

Gullberry Cove stores your island, settings and a backup save locally on this device. Browser progress is separate. Start over erases your island and keeps your preferences and any verified purchase. When you choose Save photo, Android lets you pick where to save the JPEG. Share photo sends the postcard to the app you choose. Finnvek does not receive your postcard or island.

Google Play handles payment. The app checks and acknowledges purchases directly with Play, including automatic checks on return to the game and retries in the background. The app keeps a private offline ownership flag and records the welcome gift in your local save. Restoring Premium to a fresh save can grant another gift. Finnvek does not run a purchase server. Order details may be available to the developer in Play Console for support and refunds.

When ads are enabled for eligible players, Google’s consent and advertising services may process IP addresses, approximate location derived from IP, identifiers, interactions and diagnostics for advertising, reporting and fraud prevention. The app does not request device location. Where required, you can review your choices in Settings under Privacy options. A purchase is separate from your privacy choices.

## Before publishing

- Check the target audience, regional requirements and actual SDK configuration. The [Android policy](https://finnvek.com/privacy/gullberry-cove/) is live and linked from Settings and AdMob. The European consent message is published in 32 language variants for the EEA, UK and Switzerland. Verify the policy URL in Play Console before release.
- Configure the non-consumable product from [premium.json](premium.json) with one permanent buy option for `remove_ads` at €4.99 in Finland. Confirm additional regions and local pricing separately. Check the listing language against the app's default language. Complete the age rating and target audience questionnaires, review Play App Signing and register the upload certificate. Test with license testers on the internal track before rollout.
- Keep production ad serving disabled pending an audience decision. If children are in scope, review Families requirements and implement appropriate age handling before enabling any requests. Configure the AdMob entry, rewarded and interstitial units and privacy messages, publish the account-specific app-ads.txt line on the developer site, link the listing and check app readiness separately.
- For Data safety, review Google Play Billing purchase handling and the distinction between local processing and data sent off-device, IP-derived location, app interactions, diagnostics and identifiers for ads, analytics and fraud prevention. Verify collection, sharing, optionality, TLS and deletion against production traffic. The manifest excludes AD_ID, READ_BASIC_PHONE_STATE and location permissions. Confirm the ads declaration against the actual build.
- Confirm purchase, cancellation, pending and declined payments, duplicate callbacks, restore, acknowledgement retry, refund, offline entitlement and zero owner ad requests. Exercise test ads only until approved. Check the oldest supported WebView, tablet hardware, accessibility, audio and sustained thermal performance before release.

[Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)  
[Google Mobile Ads disclosure](https://developers.google.com/admob/android/next-gen/privacy/play-data-disclosure)  
[Play purchase lifecycle](https://developer.android.com/google/play/billing/lifecycle/one-time)

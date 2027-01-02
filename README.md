# Gullberry Cove for Android

The Android Studio project builds independently. It uses a single Kotlin activity, an AndroidX WebKit asset loader and the game in `game/`. Keep the HTTPS origin and application ID stable across updates. The browser game has a separate save.

## Import record

The one-time import on 28 December 2026 used the working tree of `C:\Dev\Gullberry Cove`, branch `codex/gullberry-cove-publish`, revision `38e8f000130579578dcc1c681ec39a063e219308`. The Android project initially contained only `android-plan.md`.

The import included local changes in `index.html`, `package.json`, `src/audio/audio.ts`, `src/main.ts`, `src/platform/platform.ts`, `src/ui/play.ts`, `tests/e2e/comfort.spec.ts` and `tests/unit/platform.test.ts`. Android replaces the platform tests and Vite configuration and omits the portal adapters, including the untracked GamePix file. The untracked loading logo is `game/distribution/logo/Gullberry-Cove-768.webp`, SHA-256 `F46AA9B9C208933F44DCAFB6FFB4C948F41FFB19EC020D9C75D93BF779CA1E42`. The Android icon uses the existing Pip artwork. Gradle wrapper files came from the local InShape Gradle 9.9.2 wrapper. Neither project is a build input.

## Build and verification

Use JDK 21, Node 26 with npm, Android SDK 37.2 and Edge for Playwright. Set the SDK location in Android Studio or ANDROID_HOME. Gradle installs the locked game dependencies, builds the Android Vite profile and syncs its output. Run game tests and Gradle builds sequentially because both replace the same Vite output.

```powershell
Push-Location game
try {
    npm ci
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    npm run typecheck
    if ($LASTEXITCODE) { throw 'npm run typecheck failed' }
    npm run lint
    if ($LASTEXITCODE) { throw 'npm run lint failed' }
    npm test
    if ($LASTEXITCODE) { throw 'npm test failed' }
    npm run validate:content
    if ($LASTEXITCODE) { throw 'npm run validate:content failed' }
    npm run test:e2e
    if ($LASTEXITCODE) { throw 'npm run test:e2e failed' }
} finally {
    Pop-Location
}
.\gradlew.bat --no-daemon :app:testDebugUnitTest :app:lintDebug :app:lintRelease :app:assembleDebug :app:assembleDebugAndroidTest
if ($LASTEXITCODE) { throw 'Gradle verification failed' }
.\build-release.ps1
```

The last command signs the bundle with the dedicated upload key on this Windows account. The plain Gradle bundle task produces an unsigned bundle. The private key and DPAPI-protected password stay outside the project in `%USERPROFILE%\.android\GullberryCove`. Only `upload-certificate.pem` is public. Back up the key and its password securely before changing computers or resetting the Windows profile. The DPAPI file alone is not a portable password backup.

## Service configuration

The app uses Google Play Billing directly for the non-consumable product `remove_ads` (Gullberry Cove Premium, [price and listing draft](store/premium.json)). Configure a single standard purchase option without rental or subscription terms. Checkout requires Play to return a price. The local game does not require a Finnvek purchase server, database, service account or installation ID.

On launch, on resume and on **Restore purchase**, the app queries Play for the current purchase. A completed purchase unlocks Premium before acknowledgement. Android can recheck outstanding acknowledgement with Play in the background. Opening the game also retries unacknowledged purchases. The offline cache contains only an ownership flag. A successful online query without Premium clears it. Client-side checks are less resistant to tampering than server verification, and refunds can take time to reach the Play cache.

The game records the 500 welcome coins and the claimed flag together in the local save. **Start over** keeps the flag. Restoring on a fresh installation can grant another welcome gift but cannot recover previous island progress. No purchase token crosses the WebView bridge.

Leave `coveAdultAudience` unset until the target audience is decided. The existing switch only supports a confirmed adult audience. Production ads require that switch to be true and the Gradle properties `coveAdApp` and `coveRewardedUnit`. Interstitials also require `coveInterstitialUnit`. Use [Google test units](https://developers.google.com/admob/android/next-gen/test-ads) for testing. For a debug build with Google sample IDs and checkout disabled, use `.\gradlew.bat -PcoveTestAds=true :app:assembleDebug`. Consent checks still apply. The test property has no effect on release. Review [the launch draft](store/launch.md) before any publication.

## Client-only billing checks on 28 December 2026

The standalone `verifier/` prototype is unused. Do not deploy it for this build.

- Type checking, ESLint, content validation, 117 game unit tests, 15 Android bridge browser tests, five Android unit tests and both Android lint variants passed.
- Samsung A13 passed the settings, privacy link and restore-button layout test in portrait and landscape at 320 dp, 200% WebView text zoom with Larger text, and both together. The phone was updated in place. The instrumented test intercepted the external browser request for the exact policy URL and verified that the settings dialog stayed open.
- Both packages matched all 241 local game files. The release signature was verified. The product and real purchase lifecycle still require testing through Google Play. No production ads or live purchases were used.
- [Debug APK](app/build/outputs/apk/debug/app-debug.apk) SHA-256 `513E187DB96E89D603E25BFD5B9401757BC40B103C525B0AE75D8EACA35DD619`
- [Signed bundle](app/build/outputs/bundle/release/app-release.aab) SHA-256 `CA54A2D94CE8128476A05402A22AA0EDCB11C36E3EC73A11D5ED46C19F824933`

## Earlier verification on 28 December 2026 (before client-only billing)

- Version 1.0 (1), `com.finnvek.gullberrycove`, minimum API 24, target API 37. Play Billing 9.2.1, GMA Next-Gen 1.7.0, UMP 4.0.0, WebKit 1.18.0.
- Clean isolated build with 137 tasks, both Android lint reports clean, two Android unit tests, 115 game unit tests, type checking, ESLint, content validation and 11 Android browser tests passed. The initial wider Edge run passed 118 of 128 tests. All 10 failures passed on rerun after fixing embedded wave images and separating the runs from builds. Two more bridge cases were added and included in the 11 Android tests.
- Samsung Galaxy A13 SM-A135F, Android 14, WebView 159.0.8154.107. The first APK had no network permission. Level 1 resumed with the same six tiles after a force-stop and finished with six coins. The installed update kept level 2. JPEG export and cancellation, Back, WebGL, screen rotation and settings scrolling were checked. The device test used a 320 dp WebView, 200% WebView text zoom and their combination in both orientations, including Larger text. The system font setting was unchanged.
- Level 70 used an in-memory test save. During 12 touches the AudioContext ran and 12 audio files loaded. Approximately 34 animation frames per second over 11 seconds, longest gap 668 ms. Battery temperature readings around the check were 28.4 and 28.6 °C. This is a short diagnostic only. No sustained thermal test, audio listening test, physical haptic check, TalkBack session, tablet device or oldest WebView verification.
- Both packages contained exactly the 228 Android game files, including the worker, logo, fonts, sound and artwork. No portal SDK was detected. Release signature verified against the upload certificate. No server deployment, live billing, ad requests or store submission. Owner request counters and real payment outcomes remain unverified.
- [Island screenshot](store/island.png) and [puzzle screenshot](store/puzzle.png), captured from the Samsung game window.

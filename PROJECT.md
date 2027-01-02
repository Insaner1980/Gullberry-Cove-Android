# Gullberry Cove for Android

**Project reference for the local Android application, version 1.0 (1).**  
Source and package snapshot reviewed on 28 December 2026.

Gullberry Cove is a single-player puzzle game about restoring a Nordic island. Players uncover objects in a layered pile and put them on a seven-space shelf. Three identical objects clear a set. Each regular win changes a place on the island. Over time, the player restores individual finds, brings residents and wildlife home, decorates the island, visits neighbouring islands and collects seasonal postcards.

The Android app contains the game. A Kotlin activity loads the bundled TypeScript application in a WebView. The game owns play, rendering, sound, progression and the island save. Android owns the window, local content boundary, purchase checks, consent, advertising and system photo actions. Ordinary play does not require an account, a Finnvek server or a copy of the browser project.

## Contents

1. [Project identity and boundaries](#project-identity-and-boundaries)
2. [Player journey](#player-journey)
3. [Board rules and assistance](#board-rules-and-assistance)
4. [Level generation and difficulty](#level-generation-and-difficulty)
5. [Economy and progression](#economy-and-progression)
6. [Island and collections](#island-and-collections)
7. [Daily challenge and records](#daily-challenge-and-records)
8. [Runtime and navigation](#runtime-and-navigation)
9. [Persistence and recovery](#persistence-and-recovery)
10. [Rendering and assets](#rendering-and-assets)
11. [Interface, accessibility and sound](#interface-accessibility-and-sound)
12. [Android host and message protocol](#android-host-and-message-protocol)
13. [Postcards and sharing](#postcards-and-sharing)
14. [Premium and Google Play Billing](#premium-and-google-play-billing)
15. [Advertising and consent](#advertising-and-consent)
16. [Build, configuration and signing](#build-configuration-and-signing)
17. [Tests and verification](#tests-and-verification)
18. [Distribution and release status](#distribution-and-release-status)
19. [Maintenance guide](#maintenance-guide)
20. [Content reference](#content-reference)

## Project identity and boundaries

| Property | Value |
| --- | --- |
| Root on the development machine | `C:\Dev\Gullberry Cove Android` |
| Gradle root and application module | `GullberryCove` and `:app` |
| Application ID and Kotlin namespace | `com.finnvek.gullberrycove` |
| Launcher | `com.finnvek.gullberrycove.MainActivity` |
| Android versions | Minimum API 24, target API 37, compile SDK 37 with minor API 2 |
| Android version | `versionName = "1.0"`, `versionCode = 1` |
| npm project | Private ES module package `gullberry-cove`, version `1.0.0` |
| Game entry point | `https://appassets.androidplatform.net/assets/index.html` |
| Player interface | English, portrait and landscape, touch-first |
| Distribution design | Free Android app with an optional permanent Premium purchase and conditional ads |
| Purchase product | `remove_ads`, displayed as **Gullberry Cove Premium** |
| Island save | WebView local storage, schema 9, with local backup and pending-write recovery |
| Network services | Native Google Play Billing, conditional Google UMP and Mobile Ads, external privacy link |

**Keep the application ID, update signing identity and WebView origin stable.** An update must reach the same installed application and its existing WebView storage. A change to the path also requires coordinated edits to the loader, navigation checks, asset URLs and tests.

### Where to look

| Location | Responsibility |
| --- | --- |
| [README.md](README.md) | Import history, quick build steps, earlier test observations and package fingerprints |
| [android-plan.md](android-plan.md) | Original design proposal and release questions. Some choices have since changed. |
| [settings.gradle.kts](settings.gradle.kts), [build.gradle.kts](build.gradle.kts), [gradle.properties](gradle.properties), [gradle/wrapper](gradle/wrapper) | Project, repositories, plugin, build resource limits and Gradle distribution |
| [app/build.gradle.kts](app/build.gradle.kts) | Android configuration, dependencies, service flags and game packaging |
| [app/src/main](app/src/main) | Kotlin host and services, manifest, icon, theme, backup and sharing rules |
| [game/index.html](game/index.html), [game/src](game/src) | Loading screen, game logic, content, interface and presentation |
| [game/public](game/public), [game/distribution/logo](game/distribution/logo) | Static game files and source loading logo |
| [game/docs](game/docs) | Illustration briefs and the source register for educational facts |
| [game/scripts](game/scripts), [game/tests](game/tests) | Content validation, local HTTP server, browser play helpers, unit and end-to-end suites |
| [app/src/test](app/src/test), [app/src/androidTest](app/src/androidTest) | Local JVM rules tests and an instrumented WebView test |
| [build-release.ps1](build-release.ps1) | Windows release bundle build, upload-key signing and strict verification |
| [store](store) | English launch and privacy drafts, product configuration draft and two screenshots |
| [screenshots](screenshots) | Design concepts and device captures at multiple stages. Outside the app assets. |
| [verifier](verifier) | Standalone, unused purchase server prototype. Excluded from the Android build. |
| `local.properties`, `.gradle/`, `.kotlin/`, `build/`, `app/build/`, `game/node_modules/`, `game/dist/`, `game/test-results/` | Machine settings, dependency installations or generated files. See [.gitignore](.gitignore). |

### Origin of the Android copy

The [import record](README.md#import-record) dates the one-time copy to 28 December 2026. Its source was the working tree at `C:\Dev\Gullberry Cove`, branch `codex/gullberry-cove-publish`, revision `38e8f000130579578dcc1c681ec39a063e219308`. This revision identifies the **browser source**. The Android root inspected for this document had no Git metadata.

The copied working tree included local edits to HTML, npm configuration, audio, startup, platform, play and tests, plus a loading logo outside that revision. The README lists the precise paths and logo digest. The Android project has its own Vite configuration, bridge and tests. The Gradle wrapper originated in the local InShape project. Neither sibling is a build input. No portal adapter or browser distribution step is needed. Browser saves and Android saves are independent.

Three important differences from the initial plan affect maintenance.

| Original proposal | Current implementation |
| --- | --- |
| A purchase verification service | Direct Play queries and acknowledgement, a private device flag and WorkManager retry |
| Voluntary rescue ads only | Rewarded rescues from level 11 and an optional, frequency-limited interstitial on direct continuation after a win from level 15 |
| Remove ads and include a rescue | Premium also displays the Golden Sail and grants 500 coins once per local save |

## Player journey

1. **First launch.** The player sees the loading logo and “Rowing to the island”, then starts level 1 directly. A saved level 1 can resume here. Other returning players normally arrive on their island.
2. **Play.** Tap uncovered tiles. Matching threes leave the shelf and reveal more of the selected place. The interface shows the level, remaining work, shelf capacity, available helpers, coins or daily points, sound, settings and a way home.
3. **If the shelf fills.** A regular board offers the applicable rescue choices and a free retry. A daily board offers a free retry or a return home. Leaving a full regular board preserves that situation.
4. **Win.** The game records the result before the celebration. A regular win can reveal a place, finish a season, settle a wish, deliver a present and invite the player to choose the next place. Skipping the show does not undo the win.
5. **Explore.** Pan or pinch the island, hide controls for a scenic view, touch buildings or residents, collect beach treasure and move decorations. The island reflects the next regular level and completed places.
6. **Return.** The central button says **Play level** or **Continue level**. A daily attempt has its own entry and save slot.

| Island control | What opens | Main implementation |
| --- | --- | --- |
| Finds | Items, Islanders and Animals, paged in groups of 12, with detail views | [home.ts](game/src/ui/home.ts) |
| Map | Sea chart, three voyages and the postcard gallery | [voyages.ts](game/src/ui/voyages.ts), [photo.ts](game/src/ui/photo.ts) |
| Play or Continue | The selected regular level or its exact saved pile | [main.ts](game/src/main.ts), [play.ts](game/src/ui/play.ts) |
| Daily | Island logbook with Daily, Records and Awards pages | [logbook.ts](game/src/ui/logbook.ts) |
| Shop | Decoration previews, purchases, moving owned items, cottage choices, visiting merchant and native Premium offer | [home.ts](game/src/ui/home.ts), [touch.ts](game/src/ui/touch.ts) |
| Wish | Who needs which find, sets already made, remaining sets and reward | [wish.ts](game/src/ui/wish.ts) |
| Skipper | Contextual guidance, Island Guide and practice | [coach.ts](game/src/ui/coach.ts), [handbook.ts](game/src/ui/handbook.ts) |
| Settings | Sound, motion, accessibility, tips, purchases, privacy, guide and reset | [settings.ts](game/src/ui/settings.ts) |

## Board rules and assistance

[The pile model](game/src/puzzle/rules.ts) is independent of the DOM. A tile has an integer ID equal to its array index, a kind, grid coordinates `x` and `y`, a layer `z` and optionally a wrap. Each tile is two grid units wide and high. A higher tile covers a lower tile when both absolute coordinate differences are below two. Neighbour tests include a difference of two on each axis.

- **Open** means the tile is still in the pile and has no tile above it. **Free** also requires that no rope, ice, lock or high water prevents the pick.
- A successful pick removes the tile from the pile, records chronological order and groups like kinds on the shelf. The third of a kind clears the set immediately. Filling the last space with a match is legal.
- The shelf normally holds seven tiles. A visiting gull reduces capacity to six. The board is won only when both the pile and shelf are empty.
- Placement and pickup history are distinct. `lying` identifies remaining tiles, `shelf` holds display order and `taken` holds pickup order for surviving shelf tiles.
- The model precomputes overlaps and maintains cover counts. UI animations can continue after the logical move. Scoring and recovery use the model.

### Obstacles

| First regular level | Mechanic | Rule |
| --- | --- | --- |
| 8 | Parcel | Conceals the kind while covered. Opening the tile reveals it. |
| 16 | Rope | A set releases ropes that are open when it clears. |
| 26 | Gull | Holds one shelf space. Each finished set reduces its counter by one. |
| 36 | Ice | A set containing a tile beside the frozen tile melts it. Isolated ice can also clear automatically. |
| 50 | Lock and golden key | Taking the key unlocks remaining locks. Generation avoids placing the key behind a lock and removes locks if no valid key position exists. |
| 65 | Tide | Six low-water moves alternate with three high-water moves. High water blocks tiles at or below the shore threshold, `max(y) - 1` in grid coordinates. |

These are debut levels. Later boards rotate and combine obstacles. Ice, locks and tide have introductory exceptions to the normal combination rules. If no free tile remains, `freeStuck()` can advance high water to low and release remaining open restraints. This prevents a mechanical deadlock. A player can still fill the shelf and lose.

### Helpers

[Helper availability and prices](game/src/ui/helpers.ts) apply to regular boards. Stock is spent before coins. The game starts with three Undos, one Magnet and one Shuffle.

| Helper | From level | Coins when empty | Effect |
| --- | ---: | ---: | --- |
| Undo | 2 | 20 | Returns the last surviving pickup and steps an active tide counter back where possible. It cannot reverse a cleared set. |
| Magnet | 3 | 80 | Finishes the most represented shelf kind, or starts from a free kind if necessary. It can reach covered tiles and prefers free candidates. |
| Shuffle | 4 | 50 | Redistributes kinds among remaining pile positions. The shelf, positions and wraps stay in place. |

Using a helper or any rescue marks the attempt as assisted. Practice examples leave the real inventory and board untouched.

### Full shelf and rescue pricing

[`rescuePrice`](game/src/save/progress.ts) uses the current level and the number of rescues already taken **in this attempt**.

```text
base price = min(100, max(0, level - 10) × 5)
next price = base price + 100 × previous rescues
```

| Level | Standard prices for rescues 1, 2 and 3 | Premium prices | Rewarded alternative for a free player |
| --- | --- | --- | --- |
| 8 or 10 | 0, 100, 200 | 0, 0, 200 | None |
| 11 | 5, 105, 205 | 0, 105, 205 | First rescue if an ad is ready |
| 15 | 25, 125, 225 | 0, 125, 225 | First rescue if an ad is ready |
| 30 or higher | 100, 200, 300 | 0, 200, 300 | First rescue if an ad is ready |

The first **priced** rescue is the Premium opportunity. Paying coins at that opportunity also uses it. `makeRoom(3)` prioritizes singletons, breaking ties in favour of more recent picks. Before offering a rescue, the game tests that return and, if necessary, the other triples. At least one legal sequence must clear a set before the shelf fills again. Otherwise only the free retry is offered. With tips enabled, the hand points out one such sequence until the player deviates or uses a helper. A successful rescue returns three tiles, increments the counter, marks assistance, deducts any price and saves. A skipped ad grants nothing and spends nothing. Reload preserves the counter. Retrying creates a new attempt. There is no life or energy charge for retrying.

## Level generation and difficulty

[levels.ts](game/src/puzzle/levels.ts) describes an open-ended sequence. There is no authored final level. The tenth win finishes a chapter, the hundredth win completes the base wildlife collection and level 140 admits the last find to the pool. Play continues beyond these milestones.

### Layout and content selection

- The first nine tile counts are 9, 18, 27, 33, 39, 45, 48, 51 and 54. The grid grows from 3 × 3 to 4 × 3, then 5 × 4 at levels 3 and 4, then 6 × 5. Layers overlap, so the tile count can exceed the footprint.
- From level 10, start with `57 + 48 × (1 − exp(−(level − 10) / 45))`. Add 6 for Hard or 12 for Very hard. Subtract 12 on levels ending in 1. Round to the nearest multiple of three.
- Levels 1–9 are normal. Starting at 10, multiples of ten are Very hard (`storm`). The other multiples of five are Hard. Levels immediately following a storm are deliberately lighter.
- Early boards use the hill shape. From level 6 the shape is selected by `level % 7` from hill, twins, ring, hill, bands, cross and wells. Mirrored, staggered layers leave parts of lower tiles visible.
- The available pool is `min(84, 14 + floor(level / 2))`. The generator selects a subset, prioritizes a newly introduced find and avoids combinations in `LOOKALIKES`. A regular board has no gift set before level 3, then one on normal or two on harder boards.
- `withWanted()` can relabel a common kind to favour an active wish. It preserves set structure, protects the new find and handles confusingly similar pictures. When a safe substitution is unavailable it can leave the deal unchanged. A resumed pile retains its existing labels.

### How a deal is selected

1. `planFor()` determines dimensions, layers, kinds and obstacles. `deal()` builds positions, chooses a possible top-down removal order and distributes triples along it with a variable spread.
2. `target()` estimates the desired win rate of the simulated player. Its baseline is `0.18 + 0.82 × exp(−max(0, level − 3) / 20)`. Hard subtracts 0.08, storm subtracts 0.15 and the post-storm rest adds 0.08. The first gull board adds 0.10 to introduce the smaller shelf. Ease applies after level 3. The target is limited to 0.12–1.
3. Levels 1–3 take a direct seeded deal. Later boards use [bot.ts](game/src/puzzle/bot.ts) to estimate difficulty. The bot plans sets using visible parts, cover paths, available shelf space and obstacle costs. It includes imperfect decisions. Its estimated rate is neither a human success prediction nor a proof that every move sequence wins.
4. The search tries three piles over six spread adjustments and 21 additional piles, using 14 simulated games per quick estimate. It rechecks groups of nine with 40 games each and up to four finalists per group with 100 games each. The search prefers openings where at most 20% of trials lose within ten picks. Finalists need a win rate of at least 0.06. A qualifying rate within 0.05 of target can stop the search. If no qualifying opening is found, the search falls back to a finalist meeting the win threshold and then to the highest quick estimate.
5. [maker.ts](game/src/puzzle/maker.ts) prioritizes requested work over previews. It uses one background worker and up to three for waiting players, subject to reported hardware concurrency. [maker-worker.ts](game/src/puzzle/maker-worker.ts) scores trials. If workers fail, queued trials can run on the main thread with a yield between trials. Scores are assembled in request order.
6. Regular deals are keyed by level, deal number and ease. Cached deals for the current and next levels are checked against the plan, tile validity, set counts and an available move. Previews can be cancelled. Losing this cache only costs generation time.

A clean win changes ease by −0.04, an assisted win by −0.02 and a regular loss followed by retry by +0.08. `adjust()` limits the result to −0.25 through +0.45. A regular retry resets both current streaks, clears the active game and increments losses. The first retry reuses deal zero when available. Further retries use `losses - 1` as the deal number. Winning resets losses. Ordinary match earnings and collection progress are already applied during play.

## Economy and progression

### Set rewards

[play.ts](game/src/ui/play.ts) handles scoring before the visual delivery finishes. Each regular match starts or extends a seven-second chain. The chain record can exceed five, while its multiplier stops at five. The live chain resets when the board is initialized. Reading a sheet pauses the timer.

| Event | Change |
| --- | --- |
| Regular set | Chain multiplier × 1 on normal, × 2 on Hard or × 3 on Very hard |
| Golden tile | Every seventh regular level designates tile `(level × 37 + 5) % tileCount`. Clearing its set adds 15 coins. |
| Pearl | Every set at multiplier 5 adds a pearl. The third gives 8–16 extra coins, increments the chest count and wraps the pearl count to zero. Pearls carry across levels. |
| Gift set | Grants one random helper already available at that level, in addition to the set score |
| Ordinary find | Increments its lifetime set count. Exactly the tenth set restores the find and awards 50 coins. |
| Requested find | Each matching set advances the current wish up to its target. A regular win settles the completed request. |
| Beach shell or bottle | Five coins and one chest count, once per current regular level after level 1 |
| First daily win for its date | 50 coins, independently of daily points |
| First Premium grant in a local save | 500 coins, tracked separately from entitlement |

The level record uses `earned`, the sum of regular set payouts including gold and pearl bonuses. Mending, wish payments, presents, purchases and spending affect the wallet separately. For example, a normal chain of five uninterrupted sets pays 1 + 2 + 3 + 4 + 5 = 15 coins before bonuses. A sixth quick set pays five and earns another pearl.

### Presents

[Level and day present logic](game/src/save/presents.ts) uses two independent schedules.

- Every fifth regular win gives one of each helper and an additional benefit. The seeded roll can award a decoration from the first 12 unowned shop items, two extra copies of one helper or 30, 50, 70 or 90 coins. The second present, at win 10, prioritizes an available decoration. Animal arrivals are derived separately from wins.
- From current level 4, visiting the island on a new **local calendar day** can offer a present. The seven-step cycle advances on claim. A missed day does not restart it. The game records the date when the player opens the present.

| Claim in cycle | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Coins | 40 | 60 | 80 | 100 | 120 | 140 | 300 |
| Extra stock | None | Undo | None | Magnet | None | Shuffle | One of each |

### Wishes and residents

[people.ts](game/src/content/people.ts) defines ten residents and three stories each. [wishes.ts](game/src/save/wishes.ts) starts requests at current level 4. It scans three rounds in resident order, skipping requests whose find has not entered the pool. When no eligible story remains, a seeded favour asks for four or six sets of a known find.

The first story brings its resident home. Completed stories place restored objects near that resident. A completed wish pays `20 + 10 × requested sets` coins at the regular win, advances the relevant story if applicable, increments `granted` and allows the next request. The soft wish highlight and the golden bonus tile have different meanings.

## Island and collections

### Restoration and seasons

[places.ts](game/src/save/places.ts) stores places as indices into `PLACES`. The first two destinations are fixed. From level 3 the win screen offers up to two remaining places, selected with a level-based seed. [Place previews](game/src/ui/places.ts) show the next look. On the island, tapping an unfinished landmark can select its place when `mayChoose()` allows it. That check requires level 3 or later and either no active regular game or zero landed sets and an empty shelf. The choice changes the destination of the same puzzle.

One win adds the selected place to `done`. The tenth clears that list and advances the chapter. [seasons.ts](game/src/content/seasons.ts) derives a zero-based chapter with `floor((level - 1) / 10)`. A chapter blends the previous look into the new one.

| Regular levels | Look being revealed |
| --- | --- |
| 1–10 | Summer over Grey days |
| 11–20 | Autumn |
| 21–30 | Winter |
| 31–40 | Northern lights |
| 41–50 | Spring |
| 51–60 | Midsummer night |
| 61–70 | Summer |
| 71–80 | Heather time |
| 81–90 | Golden evening |
| 91–100 | Misty morning |
| 101 onward | The nine-look cycle resumes with Autumn. Grey days remains the original comparison image. |

### Exploring and decorating

The painting uses a **1672 × 941** coordinate system. [island.ts](game/src/content/island.ts) defines the shoreline, wildlife and standard decoration positions. [landmarks.ts](game/src/content/landmarks.ts) maps 13 interactive buildings and features to ten restoration places, with hit areas, light points, sound and short responses.

- A beach collectible appears once per level after the first. Every third level uses a message bottle. The other levels use a shell with a pearl. A whale can appear on the island every ninth level.
- A new base animal arrives every five regular wins through win 100. Voyage animals bring the full collection to 23. Tapping residents, their belongings, landmarks and wildlife can trigger dialogue, sound or animation. Rosa’s restored radio changes music.
- The 48 standard decorations are interleaved from the source groups. Shop index `i` costs `120 + 30 × i` coins, starting at index zero. The first item costs 120 and the last 1,530. The shop checks the balance and existing ownership before deducting coins.
- The merchant visits for levels 4–5, 11–12 and each subsequent seven-level interval. The sailcloth hammock costs 160 coins. The 48 standard items, hammock, three voyage gifts and three award miniatures make 55 decorations. The Premium boat is handled separately.
- A preview does not buy an item. Dragging an owned decoration to dry land saves its position. A water drop returns it to its previous spot. When **Done** has focus, arrow keys move the decoration by eight painting units.
- **Cottage colours** appears once the Red cottage is restored in the first chapter or the player passes it by completing the chapter. Walls can be Red, Sea blue or Honey. Roofs can be Clay, Slate or Pine. Window boxes can be Plain or Roses. Each selection updates the saved cottage and preview.

### Voyages

[The map and voyage screen](game/src/ui/voyages.ts) count completed regular wins. The player searches a picture without a timer, tapping the bottle, map and pearl in order among six targets. Finishing saves the voyage and decoration together. Revisiting shows the postcard and reward without awarding a duplicate.

| Wins required | Destination | Animal | Decoration |
| ---: | --- | --- | --- |
| 10 | Wild Rose Rock | Otter family | Wild rose arch |
| 30 | Rainbow Falls | Seal pup | Lantern bridge |
| 60 | Stargazer Isle | White stag | Marble fountain |

## Daily challenge and records

A daily challenge and a daily present use **different clocks**. The challenge uses a UTC date string and keeps the later of today and the last stored challenge date. Moving the clock backwards cannot reopen an earlier prize. Starting a newer date replaces the daily save slot. An already running board can finish under its original date.

[Maker.daily()](game/src/puzzle/maker.ts) uses the level 9 plan, ease zero and the numeric date `YYYYMMDD` as the deal number. It replaces the gift kind with a compass. There are 54 tiles and 18 sets. The board does not depend on regular progress, helper stock, active wishes or the regular deal cache.

- Each set scores `10 × (7 − shelf length after clearing)`. An empty shelf after a match scores 70. There is no speed multiplier.
- No helpers, Premium rescue, rewarded rescue or interstitial applies. A full shelf clears the resumable daily attempt and offers free retry. The regular board and streak remain intact.
- A started, unfinished daily board saves independently. The first win for its date gives 50 coins and increments the count of daily wins. A replay can improve that date’s best without another prize.
- [records.ts](game/src/save/records.ts) retains the best ten regular coin results and ten daily point results. It also tracks current and best regular streaks, clean streaks, total unassisted wins, longest chain, chests and daily wins.

| Award | Requirement | One-time claim |
| --- | --- | --- |
| Home waters | Win 10 regular levels | Miniature rose cottage |
| Quick hands | Chain 5 sets | 30 coins |
| Seven sunrises | Win 7 daily challenges | Miniature lighthouse |
| Plain sailing | Win 10 consecutive regular levels without assistance | 150 coins |
| Cove keeper | Win 100 regular levels | 300 coins |
| A full house | Welcome all 23 animals | Miniature observatory |

The Records page counts treasures as chest events plus completed voyages. The player claims eligible prizes on **Daily → Awards**. The save records claimed award IDs. Existing level and animal progress contributes to eligibility.

## Runtime and navigation

```text
MainActivity
  WebViewAssetLoader → /assets/index.html → game/src/main.ts
    Store → Progress → saved regular board and independent daily board
    Maker → worker trials → Level → Pile → play → win or retry
    Home → island, collections, chart, logbook, shop and settings
    Scene → WebGL 2 or Canvas 2D background + 2D life layer
    Sound → Web Audio and local recordings
    #platform → android.ts ↔ window.Cove ↔ MainActivity
      Store.kt → Google Play Billing and acknowledgement retry
      Rewards.kt → consent, rewarded ads and interstitials
      System actions → document picker, share chooser and privacy link
```

### Startup and transitions

[main.ts](game/src/main.ts) is the composition point. `boot()` starts fetching the life and windmill artwork, loads and recovers the save, applies settings, restores missing wish state and creates sound, generation, scene, play, home, touch and win controllers. The game uses DOM controls and two canvases. No native screen router, Compose screen hierarchy or remote game page is involved.

- [rehearsal.ts](game/src/ui/rehearsal.ts) draws the effects of the board and of a win once, almost invisibly. On a phone the graphics driver builds a program for each new kind of shape, blend or gradient, and the screen stands still meanwhile. The driver keeps the programs, so each part runs once per installation and again after a browser or system update. `PARTS` lists the parts with the first level that can show each. Parts that the player's level can show run behind the loading sign. Parts of the next four levels run one at a time when nobody has touched the screen for 1.5 seconds, never while a win, a light or sparks are on the island or the game is paused, because `scene.rehearse()` clears them. `goOn()` waits for anything that is still missing for the level it opens. A part counts as done five seconds after it was drawn, because the driver writes its programs to storage with a delay. Pictures that are late end the part, and the next start tries again. A new kind of canvas or CSS effect in play belongs in `PARTS` under a new name. If a part changes, rename it or give `REHEARSED_KEY` a new version.
- `goOn()` chooses the regular or daily slot. It prefers a saved pile, otherwise waits for a deal. It prepares the island and tile faces before starting input. A wait longer than 400 ms can show “Packing the next box of finds”.
- `stockUp()` loads remaining artwork in the background. Failed pictures are retried after the others. `performance.mark('pictures-ready')` marks completion of that work. It does not measure purchase, ad or audio readiness.
- `play.start()` rebuilds the board, records its starting state and handles a restored full shelf. Input starts when the pile is on the screen. With full motion that is the end of the deal animation. With reduced motion `onScreen()` in [dom.ts](game/src/ui/dom.ts) waits for the browser to report the first free tile as painted. A new player starts on the board, so with reduced motion `boot()` keeps the loading sign until that board can be played. The logical move runs before its visual effects. `after()` either dispatches the win or saves the move and checks for a full shelf.
- [win.ts](game/src/ui/win.ts) updates records, level, place, losses, ease, game slot, presents and wishes, then awaits the save before the reveal. [rewards.ts](game/src/ui/rewards.ts) presents coins, crates and mending. Native `Rewards.kt` has a separate advertising role.
- `goHome()` stops play, clears the ending area, rebuilds the island, informs the platform of the current level and checks the daily present. Turn and round counters prevent old asynchronous work from changing a later screen.
- A top-level boot failure shows a retry button that reloads the document. Errors in image loading can instead leave a waiting message while retries continue.

### Back, pause and rotation

The Android Back callback evaluates `window.coveBack?.()`. The game consumes Back while inert, then closes the top sheet, exits scenic mode or leaves decoration placement as applicable. From play or an ending it returns to the island. From the active, unobstructed island it returns false and the activity finishes.

[Sheets](game/src/ui/sheet.ts) are stacked HTML dialogs. Opening the first and closing the last notify the game. Closing removes the dialog, runs cleanup and restores focus to the previous connected element. End cards are separate elements in the ending area.

Native pause covers loss of foreground, an outstanding JPEG operation, a consent or ad overlay and checkout. Document visibility and dialog state also affect play. Hidden or natively paused content becomes inert. Reading pauses combo timing and coaching. Sound tracks separate suspension reasons so dismissing one overlay cannot release another reason.

The activity handles orientation, screen dimensions, keyboard visibility, UI mode and font scale changes. It reapplies WebView text zoom from the system font scale. Cutout and system gesture insets become CSS custom properties. The scene and board reposition on resize. Losing the WebView renderer detaches the old view and recreates the activity. Recovery then depends on persisted state.

## Persistence and recovery

[progress.ts](game/src/save/progress.ts) defines the schema and migration rules. [store.ts](game/src/save/store.ts) owns storage and revisions. [platform.ts](game/src/platform/platform.ts) supplies the local storage interface. Kotlin `Store.kt` handles the purchase and has no island database.

| Location or key | Contents and lifetime |
| --- | --- |
| `finnvek.gullberryCove.save.v2` | Primary JSON progress. The suffix is part of the key. The internal schema is version 10. |
| `finnvek.gullberryCove.save.v2.backup` | Recovery copy on the same origin and device |
| `finnvek.gullberryCove.save.v2.pending` | Closing-page snapshot when a write may still be queued |
| `finnvek.patchworkIsland.save.v2` and its `.backup` | Legacy pre-rename save sources |
| `patchwork-island-trial` | Legacy trial fallback |
| `finnvek.gullberryCove.levels.v1` | Regenerable deal cache, independent of progress |
| `noBackupFilesDir/purchase` | Native one-byte ownership flag when Premium is cached |
| `ad-breaks` or `demo-breaks` | Native preferences for last interstitial level and most recent ad start time |
| `cacheDir/postcard/` | Temporary JPEGs created for sharing |
| `finnvek.gullberryCove.rehearsed.v2` | User agent and the names of the effects rehearsed for it. Losing it only repeats the rehearsal. |

### Save fields

| Fields | Meaning |
| --- | --- |
| `version`, `revision` | Schema and increasing write counter |
| `level`, `place`, `done` | One-based next regular level, zero-based destination index and completed indices in this chapter |
| `coins`, `premiumGift`, `beachLevel`, `pearls` | Spendable balance, welcome gift claim, collected beach level and pearl remainder |
| `voyages`, `cottage`, `treats`, `spots` | Completed trips, wall and roof indices and flowers, owned decoration IDs and custom positions |
| `helpers`, `ease`, `losses` | Inventory by helper, adaptive difficulty and retries for this level |
| `finds`, `wish`, `told`, `granted` | Sets by find, active request, stories completed per resident and total fulfilled requests |
| `seen`, `day`, `days` | Seen prompts, last local present date and number claimed |
| `settings` | Mute, three mix levels, motion preference, tips, contrast, text size and vibration |
| `game` | Regular attempt or null |
| `daily` | UTC board date, its best score and its own attempt or null |
| `records` | Streaks, scores, chain and chest statistics, daily wins and claimed awards |

An attempt contains `level`, `pile`, `sets`, `landed`, `earned`, `rescues` and `helped`. A pile includes all tile data plus `lying`, `shelf`, `taken`, `gull` and `tide`. The save does not serialize a worker, active timer, sound buffer, dialog, live advertisement or purchase token.

### Read and write order

1. Read the primary, then the backup if needed. If the primary key is absent and neither yields a save, check the pre-rename pair, or the trial when the pair is absent. A newer schema is protected from overwrite. The player gets a notice and a fresh, unsaved session.
2. `clean()` repairs fields independently. It handles the zero-based trial, legacy mute settings, sequential older places, missing tide state and a previous nonempty receipt string for the welcome gift. It checks dates, inventories, known IDs, valid wish requests, unlocked trips and land positions.
3. `cleanGame()` requires the right level, valid indexed tiles, remaining pile tiles, distinct known IDs, a shelf within capacity, an equivalent chronological pickup list, no completed shelf triple and remaining counts divisible by three per kind. It recomputes sets and landed matches. An invalid attempt can be discarded while the rest of the island survives.
4. Where supported, `navigator.locks` protects read/recovery and saves under the primary key. Queued writes share a pending promise. Without locks the store writes directly. Revision and content checks stop a stale window from overwriting newer progress. Returning to a visible document checks again.
5. On `pagehide` a waiting write can leave a pending snapshot. Startup only adopts a current-schema pending snapshot whose revision matches the loaded one. An already completed newer write wins.
6. A successful write increments the revision. Every tenth revision can back up the previous valid primary. Reset and migration instead back up the newly written state. Backup failure does not invalidate a successful main write. Storage failure can leave play available for this visit only.
7. **Start over** asks for confirmation, resets gameplay to fresh defaults, retains settings, revision continuity and `premiumGift`, writes the reset state, attempts to clear legacy entries and reloads. The old coin balance is lost. Native ownership and ad history are separate.

A local backup can recover some damaged saves. It cannot restore progress after the entire app storage is erased. The Android manifest disables backup and [data extraction rules](app/src/main/res/xml/data_extraction_rules.xml) exclude the listed app data domains from cloud backup and device transfer. There is no island cloud sync or browser import flow.

## Rendering and assets

### Drawing the island

| Source under [game/src/island](game/src/island) | Responsibility |
| --- | --- |
| `scene.ts` | Coordinates loading, restoration masks, camera, residents, hits, weather, transitions, frame updates and postcards |
| `camera.ts` | Converts between painting and viewport coordinates and fits the view around open UI areas |
| `painter.ts`, `living.ts`, `gl.ts` | Choose the background painter, initialize WebGL 2, manage graphics resources and draw animated scenery |
| `still.ts` | Canvas 2D background when WebGL 2 cannot be used or initialization fails. It continues the sea past every edge of the painting. |
| `dye.ts` | Produces seasonal paintings and cropped regions, manages replacement of loaded resources |
| `village.ts`, `effects.ts` | Character poses, village activity, lights, smoke and building responses |
| `sky.ts`, `celebration.ts` | Sky effects, seasonal details and celebration drawing |
| `pace.ts` | Separate adaptive frame pacing for island and board |

The initial grey painting is `before-hd.webp`. Summer uses `now-hd.webp`. Later looks use the summer painting and `dye.webp`. A mask determines where the fresh look has spread. The foreground canvas draws residents, rewards, wildlife and effects. The board and accessible controls remain DOM elements above the scenery.

WebGL 2 is requested without alpha, antialiasing or depth, with major performance caveats rejected. If setup fails after acquiring the context, the code replaces the canvas before selecting 2D. Context loss invalidates old uploads. Restoration recreates graphics resources and prepares the current looks again.

`Pace` ignores gaps above 250 ms, allows a settling period and samples intervals over 1.5 seconds. If more than a quarter exceed 24 ms, it moves one step toward cheaper rendering. Background density limits descend from 2 to 1.4 to 1. Painting intervals progress from 30 ms to 60 ms and eventually a still background between necessary updates. Recent taps can defer expensive scenery work. These settings control the renderer. Actual frame rates vary by device.

### Asset inventory

| Location | Snapshot | Purpose |
| --- | ---: | --- |
| [game/public/art](game/public/art) directly | 12 | Base paintings, dye map, life and sails, island and neighbour sheets, voyage atlas, three destinations and Golden Sail SVG |
| [art/finds](game/public/art/finds) | 168 | One `.webp` and one `-after.webp` for each of 84 find IDs |
| [art/people](game/public/art/people) | 10 | Resident portraits |
| [art/ui](game/public/art/ui) | 26 | Signs, buttons, crates, obstacle art, map, shop, cottage, journal, Skipper and other UI artwork |
| [game/public/sound](game/public/sound) | 18 | Local MP3 recordings |
| [Loading logo](game/distribution/logo/Gullberry-Cove-768.webp) | 1 | Processed by Vite from the loading screen CSS |
| [Android launcher artwork](app/src/main/res/drawable-nodpi/pip.webp) | 1 | Native icon outside the web bundle |

[assets.ts](game/src/art/assets.ts) resolves relative paths, shares in-flight requests and caches blobs, object URLs and decoded images. Failed loads can be retried. `persist()` starts at one second and doubles the delay up to 15 seconds. The island atlas uses [island-sprites.json](game/src/art/island-sprites.json). Voyage sprites have a separate frame table. Coordinates and sheet dimensions must stay synchronized with the art.

[Illustration notes](game/docs/illustrations.md) describe generated production artwork. [Mobile concept prompts](screenshots/mobile-concepts/prompts.md) document earlier visual explorations. The Samsung archive contains separate `mobile`, `concepts` and `illustrated` sets in both orientations. Examples include the [portrait island](screenshots/samsung-a13/illustrated/portrait/01-island.png), [portrait puzzle](screenshots/samsung-a13/illustrated/portrait/02-puzzle.png) and [landscape settings](screenshots/samsung-a13/illustrated/landscape/03-settings.png). These are historical references. The active visuals come from game code and bundled files.

## Interface, accessibility and sound

### Design and interaction

The visual language combines a painted coastal landscape, paper panels, timber frames, dark teal, cream and gold. [tokens.css](game/src/ui/tokens.css) defines the shared palette, type, spacing, focus-related colours, safe edges and a 48 CSS pixel touch variable. Locally bundled Latin variable fonts are Bitter for display text and Atkinson Hyperlegible Next for body text.

Styles load in order from `tokens.css` through `base.css`, `game.css`, `rewards.css`, `island.css` and `guide.css` to [mobile.css](game/src/ui/mobile.css). Mobile rules handle short landscape screens, narrow portrait screens, safe areas, enlarged text and illustrated controls. Inspect the final cascade when tuning an earlier rule.

[dom.ts](game/src/ui/dom.ts), [parts.ts](game/src/ui/parts.ts) and [icons.ts](game/src/ui/icons.ts) contain common element creation, announcements, focus, sprite, icon, card and button code. Tile labels distinguish hidden parcels and golden tiles. Helpers announce stock or cost. Dialogs use labels and focused actions. [gestures.ts](game/src/ui/gestures.ts) handles bounded map and gallery zoom from 1× to 4× and distinguishes dragging from tapping.

### Guidance

The player-facing guide is **Skipper**. Internal names such as `pip.ts`, `.ask-pip` and `pip:` flags remain in the code. Pip the scout is also a separate island resident.

- [guide.ts](game/src/ui/guide.ts) draws the pointing hand. With tips enabled, levels 1 and 2 can point after 450 ms. Levels 3–14 use a delay rising from 7 to 18 seconds to highlight a ready set when motion permits. Later a 22-second idle prompt can offer an example.
- [lessons.ts](game/src/ui/lessons.ts) contains 28 topics in 12 chapters. The guide supports an index, swipe and button navigation, **What is this?**, examples, replay and further explanations.
- [practice.ts](game/src/ui/practice.ts) can illustrate Undo, Magnet, Shuffle, parcel, rope, gull, ice, lock and tide using the board context. Live practice requires a suitable active regular board. The guide also offers sample interactions. Practice should neither make a real move nor consume a resource.
- Turning off automatic tips leaves manual guidance available. **Replay tips and keep my progress** re-enables tips, clears selected prompt flags and opens the basics tour.

### Settings and feedback

| Preference | Fresh value | Behaviour |
| --- | --- | --- |
| Sound | On | Master mute is shared with the quick sound button. |
| Effects, Shore, Music | 80%, 50%, 45% | Independent sliders in five-point increments |
| Animation | Automatic | Follows reduced-motion preference. Less motion and Full motion provide overrides. |
| High contrast | Off | Changes shell, text and line colours |
| Larger text | Off | Sets the root font size to 118.75%, separately from Android WebView text zoom. `--text-fit` holds back only the system zoom, so labels grow with this setting on Android too. |
| Skipper’s automatic tips | On | Controls unsolicited coaching |
| Vibration | On when supported | Displayed when the vibration API exists and the pointer is coarse |

[Sound](game/src/audio/audio.ts) prepares Web Audio and unlocks it on pointer or keyboard input. Gesture, overlay and ad suspension reasons are tracked separately. Effects combine recorded material sounds, synthesized [foley](game/src/audio/foley.ts) and [voices](game/src/audio/voices.ts). [buzz.ts](game/src/ui/buzz.ts) defines vibration patterns for sets, combos, opening, mending and winning.

Seven music selections cover harbour, puzzle, dance, lights, winter, crossing and Hilda. Other recordings comprise the cove theme, shore ambience and nine samples. Hard boards use crossing. Seasonal choices include winter, aurora and night. Completing Hilda’s third story enables her selection. Rosa’s radio cycles stations. The active song is loaded on demand, independently of saved volume preferences.

## Android host and message protocol

[MainActivity.kt](app/src/main/java/com/finnvek/gullberrycove/MainActivity.kt) creates a `ComponentActivity` with a WebView in a `FrameLayout`. The [manifest](app/src/main/AndroidManifest.xml) exports the launcher, configures the AdMob application ID placeholder and declares a private FileProvider. [game.xml](app/src/main/res/values/game.xml) supplies the app label and no-action-bar theme.

### Content boundary

- `WebViewAssetLoader` serves Android assets under `https://appassets.androidplatform.net/assets/`. The main document must be the exact entry URL. Intercepted requests require GET, the local prefix and no parent traversal segment. Other or missing resources receive a local empty 404 response.
- JavaScript and DOM storage are enabled. File access, content access and WebView network loads are disabled. The application disallows cleartext traffic. WebView debugging follows `BuildConfig.DEBUG`.
- [index.html](game/index.html) limits content to the same origin with blob and data images and inline styles allowed. Workers must be local. Objects, frames, base URL changes and form submissions are disabled.
- A foreground main-frame GET from the game to exactly `https://finnvek.com/privacy/gullberry-cove/`, without a redirect, launches a browsable external intent. If no handler exists Android displays the URL. The WebView stays on the game.
- Native Billing, consent and ads operate outside WebView networking. The privacy link is a separate user action. The WebView content restrictions do not imply that the entire application is network-free.

### Bridge contract

[android.ts](game/src/platform/android.ts) is selected by `#platform` in Vite and TypeScript. Android registers `Cove` only when `WEB_MESSAGE_LISTENER` is supported. It accepts string messages from the main frame at the exact origin. The transport is JSON text. A single-field `ready` message establishes the reply proxy. Following actions must come from that proxy while the activity is in the foreground.

Android ignores malformed JSON, unrecognized shapes and messages longer than 4,194,400 characters. Each request includes `action` and exactly the additional field shown below.

| Game to Android | Additional field | Effect |
| --- | --- | --- |
| `ready` | None | Register reply channel and reset native screen state |
| `island` | `level` as integer | Enter island context, clear the preceding ad opportunity and evaluate consent conditions |
| `board` | None | Leave island context and clear previous loads and completed level |
| `prepare`, `clear` | None | Request or withdraw interest in a rewarded rescue |
| `show` | Positive integer `id` | Attempt to show the current rewarded ad |
| `won` | Integer `level` | Record an eligible completed level for a potential break |
| `break` | Positive integer `id` | Attempt a ready interstitial when continuing |
| `buy`, `restore` | None | Start priced checkout or refresh Play ownership when permitted |
| `privacy` | None | Request the UMP privacy options form in the permitted context |
| `photo`, `share` | Request UUID `id` and Base64 string `jpeg` | Save or share the validated postcard |

| Android to game | Fields | Interpretation |
| --- | --- | --- |
| Service snapshot | `status`, optional `price`, `canRestore`, `ready`, `breakReady`, `privacy` | Replace the observed service state. Both ad readiness flags require `free` in the adapter. |
| Pause | Boolean `paused` | Combine with page visibility and dialog state |
| Ad event | `id` and `reward` | `started`, `granted`, `declined` or `dismissed` for the active request |
| Photo result | `id`, `photo` | `saved`, `cancelled`, `chooser` or `failed` |

Observers receive the current state immediately and can unsubscribe. With no bridge, the initial state is unavailable. The local game and saves still work. Native purchase, advertising and photo actions need the bridge. No purchase token, Play signature or signing credential is sent to JavaScript.

### Permissions and lifecycle

The source asks for `INTERNET`, `ACCESS_NETWORK_STATE` and `VIBRATE`. It explicitly removes `AD_ID` and `READ_BASIC_PHONE_STATE` during manifest merging. The retained debug APK also declares `WAKE_LOCK`, `FOREGROUND_SERVICE`, `com.android.vending.BILLING` and its app-specific dynamic receiver permission. Its permission list contains no location or broad storage permission. Check the merged release manifest again when dependencies or configuration change.

Android uses edge-to-edge display with transparent bars and transient bars by swipe. The host forwards gesture and cutout insets as `--safe-t`, `--safe-r`, `--safe-b` and `--safe-l`. Resume resumes the WebView, refreshes ownership and updates ad state. Pause changes foreground state and pauses the WebView. Destruction clears the reply proxy, closes service objects, detaches and destroys the WebView.

## Postcards and sharing

The map offers **My island** and unique completed seasonal looks. A chosen season is rendered afresh using the current island residents and decorations.

1. [photo.ts](game/src/ui/photo.ts) provides thumbnails, previous and next controls, swipe, zoom, fit or fill, hidden controls and a before/now comparison. These affect the preview only. Save and share wait up to 120 seconds for a matching request ID. Late replies cannot complete a new export.
2. `Scene.postcard()` draws the full island to a 1672 × 941 canvas. The game encodes a JPEG at quality 0.94 and sends only the Base64 payload. It prevents concurrent exports.
3. The host accepts a payload of 4–4,194,304 characters, decodes it and checks the JPEG MIME type and exact dimensions before handing it to Android.
4. **Save** opens `CreateDocument("image/jpeg")` with the suggested name `Gullberry-Cove.jpg`. A null result means cancellation. The app writes to the returned content URI on a background thread and reports success or failure.
5. **Share** writes a temporary JPEG in `cacheDir/postcard`. The [FileProvider path](app/src/main/res/xml/postcard_paths.xml) exposes that directory through `com.finnvek.gullberrycove.postcard`. The chooser uses `ACTION_SEND` and a read grant. Opening the chooser does not prove that the receiving app sent anything.
6. A later share attempts to remove cached postcards older than 24 hours. This is opportunistic cleanup. A photo saved to a user-selected destination remains separate.

## Premium and Google Play Billing

[Store.kt](app/src/main/java/com/finnvek/gullberrycove/Store.kt) uses the Play Billing client for a one-time `INAPP` product. The expected product is `remove_ads`. It is never consumed. The app chooses the first one-time offer with no rental details and no offer ID. Checkout requires Play’s formatted price and an available billing connection.

### What the player receives

- Ads are suppressed and the Golden Sail is drawn on the island at painting coordinates (934, 919). The boat is tied to current ownership.
- One otherwise priced rescue per regular attempt is free, even without an ad. The usual first free rescue through level 10 is preserved.
- On observing `owned` with `premiumGift` false, the game adds 500 coins, marks the gift claimed, refreshes the purse and requests one progress save. Further ownership events in that save cannot repeat the gift.
- Start over keeps the claim flag. Restoring to a fresh local save can grant another gift. Purchase restoration cannot restore the old island or reimburse spent coins.

### Ownership state machine

| Published status | Meaning and UI |
| --- | --- |
| `unavailable` | No reliable service result or no bridge. Play continues. No priced checkout or ads. |
| `checking` | A refresh or product detail lookup is in progress. Repeated checkout is unavailable. |
| `free` | Non-owner path after a successful online empty purchase result and successful detail query, or the test-ad path without a cached owner. Checkout still requires a price. |
| `checkout` | Play purchase UI requested. Game input and duplicate checkout are suspended. |
| `pending` | Payment still awaits completion. No new benefit is granted. |
| `owned` | A completed purchase or retained offline entitlement. Purchase controls are hidden and ads are excluded. |

The same offer component appears in Settings and, with the bridge, the Shop’s Premium details. Opening the shop card does not start a purchase. **Restore purchase** initiates a refresh. The offer observes status changes while open.

1. On activity resume, including initial launch, the store connects or queries current in-app purchases. Explicit restore also refreshes. The client enables automatic reconnection and one-time pending purchases. Each new lookup has a version counter and a 25-second timeout.
2. A successful purchase callback with a matching item is reconciled directly. Other callback outcomes trigger a refresh. When several matching entries exist a purchased one takes precedence.
3. The client checks package name, a single matching product, nonempty token and nonempty signature. These are local field checks. There is no independent cryptographic signature check or Finnvek purchase server in this flow.
4. A valid completed purchase grants ownership before acknowledgement. An atomic file stores a one-byte flag outside backup. Upgrade code replaces a previous larger cache and removes the old installation preference.
5. A previously cached owner continues to see `owned` while a check is unresolved. A failed query, invalid entry or offline empty list cannot by itself revoke access. A successful empty query on a network Android considers validated clears the cache and cancels outstanding acknowledgement work. Refund visibility depends on the state returned by Play.
6. For an unacknowledged purchase, the store schedules unique work `confirm-premium` with `KEEP`, connected-network constraint and one-minute initial delay, then attempts immediate acknowledgement. A successful immediate result cancels the fallback. The in-memory token prevents duplicate work for that active acknowledgement.
7. `PurchaseRetry` receives no purchase payload. It checks for the cache, connects again, queries Play and acknowledges a valid outstanding purchase. It retries connection, query, acknowledgement or timeout failures, with a 30-second limit per run. It closes the client when finished.

### Unused prototype

[verifier/package.json](verifier/package.json) describes a separate Node 24+ prototype using `google-auth-library`. [server.js](verifier/server.js) implements local HTTP endpoints for verification and notifications. [purchases.js](verifier/purchases.js) contains SQLite grant, retry and installation-based gift logic with [its own tests](verifier/purchases.test.js). This is an earlier architecture. The current Android app does not call either endpoint or require a service account, installation ID or grant database. Do not deploy the prototype as a release step for this build.

## Advertising and consent

[Rewards.kt](app/src/main/java/com/finnvek/gullberrycove/Rewards.kt) controls both ad formats. [reward.ts](game/src/platform/reward.ts) normalizes callback timing. [play.ts](game/src/ui/play.ts) owns the full-shelf decision. [win.ts](game/src/ui/win.ts) and [main.ts](game/src/main.ts) control the transition between regular levels.

### Gates and configuration

| Gradle property | Default | Effect |
| --- | --- | --- |
| `coveAdultAudience` | False | Only the literal string `true` enables the configured adult-audience path. The launch draft leaves the audience decision open. |
| `coveAdApp` | Empty | AdMob app ID, using a tilde between publisher and app numbers |
| `coveRewardedUnit` | Empty | Rewarded unit ID, using a slash between publisher and unit numbers |
| `coveInterstitialUnit` | Empty | Additional interstitial unit. A blank value prevents breaks. |
| `coveTestAds` | False | Debug-only sample app and unit IDs. Skips live billing refresh and disables checkout and restore. Release ignores this override. |

Production configuration requires the audience flag, app ID and rewarded unit. The interstitial additionally requires its own ID. The project’s [Gradle properties](gradle.properties) do not set these switches. User-level properties or command-line options can change a particular build. Keep production serving disabled until the audience decision and service checks are complete.

- For a configured, foreground, free player, consent refresh starts on the island when the current level exceeds 10. The controller requests the update once per instance. A required form is handled on the island. A direct run of consecutive levels can therefore reach an eligible level before consent has been refreshed.
- Ads require a successful refresh, no outstanding consent form, UMP permission to request ads and `free` ownership status. The privacy button reflects UMP’s required-options state. Native privacy options open only on the foreground island with no overlay.
- The SDK is initialized lazily on a background thread, once per process after successful initialization. The controller tracks a load generation to reject obsolete results. Screen changes, lost eligibility and privacy forms discard cached ads. The freshness limit is 55 minutes of elapsed time.
- The debug sample path bypasses the production ID and audience configuration gate. It still uses consent checks. An existing cached owner remains an owner.

### Rewarded rescue

The first ten regular levels never offer a rewarded ad. From level 11 the first priced full-shelf opportunity can request a load. An explicit **Watch an ad to put three back** button appears only when ready. An affordable coin choice and the free retry remain available when no ad is ready. Owners see the included rescue at the eligible price point.

Only one ad request runs at a time. The adapter matches the current sequence ID, and the UI checks the round and whether the offer still exists. The native callback records earning separately from dismissal. A successful dismissal with an earned reward returns `granted`. A skip, error or timeout pays nothing. Start and completion limits are 10 and 120 seconds. Closing an offer withdraws preparation.

### Interstitial break

An eligible free regular win sends `won` from level 15. The native controller can preload a break. The actual request is made only when continuing directly into the next regular level and only when ready. Returning to the island clears the opportunity. Daily play, launch, the island itself and an active puzzle do not initiate an interstitial.

```text
completed level >= 15
completed level − last interstitial level >= 5
current wall-clock time − last ad start >= 300,000 ms
```

The initial stored defaults are level 10 and time zero. An interstitial start writes both values. A rewarded ad start updates the time only. The level test uses level numbers, so restarting the island does not independently reset the stored interval. The five-minute rule gates interstitials. It does not impose a five-minute wait on an otherwise eligible rewarded rescue. A dismissed break resumes continuation without a rescue reward.

## Build, configuration and signing

### Toolchain

The [README](README.md#build-and-verification) specifies JDK 21, Node 26 with npm, Android SDK 37.2 and Microsoft Edge for browser tests. Set the SDK location through Android Studio, local SDK configuration or `ANDROID_HOME`. Open the root containing `settings.gradle.kts` in Android Studio. Use the supplied wrapper. The scripts use native Node execution of TypeScript files.

| Component | Configured or locked version | Source |
| --- | --- | --- |
| Gradle | 9.9.2, binary distribution with SHA-256 pin | [gradle-wrapper.properties](gradle/wrapper/gradle-wrapper.properties) |
| Android Gradle Plugin | 9.5.3 | [Root build script](build.gradle.kts) |
| Play Billing | 9.2.1 | [App dependencies](app/build.gradle.kts) |
| AndroidX Work Runtime | 2.12.0 | Background purchase acknowledgement |
| Google Mobile Ads Next-Gen | 1.7.0 | Rewarded and interstitial SDK |
| User Messaging Platform | 4.0.0 | Consent and privacy options |
| AndroidX Activity, WebKit | 1.13.1, 1.18.0 | Activity results, Back, local assets and web messages |
| AndroidX Fragment | 1.9.2 constraint | Activity Result compatibility for the document picker |
| JVM and Android testing | JUnit 4.13.2, AndroidX Test Ext JUnit 1.3.0, runner 1.7.0 | Unit and instrumented tests |
| TypeScript, Vite | 6.0.3, 8.4.6 | [game/package-lock.json](game/package-lock.json) |
| ESLint, typescript-eslint | 10.17.0, 8.77.0 | [eslint.config.js](game/eslint.config.js) |
| Vitest, Playwright Test | 5.1.2, 1.66.1 | [vitest.config.ts](game/vitest.config.ts), [playwright.config.ts](game/playwright.config.ts) |
| Atkinson Hyperlegible Next, Bitter | 6.0.0, 6.0.1 | Fontsource variable packages |

The Gradle settings use Google and Maven Central for dependencies and reject project-level repositories. Plugin resolution also includes the Gradle Plugin Portal. The project sets a 2 GB Gradle heap, UTF-8 encoding, two workers, in-process Kotlin compilation and AndroidX. The wrapper and installed package caches can require downloads on a clean machine. Offline gameplay and an offline build are separate concerns.

[package.json](game/package.json) defines the scripts and dependency ranges. Use its lockfile with `npm ci`. [tsconfig.json](game/tsconfig.json) applies strict checks, including unchecked indexing, unused locals and parameters, switch fallthrough and erasable syntax. TypeScript checks with no emit, ES2022 target and ES2023 plus DOM libraries. [Vite](game/vite.config.ts) builds for ES2023, uses a relative base, ES module workers, no asset inlining and no module-preload polyfill. The Android API minimum alone does not establish support for all required WebView features.

### Build pipeline

```text
:app:installGame   npm ci --no-audit --no-fund in game/
        ↓
:app:buildGame     npm run build:android → game/dist/android/
        ↓
:app:syncGame      Sync → app/build/generated/gameAssets/
        ↓
:app:preBuild      generated directory registered as main assets
        ↓
Android packaging  APK assets/ or AAB base/assets/
```

Gradle tracks the npm manifest and lockfile for installation. Game build inputs include `src/**`, `public/**`, `distribution/logo/**`, `index.html`, root game JSON files and `vite.config.ts`. Tasks can be up to date. Sync mirrors the generated output. Edit the game sources instead of a generated bundle.

**Run browser builds, Playwright and Gradle sequentially.** Vite empties its output directory on build. The npm `pretest:e2e` hook rebuilds the same directory that Android packaging reads. A concurrent build can remove files while another process serves or copies them.

### Windows commands

Run the following from the Android root in PowerShell. Stop on a failed command and inspect its output before continuing. These are instructions for a development run, separate from the recorded verification below.

```powershell
Set-Location 'C:\Dev\Gullberry Cove Android'
Push-Location .\game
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
```

To exercise only the browser bridge suite after installing dependencies, run `npm run test:e2e -- android.spec.ts` from `game/`. To produce just the Android web output, run `npm run build:android` there.

```powershell
.\gradlew.bat --no-daemon :app:testDebugUnitTest :app:lintDebug :app:lintRelease
if ($LASTEXITCODE) { throw 'Gradle verification failed' }
.\gradlew.bat --no-daemon :app:assembleDebug :app:assembleDebugAndroidTest
if ($LASTEXITCODE) { throw 'Gradle verification failed' }
```

The second command builds the app and instrumentation APKs. Running the test on a designated test device is a separate operation. Use `.\gradlew.bat --no-daemon :app:connectedDebugAndroidTest` only with the intended test environment connected. Debug and release share the application ID. Preserve an existing installation and its data when choosing a device and signing identity.

For a debug build with the Google sample ad IDs and live checkout disabled, use the following command. This writes the standard debug output path.

```powershell
.\gradlew.bat --no-daemon -PcoveTestAds=true :app:assembleDebug
```

### Outputs and signing

| Output | Location |
| --- | --- |
| Debug APK | `app/build/outputs/apk/debug/app-debug.apk` |
| Debug instrumentation APK | `app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk` |
| Release Android App Bundle | `app/build/outputs/bundle/release/app-release.aab` |
| Generated web assets | `game/dist/android/` and `app/build/generated/gameAssets/` |

The plain `:app:bundleRelease` task has no release signing configuration. For the signed upload bundle, run `.\build-release.ps1` in the Windows account that protects the upload key. The script locates `jarsigner.exe` through the active Java home, builds the release bundle, signs it in place with alias `gullberry-upload` and verifies it with `jarsigner -verify -strict`. The signed and unsigned workflows use the same path. Verify the actual artifact before distribution.

The external directory `%USERPROFILE%\.android\GullberryCove` holds `upload.p12` and the Windows-protected `upload.dpapi`. The script passes the password to the signer in a temporary environment variable and removes it in `finally`. Keep private material outside the project. Only the public upload certificate is suitable for sharing. A DPAPI file alone is insufficient for a portable password backup. Building and signing do not upload or publish the app.

## Tests and verification

### What each suite covers

| Test location | Scope |
| --- | --- |
| [puzzle.test.ts](game/tests/unit/puzzle.test.ts) | Set and shelf rules, obstacles, procedural levels, wishes, presents, place selection and saved state |
| [maker.test.ts](game/tests/unit/maker.test.ts) | Worker ordering, previews, cancellation, fallback, cache validation and retry selection |
| [store.test.ts](game/tests/unit/store.test.ts) | Migration, backups, newer schemas, conflicting writes, recovery, gift state and reset |
| [records.test.ts](game/tests/unit/records.test.ts) | Streaks, scores, challenge dates, awards and record integrity |
| [island.test.ts](game/tests/unit/island.test.ts) | Frame pacing, visible regions and camera framing |
| [foley.test.ts](game/tests/unit/foley.test.ts) | Distinct find sounds, duration, signal ranges and material characteristics |
| [platform.test.ts](game/tests/unit/platform.test.ts) | Bridge state, message matching, duplicate callbacks, concurrent requests and timeouts |
| [android.spec.ts](game/tests/e2e/android.spec.ts) | Simulated native service states, rescue eligibility, a rescue card that fits between Android's safe edges, pending payment, purchase restoration, gift, shop, Back and break timing |
| [play.spec.ts](game/tests/e2e/play.spec.ts) | Real page clicks, regular progression, saved boards, helpers, wishes, shop, obstacles, travel and rewards |
| [comfort.spec.ts](game/tests/e2e/comfort.spec.ts) | Keyboard use, loading and retry behaviour, offline assets, rotation and audio |
| [guide.spec.ts](game/tests/e2e/guide.spec.ts) | Contextual hints, in-place examples, rotation and combo pause |
| [layout.spec.ts](game/tests/e2e/layout.spec.ts) | Responsive layouts, narrow screens, large text and rotated end states, and a 320 by 713 phone in both orientations with Android's safe edges, Larger text and 200% text, where the choices on a card must show without scrolling |
| [living.spec.ts](game/tests/e2e/living.spec.ts) | Animated and still backgrounds, context loss and recovery, seasons, postcards and celebration skipping |
| [logbook.spec.ts](game/tests/e2e/logbook.spec.ts) | Independent daily progress, clock changes, daily retry and claimable awards |
| [mobile.spec.ts](game/tests/e2e/mobile.spec.ts) | Chart, postcard gestures, practice, album and decoration previews |
| [ServicesTest.kt](app/src/test/java/com/finnvek/gullberrycove/ServicesTest.kt) | Five JVM tests for purchase classification, revocation, frequency limits, reward settlement and cached ownership |
| [GameTest.kt](app/src/androidTest/java/com/finnvek/gullberrycove/GameTest.kt) | Actual WebView origin and bridge, Settings layout, policy intent, restore visibility and Back |

Vitest runs the Node unit files with two workers at most and a 20-second test timeout. Playwright uses the installed Edge channel, two workers, a 90-second test timeout and a 10-second action timeout. [serve.ts](game/scripts/serve.ts) serves the built game at `http://127.0.0.1:4186/assets/`. This approximates the nested URL path. Only an Android run exercises the actual WebViewAssetLoader and native SDKs.

[driver.ts](game/tests/e2e/driver.ts) monitors page errors, unexpected requests and file failures with explicit allowances for special cases. It can write JavaScript coverage when `COVE_COVERAGE=1`. [player.ts](game/scripts/player.ts) supplies reusable fixtures, near-win and near-loss situations, and interaction helpers. Its seeded inventories and dates are test data.

[validate-content.ts](game/scripts/validate-content.ts) checks catalogue counts, IDs, before and after pictures, foley, recordings, voices, sprites, landmark associations, positions, story lengths, distinct story finds, fact source entries and selected typography rules. [files.ts](game/scripts/files.ts) supports the source traversal. The validator checks the existence of references. The [fact register](game/docs/learning-sources.md) records a 22 December 2026 review using search summaries, with no subject-matter review. Its references need a full reading before educational reuse.

### Device coverage

The instrumented test uses portrait and landscape with three WebView configurations in each orientation.

| WebView width | WebView text zoom | Game Larger text |
| --- | ---: | --- |
| 320 dp | 100% | Off |
| Available width | 200% | On |
| 320 dp | 200% | On |

It checks scrolling and bounds for the guide, privacy link and purchase offer, conditional restore visibility, one intercepted external policy intent, the still-open game dialog and Back handling. This test changes WebView settings directly. It does not exercise a device-wide 200% Android font setting, every game screen or real TalkBack navigation.

### Evidence and its limits

**Checked for this document on 28 December 2026.** The standalone content validator passed with 84 finds, 10 places, 10 looks, 20 base animals, 10 islanders and 55 decorations. Read-only inspection of the retained APK and AAB found identical names and SHA-256 values for the 241 game entries after removing their package prefixes. All 234 current public files matched both packages. The other seven entries were the HTML file, built CSS, main JavaScript, worker, two fonts and logo. The packaged logo matched its source. The debug permission list was inspected with `aapt2`.

| Retained file | SHA-256 |
| --- | --- |
| Debug APK | `513E187DB96E89D603E25BFD5B9401757BC40B103C525B0AE75D8EACA35DD619` |
| Release AAB | `CA54A2D94CE8128476A05402A22AA0EDCB11C36E3EC73A11D5ED46C19F824933` |

These hashes match the [README record](README.md#client-only-billing-checks-on-28-december-2026). Comparing packaged files does not establish that the current TypeScript, CSS or Kotlin sources would reproduce the same binaries. No fresh compilation, signature verification, device run, live Play transaction or ad request was performed for this document.

**Previously recorded for the client-only billing build.** The README reports passing type checks, ESLint, content validation, 117 game unit tests, 15 Android bridge browser tests, five Android unit tests and both Android lint variants. It records release signature verification and a Samsung A13 Settings, restore and policy-link test at the sizes above. The external browser request was intercepted.

**Earlier build only.** The README also records an isolated build, 118 of 128 wider Edge tests passing initially and the ten failures passing on rerun after corrections. The earlier package contained 228 game entries. That build’s results cannot be combined with the later bridge suite as one full run of the current application.

Earlier Samsung Galaxy A13 SM-A135F observations used Android 14 and WebView 159.0.8154.107. They include force-stop recovery, progress after installing an update, JPEG saving and cancellation, Back, rotation, WebGL and settings scrolling. A short level 70 diagnostic used in-memory progress. It recorded roughly 34 frames per second over 11 seconds, a longest gap of 668 ms, a running AudioContext and 12 loaded audio files. This is limited diagnostic evidence. Long-session performance, audible quality and physical vibration require separate checks.

## Distribution and release status

[launch.md](store/launch.md) contains the English Play listing, conditional ad copy, privacy notice draft and release checklist. [premium.json](store/premium.json) is a product draft for `com.finnvek.gullberrycove`, product `remove_ads`, purchase option `premium`, with English (US) and Finnish listing text. It proposes one legacy-compatible permanent buy option without multi-quantity, available in Finland at EUR 4.99. The game reads the formatted Play price. The draft is not proof of a configured product, regional availability or a live listing.

The store folder also contains [island](store/island.png) and [puzzle](store/puzzle.png) images. The launch notes report a live Android privacy policy and a European consent message in 32 language variants. That is a historical project record. Current external service status was not independently checked for this reference.

### Open release checks

| Area | Evidence still needed before treating the feature as production-verified |
| --- | --- |
| Play setup | Confirm package, upload certificate, Play App Signing, version code, listing language, countries, price, product availability and internal-track installation. |
| Billing | Exercise success, cancellation, decline, pending and delayed completion, duplicate callbacks, interrupted acknowledgement, offline restart, restore on a fresh install and refund or revocation. |
| Audience and privacy | Decide the actual target audience. The present switch covers a confirmed adult configuration only. Review age rating, service eligibility, privacy URL, merged manifest, ads declaration and Data safety answers against the release build and observed traffic. |
| Advertising | Verify app and unit configuration, consent and privacy options, test-device behaviour, no fill, cancellation, network loss, late callbacks, owner transitions and zero owner ad requests. Confirm the developer website entry, store linkage and AdMob readiness separately. |
| Devices | Exercise the oldest intended WebView, tablet hardware, system font scale at 200%, 320 dp and their combination, both orientations, Larger text, TalkBack, real sharing, haptics, audio and sustained late-level performance. |

A local signed bundle and passing simulated service tests do not establish Google Play review, publication, real billing outcomes or live ad serving.

## Maintenance guide

| If changing… | Inspect together | Focused evidence |
| --- | --- | --- |
| A find or its unlock order | `FINDS`, `LOOKALIKES`, `OBJECTS`, both WebP states, foley, fact source, wishes and count checks | Content validator, puzzle and foley tests, album and restored boards |
| A place or season | `PLACES`, `CHAPTER`, saved indices, landmarks, masks, camera, thumbnails, dye and postcard gallery | Existing-save recovery, chapter boundary, both painters and postcards |
| A decoration or animal | IDs, sprite frames, coordinates, `onLand`, price order, voices, award and voyage references | Validator, shop preview, purchase, move and reload |
| A helper, score or obstacle | Pile rules, bot assumptions, generation, save validation, UI labels and guide practice | Puzzle and maker tests, realistic full shelf, retry and reload |
| Save fields | Fresh defaults, `VERSION`, cleaner, backup and pending paths, reset and migration cases | Store tests with old, invalid, future and conflicting saves |
| Premium or ads | Kotlin service logic, message shapes, status controls, pricing, launch draft and product ID | Platform tests, Android browser cases, JVM checks and appropriate Play or demo-device evidence |
| Responsive UI | Shared tokens, final mobile overrides, safe edges, focus and dialog scrolling | Relevant Edge cases plus both orientations at 320 dp, 200% and both together |
| Packaging | npm lock, Vite alias and output, Gradle input set, asset sync and host paths | Sequential build, package inventory, launch offline and update with saved progress |

For a browser-game change, compare it with the original import and deliberately port the relevant code or content. Preserve Android-specific services, touch controls and save semantics. There is no automatic upstream synchronization.

### Diagnosing common symptoms

| Symptom | First checks |
| --- | --- |
| Logo stays up or the game waits for pictures | Check the packaged HTML, hashed worker and image paths, local 404 responses and WebView support. The inherited connection warning can also indicate a missing bundled asset. |
| Purchases unavailable | Check that `window.Cove` exists, the build is not using demo ads, Play returned a usable result and the standard offer includes a formatted price. |
| Reward button absent | Confirm regular level 11 or later, first priced rescue, free ownership, configured build, island consent refresh, foreground state and an available load. |
| No interstitial after a win | Check direct continuation, completed level, both persisted limits, consent, ownership, unit ID and readiness at the time of the next-level action. |
| Different progress after an update | Check installed application identity, WebView origin, primary schema, recovery notice and whether data was cleared. A Play restore covers Premium only. |
| Some layouts look different from a screenshot | Identify the capture set, orientation, viewport, font zoom, in-game text preference and whether the file is a concept or a device capture. |

## Content reference

Jump to [places](#places-and-landmark-targets), [residents](#resident-requests), [wildlife](#wildlife-arrival-order), [board examples](#representative-regular-boards), [finds](#find-catalogue), [shop prices](#standard-shop-catalogue) or [guide topics](#guide-index).

The following tables use the Android copy’s identifiers and order. The linked source files retain the full dialogue, stories, facts, artwork coordinates and animation definitions.

### Places and landmark targets

The stored place index connects the puzzle destination with one or more touch targets. Coordinates are normalized centres from PLACES.

| Index | Destination | Centre (x, y) | Interactive landmarks |
| --- | --- | --- | --- |
| 0 | Boathouse | 0.275, 0.7 | Boathouse |
| 1 | Sauna beach | 0.665, 0.7 | Sauna, Bathing hut |
| 2 | Greenhouse | 0.18, 0.45 | Greenhouse |
| 3 | Café | 0.53, 0.48 | Café |
| 4 | Pine camp | 0.27, 0.25 | Pine camp |
| 5 | Red cottage | 0.42, 0.35 | Red cottage |
| 6 | Market | 0.62, 0.33 | Green cottage |
| 7 | Workshop | 0.79, 0.45 | Workshop, Storehouse |
| 8 | Windmill | 0.5, 0.13 | Windmill |
| 9 | Lighthouse | 0.77, 0.17 | Lookout, Lighthouse |

### Resident requests

The numbers count required sets of three. Each column represents one story round. The IDs match the find table below.

| Resident | Occupation | First story | Second story | Third story |
| --- | --- | --- | --- | --- |
| Otto | the boat builder | `bell` × 2 | `float` × 4 | `lifebuoy` × 4 |
| Saga | the sauna keeper | `basket` × 2 | `pail` × 4 | `mittens` × 4 |
| Viola | the gardener | `can` × 3 | `spade` × 4 | `vase` × 6 |
| Bruno | the baker | `biscuit` × 4 | `kettle` × 4 | `teacup` × 6 |
| Pip | the scout | `birdhouse` × 4 | `toyboat` × 4 | `sled` × 6 |
| Hilda | the knitter | `chair` × 4 | `sweater` × 4 | `accordion` × 6 |
| Nadia | the letter carrier | `jar` × 4 | `postcard` × 4 | `telephone` × 6 |
| Rosa | the mechanic | `radio` × 4 | `lamp` × 4 | `fan` × 6 |
| Magnus | the miller | `clock` × 4 | `scarf` × 6 | `pinwheel` × 6 |
| Iris | the lighthouse keeper | `battery` × 4 | `anchor` × 6 | `binoculars` × 6 |

### Wildlife arrival order

The order in WILDLIFE determines which species has arrived at a given level. The three voyage families are listed under Voyages.

| Wins | Current level | Species | Sprite ID | Movement |
| --- | --- | --- | --- | --- |
| 5 | 6 | Herring gull | `gull` | hop |
| 10 | 11 | Mallard | `mallard` | swim |
| 15 | 16 | Bumblebee | `bumblebee` | flutter |
| 20 | 21 | Red admiral | `admiral` | flutter |
| 25 | 26 | Red squirrel | `squirrel` | hop |
| 30 | 31 | Great spotted woodpecker | `woodpecker` | peek |
| 35 | 36 | White wagtail | `wagtail` | walk |
| 40 | 41 | Hedgehog | `hedgehog` | walk |
| 45 | 46 | Dragonfly | `dragonfly` | flutter |
| 50 | 51 | Eurasian oystercatcher | `oystercatcher` | walk |
| 55 | 56 | European hare | `hare` | still |
| 60 | 61 | Grey seal | `seal` | surface |
| 65 | 66 | Mute swan | `swan` | swim |
| 70 | 71 | Common frog | `frog` | hop |
| 75 | 76 | Barn swallow | `swallow` | flutter |
| 80 | 81 | Red fox | `fox` | walk |
| 85 | 86 | Tawny owl | `owl` | still |
| 90 | 91 | Eurasian otter | `otter` | surface |
| 95 | 96 | Roe deer | `roedeer` | still |
| 100 | 101 | Atlantic puffin | `puffin` | hop |

### Representative regular boards

Values come from planFor(level, 0). Kinds is the target number of distinct ordinary finds. Gift sets are listed separately. Obstacles show planned counts before placement. The gull number counts sets until departure.

| Level | Mood | Tiles | Kinds | Gift sets | Shape | Parcels | Ropes | Gull | Ice | Locks | Tide |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | normal | 9 | 3 | 0 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 2 | normal | 18 | 4 | 0 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 3 | normal | 27 | 5 | 1 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 4 | normal | 33 | 6 | 1 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 5 | normal | 39 | 8 | 1 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 6 | normal | 45 | 9 | 1 | wells | 0 | 0 | 0 | 0 | 0 | No |
| 7 | normal | 48 | 10 | 1 | hill | 0 | 0 | 0 | 0 | 0 | No |
| 8 | normal | 51 | 11 | 1 | twins | 7 | 0 | 0 | 0 | 0 | No |
| 9 | normal | 54 | 11 | 1 | ring | 8 | 0 | 0 | 0 | 0 | No |
| 10 | storm | 69 | 14 | 2 | hill | 10 | 0 | 0 | 0 | 0 | No |
| 11 | normal | 45 | 10 | 1 | bands | 7 | 0 | 0 | 0 | 0 | No |
| 15 | hard | 69 | 15 | 2 | twins | 12 | 0 | 0 | 0 | 0 | No |
| 16 | normal | 63 | 14 | 1 | ring | 11 | 3 | 0 | 0 | 0 | No |
| 26 | normal | 72 | 17 | 1 | cross | 16 | 4 | 5 | 0 | 0 | No |
| 36 | normal | 78 | 19 | 1 | twins | 0 | 0 | 0 | 3 | 0 | No |
| 50 | storm | 96 | 23 | 2 | twins | 28 | 0 | 0 | 0 | 2 | No |
| 65 | hard | 96 | 24 | 2 | ring | 30 | 0 | 0 | 0 | 0 | Yes |
| 70 | storm | 105 | 26 | 2 | hill | 34 | 7 | 10 | 6 | 4 | Yes |
| 100 | storm | 111 | 28 | 2 | ring | 40 | 8 | 11 | 7 | 5 | Yes |
| 140 | storm | 114 | 29 | 2 | hill | 43 | 9 | 13 | 8 | 6 | Yes |

### Find catalogue

The entry level is the earliest level in the regular selection pool. An available find need not appear on every board. The order follows FINDS. See [objects.ts](game/src/content/objects.ts) for the corresponding stories and facts.

| Pool from level | Find ID | Display name | Pool from level | Find ID | Display name |
| --- | --- | --- | --- | --- | --- |
| 1 | `bottle` | Glass bottle | 58 | `binoculars` | Binoculars |
| 1 | `chair` | Wooden chair | 60 | `plate` | Plate |
| 1 | `can` | Green watering can | 62 | `suitcase` | Suitcase |
| 1 | `clock` | Alarm clock | 64 | `fan` | Table fan |
| 1 | `jar` | Jam jar | 66 | `gramophone` | Gramophone |
| 1 | `bell` | Brass bell | 68 | `blanket` | Blanket |
| 1 | `radio` | Radio | 70 | `violin` | Violin |
| 1 | `basket` | Plastic basket | 72 | `jug` | Jug |
| 1 | `birdhouse` | Birdhouse | 74 | `top` | Spinning top |
| 1 | `biscuit` | Biscuit tin | 76 | `newspaper` | Newspaper |
| 1 | `camera` | Camera | 78 | `skates` | Ice skates |
| 1 | `barrel` | Rain barrel | 80 | `torch` | Torch |
| 1 | `hat` | Sun hat | 82 | `cuckoo` | Cuckoo clock |
| 1 | `vase` | Vase | 84 | `mirror` | Mirror |
| 2 | `battery` | Battery | 86 | `compass` | Compass |
| 4 | `spade` | Beach spade | 88 | `rake` | Garden rake |
| 6 | `toyboat` | Toy boat | 90 | `typewriter` | Typewriter |
| 8 | `float` | Glass float | 92 | `bowl` | Ceramic bowl |
| 10 | `scarf` | Scarf | 94 | `rockinghorse` | Rocking horse |
| 12 | `pot` | Plant pot | 96 | `sail` | Sail |
| 14 | `pail` | Tin pail | 98 | `scales` | Kitchen scales |
| 16 | `sweater` | Sweater | 100 | `globe` | Lantern globe |
| 18 | `kettle` | Kettle | 102 | `grinder` | Coffee grinder |
| 20 | `teddy` | Teddy bear | 104 | `generator` | Hand-crank generator |
| 22 | `umbrella` | Umbrella | 106 | `sewingmachine` | Sewing machine |
| 24 | `tile` | Tile | 108 | `frame` | Picture frame |
| 26 | `lifebuoy` | Lifebuoy | 110 | `stool` | Stool |
| 28 | `postcard` | Postcard | 112 | `drawer` | Drawer |
| 30 | `drum` | Drum | 114 | `bicycle` | Bicycle |
| 32 | `comb` | Comb | 116 | `saucepan` | Saucepan |
| 34 | `telephone` | Telephone | 118 | `hinge` | Door hinge |
| 36 | `mittens` | Pair of mittens | 120 | `pane` | Windowpane |
| 38 | `pinwheel` | Pinwheel | 122 | `bag` | Canvas bag |
| 40 | `lamp` | Desk lamp | 124 | `curtain` | Curtain |
| 42 | `anchor` | Anchor | 126 | `box` | Cardboard box |
| 44 | `teacup` | Teacup | 128 | `map` | Map |
| 46 | `sled` | Sled | 130 | `notebook` | Notebook |
| 48 | `shutter` | Shutter | 132 | `tube` | Paper tube |
| 50 | `accordion` | Accordion | 134 | `paperbag` | Paper bag |
| 52 | `crate` | Apple crate | 136 | `tub` | Storage tub |
| 54 | `boots` | Rubber boots | 138 | `claypot` | Clay pot |
| 56 | `oar` | Oar | 140 | `rooftile` | Roof tile |

### Standard shop catalogue

Each column group follows the interleaved SHOP order. Conditional merchant stock, special rewards and Premium are separate.

| Coins | Decoration | ID | Coins | Decoration | ID |
| --- | --- | --- | --- | --- | --- |
| 120 | Rope coil | `rope-coil` | 840 | Dock bench | `dock-bench` |
| 150 | Herb box | `herb-box` | 870 | Potting table | `potting-table` |
| 180 | Log seat | `log-seat` | 900 | Carved owl | `carved-owl` |
| 210 | Café easel | `cafe-easel` | 930 | Market parasol | `market-parasol` |
| 240 | Enamel sign | `enamel-sign` | 960 | Tool wall | `tool-wall` |
| 270 | Striped deck chair | `deck-chair` | 990 | Dune grass | `dune-grass` |
| 300 | Weather vane | `weather-vane` | 1020 | Stone wall | `stone-wall` |
| 330 | Spyglass | `spyglass` | 1050 | Signal pennants | `signal-pennants` |
| 360 | Buoy garland | `buoy-garland` | 1080 | Model boat | `model-boat` |
| 390 | Rain chain | `rain-chain` | 1110 | Stepping stones | `stepping-stones` |
| 420 | Trail marker | `trail-marker` | 1140 | Mushroom patch | `mushroom-patch` |
| 450 | Window basket | `window-basket` | 1170 | Book exchange | `book-exchange` |
| 480 | Gear sculpture | `gear-sculpture` | 1200 | Crate trolley | `crate-trolley` |
| 510 | Towel rail | `towel-rail` | 1230 | Wooden bucket | `wooden-bucket` |
| 540 | Wildflower bed | `wildflower-bed` | 1260 | Wooden kite | `wooden-kite` |
| 570 | Chart table | `chart-table` | 1290 | Compass rose | `compass-rose` |
| 600 | Anchor planter | `anchor-planter` | 1320 | Crate of treasures | `crate-open` |
| 630 | Flower arch | `flower-arch` | 1350 | Water pump | `pump` |
| 660 | Fern cluster | `fern-cluster` | 1380 | Firewood | `timber` |
| 690 | Bicycle stand | `bicycle-stand` | 1410 | Cargo tricycle | `tricycle` |
| 720 | Parts cabinet | `parts-cabinet` | 1440 | Carpenter’s bench | `woodbench` |
| 750 | Driftwood mobile | `driftwood-mobile` | 1470 | Beach larder | `rack` |
| 780 | Picnic blanket | `picnic-blanket` | 1500 | Sailmaker’s machine | `sewing` |
| 810 | Ship bell | `ship-bell` | 1530 | Keeper’s desk | `repairbench` |

### Guide index

The chapter and topic order below follows the live Island Guide.

| Chapter | Lesson titles |
| --- | --- |
| How to play | Making a set, Your seven spaces, Covered finds, A full shelf |
| Helpers | Undo, Magnet, Shuffle, Presents |
| Obstacles | Parcels, Ropes, A visiting gull, Ice, Locks and keys, The tide |
| Combos & treasures | Combos, Pearl treasure, Golden finds |
| Your island | Your island, Around the shore |
| Islanders | Islanders and wishes |
| Animals & finds | Animals, Making finds new |
| Decorating | Decorating |
| Adventures | Adventures |
| Daily challenge | Daily challenge |
| Records & awards | Records and awards |
| Saving your game | Saving your game, Sound and tips |

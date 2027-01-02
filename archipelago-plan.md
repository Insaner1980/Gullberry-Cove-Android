# Gullberry Cove for Android

## Archipelago expansion plan

**Status** — Design proposal for the Android project. No implementation or release is included. Island names, stories and unlock dates below are proposed content.

**Recommendation** — Build one full second island, Pinewood Island. Give it a complete 100-win journey and a permanent place on the Sea chart. Prove the crossing, a return visit and a saved mid-game restart before commissioning the other islands.

The player should recognise the puzzle immediately. What changes is the answer to “What will I bring back to life with my next win?”

### Contents

1. [The player experience](#1-the-player-experience)
2. [What stays the same](#2-what-stays-the-same)
3. [Pinewood Island](#3-pinewood-island)
4. [The chart and return visits](#4-the-chart-and-return-visits)
5. [Progress and existing saves](#5-progress-and-existing-saves)
6. [Android implementation](#6-android-implementation)
7. [Art and production](#7-art-and-production)
8. [Delivery and verification](#8-delivery-and-verification)

### Visual references

Jump to [Pinewood in summer](#a-landscape-the-player-can-read), [Pinewood under the northern lights](#northern-lights-on-the-home-screen), [both Sea charts](#sea-chart-layouts) or [the three future islands](#future-island-landscapes). The seven [original PNG files](screenshots/archipelago-concepts/) are stored with this plan, outside the Android game assets.

Use the paintings to guide composition, colour and landmark design. Build the interface, moving objects and characters as separate layers so the scene can respond to progress, screen size and player input.

## 1. The player experience

### A first crossing

At 60 wins the player can already reach Stargazer Isle. A small, distant line of pines on the chart hints at a longer trip. At 90 wins, a chart entry shows the remaining distance in wins. Neither addition interrupts play.

At the end of level 100, the usual celebration takes place at Gullberry Cove. The player opens the existing present and sees the puffin arrive. The next destination appears in the space already used for the next place choice. A short note from Otto reads “I used to hear the mill across the water. Last night I heard it again.”

The player chooses between **Ferry Landing** and **Mill Creek**. Either choice starts the same level 101 puzzle. The camera travels across the chart to a pale island covered in pines. The first completed set brings colour to the chosen shore. Winning restores that place and leaves nine more to restore. The next nine wins complete the island’s first summer.

Closing the game after the victory and before choosing a destination must leave a usable **Play level 101** button. Reopening the chart can replay the note. Replaying a note never pays out a prize.

### Proposed route

| Regular levels for a new player | Island | Distinctive scene | Long-term goal |
|---|---|---|---|
| 1–100 | Gullberry Cove | The existing coastal village | Bring the village back to life and see the first full cycle of looks |
| 101–200 | Pinewood Island | A wooded island with a lake, a mill and a ferry landing | Reopen the old mail route across the lake |
| 201–300 | Frosthaven | A northern harbour below snowy fells | Reconnect a string of winter shelters |
| 301–400 | Rosehaven | An orchard, garden terraces and a manor | Restore the island’s harvest fair |
| 401–500 | Driftwood Harbour | A shipyard and a sheltered fishing port | Launch the harbour’s first regatta in years |

Only Gullberry Cove and Pinewood belong in the first expansion. Keep unproduced islands off the live map. If Pinewood is still the newest island after its 100th win, continue regular levels there with the existing repeating seasons. No progress cap, empty route or forced restart.

### Why expand here

The current [season and voyage definitions](game/src/content/seasons.ts) open the three short voyages after 10, 30 and 60 wins. The [wildlife list](game/src/content/island.ts) ends with the puffin at 100 wins. The scenery starts repeating at level 101. The [84 puzzle finds](game/src/puzzle/levels.ts) continue unlocking through level 140. A second landscape at 101 gives players a new goal while the last finds are still appearing.

## 2. What stays the same

| Area | Invariant |
|---|---|
| Decisions on the board | Take exposed tiles, match three identical finds and manage the seven-space shelf. Keep the existing cover rules, obstacles, helpers, rescue choices and loss conditions. |
| Generation | Feed the original global level, difficulty adjustment and attempt history to the existing generator and workers. Keep seeds, deal selection, tile identities, visual discrimination rules and cache keys unchanged. |
| Difficulty | Retain hard levels, storms, rests and retry easing. Level 101 uses its current difficulty and never replays the tutorial. |
| Finds and wishes | Preserve the existing find order, wish selection, requested set counts and `withWanted` behaviour. A saved pile resumes exactly as stored. |
| Rewards | Preserve coins, streaks, helper balances, gifts every five wins, daily prizes and award criteria. Keep Premium, advertising and rescue eligibility tied to the same global state. |
| Timing | Keep the regular board untimed. No fuel, travel cost, waiting period, extra puzzle mode or requirement to finish a collection. |

**Proof of unchanged tactics** — Given identical input saves and moves, the current game and the expanded game must produce the same tile IDs, kinds, coordinates, covers, available moves, shelf, rewards and next board. Make the comparison with the same wish and attempt history. The destination affects the painting, names, sound placement and story only.

## 3. Pinewood Island

### A landscape the player can read

Place the ferry on the south coast, the lake in the centre and the mill where the stream reaches the sea. Keep the mail house and lake crossing near the centre so a portrait phone shows the main story. Leave enough open water below the island for the existing home controls. Give each location a different silhouette that remains legible in a small choice thumbnail.

![Pinewood Island in summer with a central lake, red watermill, yellow mail house and ferry landing](screenshots/archipelago-concepts/01-pinewood-summer.png)

**Summer layout reference** — This painting matches the 1672 × 941 logical world. Use it to mark out the ten restoration areas and camera centres. Check the bridge, wheel, ferry and both lake piers against the final artwork before fixing their tap areas. Keep the ferry and canoe out of the background wherever they will move.

Use the existing ten-place chapter. Each place can be restored in any offered order. The following indices are permanent within Pinewood once shipped.

| Index | Place | First restoration | Detail the player can revisit |
|---|---|---|---|
| 0 | Ferry Landing | The gangway drops and the ferry ties up | A bell answers a tap |
| 1 | Mill Creek | Water reaches the wheel and it starts turning | The wheel speeds up briefly |
| 2 | Birch Bridge | Missing planks return across the stream | Footsteps pass from bank to bank |
| 3 | Lakeside Sauna | Smoke curls out of the chimney | A small cloud of steam drifts over the lake |
| 4 | Forest Nursery | Rows of young pines appear | A watering can tips over the seedlings |
| 5 | Mail House | The shutters open and a flag rises | Read the latest unlocked letter |
| 6 | Berry Clearing | Berry bushes fill out beside a picnic table | A basket fills with berries |
| 7 | Canoe Shed | A repaired canoe slips into the lake | A paddle leaves a widening ring |
| 8 | Fire Lookout | The observation deck and weather vane return | The vane turns with a gust |
| 9 | North Pier | A second landing appears across the lake | The pier lights reflect in the water |

On later visits to the same place, use seasonal details such as frost on the railing, leaves in the millrace or evening lamps. Avoid repairing an already intact bridge every ten wins. In reduced motion, show the completed state immediately.

### A story that lasts 100 wins

The ferry has returned but letters for the far side of the lake are still sitting in an old mailbag. Three new residents gradually piece together the route. Each milestone adds one short illustrated entry to the Mail House. The final reveal is a working mail canoe that travels between the two piers whenever the player visits.

| Local wins | Look completed | Story and lasting change |
|---:|---|---|
| 10 | Summer | Aino, the ferry keeper, finds a mailbag beneath the gangway. She stays at the landing. |
| 20 | Autumn | The first letter names a miller. A carved route marker appears at Mill Creek. |
| 30 | Winter | Eeli, the millwright, returns with the missing half of the marker. |
| 40 | Northern lights | The joined pieces show the outline of a crossing. A lantern appears on North Pier. |
| 50 | Spring | The thaw reveals a damaged canoe. A repair bench appears at the shed. |
| 60 | Midsummer night | Linnea, the postal boat pilot, recognises her family’s canoe and moves into the Mail House. |
| 70 | Summer | The residents finish the hull. A freshly painted canoe waits on the bank. |
| 80 | Heather time | A route board shows both landings and the shallow rocks between them. |
| 90 | Golden evening | Lamps glow at both ends of the crossing. The last envelope gets an address. |
| 100 | Misty morning | The canoe delivers the letters. A permanent mail run and a commemorative postcard unlock. |

Add five local wildlife encounters at 5, 25, 45, 65 and 85 wins. Proposed subjects are a black-throated diver, a capercaillie, a beaver, a pine marten and a Siberian jay. Stage them at distinct habitats with one short tap response each. Verify any educational claims before adding them to the collection.

Use the existing win screen for a short acknowledgement and let players read the full letter later. On a busy win, the existing thank-you and present retain priority. A letter, animal or landmark detail can be derived directly from wins, so skipping a sequence cannot lose it. All additions are cosmetic. The new characters do not enter the original wish selector.

### Northern lights on the home screen

![Snow-covered Pinewood with aurora reflections and the Play level 140 button for North Pier](screenshots/archipelago-concepts/03-pinewood-northern-lights.png)

**Season and interface reference** — Keep the summer shoreline, paths and building positions aligned through the winter transition. Use reflected colour on the water and warm windows to make the piers easy to find. The wider framing illustrates a landscape phone. Use the summer scene for coordinates and check the portrait crop separately.

The example shows North Pier as the last place chosen for level 140. Read the actual destination, progress, coin balance and level from the save. Keep the existing controls interactive and the exported postcard free of interface elements.

### Content ownership

- **Cove** keeps its residents, story objects, voyage animals, cottage choices, movable decorations and shop placements. All existing purchases remain usable there.
- **Pinewood** has three local residents, five animals and fixed story improvements. Show them in an island-specific section of Finds. Keep the existing animal award and its denominator unchanged. New keepsakes live in the scene or the album, outside the puzzle find pool.
- **Shared** currency, helpers, puzzle finds, existing wishes, Daily, records, settings and Premium remain accessible from either island. Show the Golden Sail at a suitable water anchor on each island for owners. Use the same entitlement and one-time gift flag.
- **Across the water** a Cove wish completed on Pinewood produces the original portrait, text and coins as a letter from home. Skip the camera trip to the Cove resident’s coordinates. Place the restored item in the Cove. A decoration earned away from home should say where to find it. Never aim the Pinewood camera at a Cove reward.

## 4. The chart and return visits

Extend the existing **Sea chart** entry. Use two labelled views, **Islands** and **Voyages**, with **Postcards** available for the island being viewed. Preserve all three existing voyage searches, their unlocks, their gifts and the ability to reread their postcards. Opening the chart from a voyage prompt should go directly to Voyages.

### Sea chart layouts

| [First expansion, two islands](screenshots/archipelago-concepts/02-sea-chart.png) | [Long-term route, five islands](screenshots/archipelago-concepts/07-archipelago.png) |
|---|---|
| ![A ferry connects Gullberry Cove and Pinewood Island on the Sea chart](screenshots/archipelago-concepts/02-sea-chart.png) | ![The full route rises from Gullberry Cove through Pinewood Island, Frosthaven and Rosehaven to Driftwood Harbour](screenshots/archipelago-concepts/07-archipelago.png) |

Use the two-island layout for the first release. The five-island view shows how the route can grow, starting at the bottom and alternating sides. Keep the ferry route in open water and each label directly beneath its island. Make the illustration and its label one accessible destination. If names or touch targets become crowded, allow vertical scrolling while keeping the route order and readable text.

### Travel behaviour

| Player action | Expected result |
|---|---|
| Select a locked island | Show a preview and the number of regular wins left. Never spend coins or start a board. |
| Visit a completed island | Show its last completed look, residents, earned objects and photo controls. Taps still work. Hide the next-place action for this island. |
| Open Shop on Pinewood | Explain that the current shop decorates Gullberry Cove. Offer **Visit Cove shop** and return to the previous view after the player finishes. |
| Press Play while visiting | The label identifies the current route, for example **Continue level 137 on Pinewood**. Return to that island and resume the exact board. |
| Use Back | Close the current sheet first. From a visit, return to the active island before handing Back to the Android host. |
| Return after closing the app | Open the active island. Keep the previous visit temporary and preserve all saved edits. |

Distinguish the island receiving the next win from the island being viewed. Visiting is available from home, including while a board is suspended. It cannot change `place`, `done`, the pile, current wish, attempts or difficulty. Opening a chart, travelling or taking a photo must never trigger a level-completion ad.

Keep the existing beach find limited to one per global level. Show it only on the active island. Keep the merchant and other Cove-specific visitors on their original schedule at the Cove. Direct any relevant guide hint there. Do not copy the same reward into two scenes.

## 5. Progress and existing saves

### One level counter

Keep `progress.level` as the next regular level. A new player’s Pinewood start is 101. Store the first Pinewood level once as `pinewoodStart` so an update never silently transfers a partly restored chapter to another map.

| Quantity | Rule |
|---|---|
| Completed regular wins | `progress.level - 1` |
| Active island | Cove before `pinewoodStart`, Pinewood from that level onward |
| Active local level | Global level in the Cove, otherwise `progress.level - pinewoodStart + 1` |
| Pinewood wins | `max(0, progress.level - pinewoodStart)` |
| Local season | Existing `looksOf(chapterOf(localLevel))` |
| Last completed Cove look | After crossing, use the fresh look of the chapter containing `pinewoodStart - 1` |
| Current chapter | Keep the existing `place` and `done` indices for the active island. Both islands have ten places. |

All starts must coincide with the first level of a ten-level chapter. Existing place validation, storm timing and the length of a chapter then stay aligned. A completed island needs no second copy of the active game. Its finished appearance and unlocked letters can be derived from its completed wins. Do not save an independent balance, board or claim ledger per island.

### Upgrade from the current save

The current [progress schema](game/src/save/progress.ts) is version 10, which added `pinewoodStart`. A further change to the schema should use version 11 and retain the same WebView origin and storage key. Saves from version 9 follow this migration policy.

| Save found on first upgrade | Result |
|---|---|
| New save or next level at most 100 | Set `pinewoodStart = 101`. A suspended level 100 remains in the Cove. |
| Legacy save already beyond 100 | Preserve the entire current Cove chapter, including any chosen next location. Set `pinewoodStart = 10 * ceil(level / 10) + 1` once. The chart explains how many wins remain until departure. |
| Level 103 with a partly filled shelf | Restore that exact pile at the chosen Cove place. Level 111 becomes Pinewood’s first level. |
| Level 250 with or without a saved board | Keep level 250 in the Cove. After one win, open Pinewood at 251. No earlier levels are replayed. |
| Save already containing a valid start | Reuse it across every load and future update. Never calculate a later start just because the player advanced. |

This deliberately lets veterans finish up to ten more Cove levels. It gives them the complete Pinewood story, even if they are already past level 200. At 100 wins the chart can show the unlocked route while a legacy chapter is being finished. State the actual departure condition clearly.

1. In [store.ts](game/src/save/store.ts), resolve the primary, backup and eligible pending snapshot under the current lock and revision rules. Current pending recovery checks the exact version and all current keys. Handle a complete same-revision version 9 pending snapshot against its original fields before requiring the new field. Reject stale or incomplete pending data. Preserve newer unsupported saves.
2. Clean the selected snapshot, apply the migration once and validate the start as a safe chapter boundary at or after 101. Reject an impossible deferred start beyond the next permitted chapter. If a migrated start is damaged, prefer a valid matching backup before assuming an island. Never reinterpret an ambiguous suspended board silently.
3. Keep valid regular and daily piles, undo state, wish progress, previous choices, placements, records, purchases and settings. Write through the existing save path. If writing fails, keep the recoverable source and surface the existing storage warning. Verify a second load is identical apart from normal revision changes.
4. Keep reset semantics, including retained settings and the Premium gift flag. A reset begins at level 1 with the normal route. Before a later island ships, extend the same chapter-boundary policy to its start. Leave previously saved boundaries intact.

### The crossing is a single win

Capture the completed island, place, look and camera targets **before** incrementing the global level. Run the existing reward, wish, record and save sequence once. At the crossing, clear the completed chapter through the existing place progression and select a valid Pinewood destination. Use the same two landing options for both the saved default and the choice card. Keep normal place selection after arrival.

Render the old island’s celebration from the captured context, including its last animal and gifts. Generate the next-place previews from the new context. Change the live painting on departure or when returning home. A restart after the save goes straight to the new route. It must never replay rewards. Daily wins, failed attempts, skipped animations and chart visits cannot advance the route.

## 6. Android implementation

The Android app loads its own TypeScript game in a WebView. Keep the work in this checkout. Bundle both islands for offline use. The browser project is a separate product and needs its own decision about porting the expansion.

### Data and control flow

Introduce a small island definition in `game/src/content/archipelago.ts`. Start by pointing the Cove definition at the existing data. Give Pinewood its own content file. Keep the definition limited to the information the two scenes actually need.

| Data | Intended use |
|---|---|
| Stable ID, display name, chart art and route note | Identify the island independently of display order or translated text |
| Ten places with permanent local indices | Drive place selection, thumbnails, restoration masks, camera and level title |
| Landmark bounds, light points, shoreline, water anchors and moving parts | Keep touch targets, effects, decorations and boats on the correct terrain |
| Before and summer paintings, seasonal map, motion map and sprite references | Resolve all rendering paths from the same island |
| Residents, wildlife, story milestones and celebration cues | Derive the visible cast and earned details from local progress |

Use one pure calculation for the active island and local level. Pass the resulting island and look to the scene and previews. Keep the viewed island in temporary UI state. Capture a separate immutable description of the just-finished scene for victory playback. Do not copy the full save into each scene.

### Integration points

Paths below are relative to [game/src](game/src).

| Files | Required change |
|---|---|
| `content/seasons.ts`, `save/places.ts`, `save/progress.ts`, `save/store.ts` | Resolve local looks, validate ten place slots and migrate the start boundary. Keep short voyages in `ISLES`. Never append Pinewood places to the global `PLACES` array because its length sets the chapter size. |
| `main.ts` | Resolve the save before island-specific preloading. Route `setIsland`, `populate`, `goHome`, `goOn` and `stockUp` through the selected scene. Preserve the existing transition counter so a late load cannot replace a newer scene. |
| `ui/home.ts`, `ui/voyages.ts`, `ui/places.ts`, `ui/touch.ts` | Use the viewed island for exploration, landmarks and postcards. Use the active island for the Play target, season progress and next-place choices. Keep chart routes accessible without pinch gestures. |
| `ui/play.ts`, `ui/win.ts`, `ui/wish.ts` | Resolve the correct location, look and arrival target. Replace Cove-only effects triggered by raw indices with island-specific choices. Daily keeps its existing board, scoring and progression rules. Use the active island for the backdrop. |
| `island/scene.ts`, `island/village.ts`, `island/celebration.ts`, `island/effects.ts` | Bind landmarks, lamps, celebrations, actors and touch positions to the loaded island. Keep cottage paint, windmill sails and the lighthouse beam in the Cove. Give the Pinewood mill its own waterwheel. |
| `island/dye.ts`, `island/living.ts`, `island/still.ts`, `art/assets.ts` | Pass the island through full paintings, cropped previews, masks and both rendering paths. A summer texture from one island must never satisfy a request for the other. |
| `ui/photo.ts`, `ui/voyages.ts`, `island/scene.ts` | Derive gallery entries from each island’s completed local chapters. Use that island’s grey painting for Before and the corresponding residents for Now. Preserve existing full-island JPEG export and sharing. |
| `audio/audio.ts`, `ui/handbook.ts`, `ui/mobile.css` | Check position-based sounds, guide targets, safe areas, accessible labels and long island names. Reuse existing sounds where they fit. |

**Keep the puzzle boundary explicit.** The route must never become an input to `makeLevel`, `planFor`, `target`, the solver, worker queue, retry selection or `Pile`. Leave `FINDS`, `PEOPLE`, the base wildlife list and the existing shop order stable. Adding island content directly to those lists can change board selection, wishes, awards or gifts.

### Rendering and interaction

- Reuse the existing scene and camera. On a switch, clear transient sparks, visit animations, hit boxes, placement previews, old light sources and actor locations. Bind all new geometry before enabling taps. Reject late work from a previous island, including postcards and thumbnail loads.
- Keep each named resident in one scene position per frame. A celebration can replace the normal pose. The speaker stays at the thank-you camera target. A portrait on a card remains valid. Preserve intentional flocks. Verify that a character drawn in an animation leaves no invisible tap target at the old location.
- Share the same landmark positions across the live view, still fallback, cropped previews, touch detection and photographs. Pinewood objects need their own tap responses. Avoid passing unknown local IDs into Cove story lookup.
- If an island fails to load, leave the last valid view available and offer a retry. Preserve the destination and saved pile. Never generate a replacement deal or silently paint the wrong island. Keep Back available during a stalled transfer.

## 7. Art and production

Use the Cove’s warm, hand-painted Nordic style. Pinewood should be recognisable from the outline of its inland lake, a tall lookout and the millrace even in the grey painting. Keep the sea visible on the edges for the existing camera. Use deep pine greens, silver birch bark and a yellow mail house as the visual landmarks.

| Deliverable | First expansion |
|---|---|
| Matched paintings | One grey and one restored summer image at the current 2560 × 1441 source size. Derive both from the same composition so roofs and shores do not move during restoration. |
| Seasonal and motion maps | One 1280 × 1080 seasonal data image and one 1024 × 576 motion image. Preserve the channel layouts used by the current shaders. |
| Placement data | Ten place centres and reveal sizes, landmark hit areas, light points, shore boundaries, safe water routes and camera anchors in the existing 1672 × 941 logical world |
| Character art | Three resident sprites and portraits, five wildlife sprites, plus the small number of poses needed for the planned actions |
| Story art | Ferry, mill wheel, route markers, mail canoe, lamps and milestone objects. Reuse these illustrations for the ten letters where practical. |
| Chart and album | One Pinewood chart illustration, one route line and one commemorative postcard composed from the completed scene |

**First production risk** — [dye.ts](game/src/island/dye.ts) mentions `build_seasons.py`, but the script is absent from this checkout. Locate the original art workflow or document a repeatable way to author the maps. Test a shoreline, a lit window, a tree crown and the mill stream in summer, winter and night before producing final art. Confirm that water never ripples across the bridge or walls.

Keep the painters’ current base and fresh looks only for the loaded island. Load small chart previews on demand. Check retained blobs, object URLs, decoded bitmaps, dark copies and WebGL textures during repeated travel. Release island-specific resources after use without invalidating shared sprites. Measure package growth, cold launch, time to first playable board, crossing time and peak memory against the current Android build on the same phone.

### Future island landscapes

These three paintings guide later expansions. Each uses the same 1672 × 941 frame as Pinewood. Preserve the distinctive coastline and primary landmark when deriving the smaller Sea chart illustrations.

#### Frosthaven

![Snowy fell with a lantern trail connecting three shelters above a red harbour lodge and reindeer paddock](screenshots/archipelago-concepts/04-frosthaven.png)

Follow the lantern trail from the harbour up the fell. Use the three shelters as visible milestones as the player reconnects the winter route. Keep the trail legible against the snow even with motion disabled.

#### Rosehaven

![A cream manor above terraced rose gardens, an apple orchard and a waterfront harvest fair](screenshots/archipelago-concepts/05-rosehaven.png)

Keep the orchard on the left and the manor on the upper terrace. The rose arch and fountain lead the eye down to the fair. Add stalls, fruit crates and pennants as the harvest preparations advance.

#### Driftwood Harbour

![A sheltered horseshoe harbour with a boat under construction on the left and racing sailboats in the bay](screenshots/archipelago-concepts/06-driftwood-harbour.png)

Keep the curved quay and open harbour entrance clear for the regatta. Show the hull taking shape on the slipway and the finished boat on the water. When the boat launches, remove its earlier form from the yard.

## 8. Delivery and verification

### Build in this order

| Stage | Work | Evidence needed before proceeding |
|---|---|---|
| 1. Baseline | Capture representative existing saves, board results and Cove views from the Android checkout. Use synthetic player data. | Repeatable comparisons for levels 99, 100, 101, 103, 140, 200 and 201, including retries and a suspended board |
| 2. Route and save | Implement the progression calculation, migration, win boundary and return-visit rules. Keep the Cove as the initial rendering reference. | Old saves reload twice without drift. Progression and board comparison tests pass. |
| 3. Playable crossing | Use a draft Pinewood painting with ten addressable regions. Fully illustrate Ferry Landing and Mill Creek first. Connect the chart, arrival, return, photo and restart flows. | Play 100 through 102 offline, return to the Cove, change a decoration and continue the same Pinewood pile. Verify a later season with a test save. |
| 4. Complete Pinewood | Finish the other eight locations, masks, character art, ten letters, local wildlife, sound cues and gallery. | Every location works as the first and last choice. All ten chapter endings are reachable. The mail canoe persists beyond win 100. |
| 5. Android validation | Run the checks below on the finished content. Compare with the baseline and inspect the packaged assets. | No changed puzzle outcomes, lost progress, duplicate actors or rewards, broken offline paths or growing resource use across repeat trips |

### Acceptance checks

| Test | Pass condition |
|---|---|
| Same tactics | Compare both destination choices with identical global level, ease, losses and wish. Replay the same moves and compare every board state, including undo, shuffle, one loss, retry and rescue. Control any random inputs in the test. |
| Crossing | Win 100 normally, skip the show, leave during the present, restart before choosing and restart after choosing. Verify one level advance, one normal present, the puffin and the existing 100-win award behaviour. |
| Existing players | Cover version 9 saves at levels 99, 100, 101, 103, 110, 150 and 250. Include a selected place, a partly filled shelf, an unfinished wish, pending recovery, a damaged primary with valid backup, a newer save and a failed write. |
| Story and repeats | Check each milestone immediately before and after the threshold. Visit again after 100 Pinewood wins. Continue past global level 200 with only two islands installed. No repeated claims or missing story art. |
| Other modes | Finish Daily, replay a voyage, collect a beach treasure and switch islands repeatedly. Only a regular win moves the route. No additional coin, chest, Premium or ad events. |
| Scene accuracy | Exercise all ten places, including a final win at each one. Check animated and reduced-motion scenes, speaker positions, tap targets, Before/Now, seasonal photos and the still fallback after graphics loss. |
| Mobile layout | Check portrait and landscape at normal size, 320 dp width, 200% font scale and both together. Include Larger text, TalkBack, Android Back, rotation, chart zoom, long destination labels and the return from a suspended level. Distinguish browser approximations from device checks. |
| Endurance | On a lower-memory Android phone, alternate islands at least 20 times, open photos and resume a late board offline. Compare settled memory and frame times with the baseline. Investigate sustained growth, blank frames or a lost WebView. |

### Repository checks for the future implementation

Extend [the content validator](game/scripts/validate-content.ts) with separate per-island checks. Retain the Cove’s existing counts. Validate unique IDs, ten places, legal bounds, milestone order, image dimensions, sprite references, tap targets and the required artwork for every shipped island.

Use [the unit tests](game/tests/unit) for save, route, reward and puzzle comparisons. Extend [the browser tests](game/tests/e2e) for the crossing, visitors, actors, photos and responsive layout. Run the existing game checks from `game/` in sequence with `npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:content` and `npm run test:e2e`. Then run the Android build and device checks described in [README.md](README.md). The browser tests and Gradle packaging share a build output and must run sequentially.

**First decision after the prototype** — Compare the two completed Pinewood locations with the Cove on a phone. Continue full production only if a player can identify the destination, understand what the next win restores and return to the original island without help. If those actions are unclear, improve the chart and the crossing before producing more islands.

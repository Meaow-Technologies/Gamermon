# Changelog

All notable changes to **Gamermon** are documented here.
The project follows semantic versioning within the `0.1.x` series while in active early release.
The structured source of truth rendered on `/info` lives at `packages/shared/src/changelog.ts`.

## [0.1.25] — 2027-01-02
### Mobile Playing Page Rework & Zero-Overflow Layout
- **Fixed:** Fixed the mobile `100vh` vs `100dvh` height mismatch (`index.html`, `App.svelte`, `RoomPage.svelte`) that caused blank gaps above the bottom action bar on Android Chrome/Safari.
- **Fixed:** Fixed phantom horizontal/vertical scrollbars on Classic (`MonopolyBoard.svelte`) and Möbius (`MobiusBoard.svelte`) boards by changing player bead overlay containers from `overflow-visible` to `overflow-hidden`.
- **Changed:** Reworked `MonopolyTable.svelte` on mobile into a pinned 3-band flex layout (pinned top bar + compact player strip / full-width board + live chat & events / pinned in-flow bottom bar) so chat messages, chat input, and `Roll Dice` stay visible at `360×660`, `390×844`, and taller phones with zero scrolling needed.
- **Fixed:** Removed floating left/right `<` and `>` pull tabs that overlapped board tiles; moved Spectators (`👁`) into the top bar and `Tools` (with status badge) into the bottom bar.
- **Fixed:** Centered mobile floating `DeedCard`, bumped chat `<input>` to `text-base` (prevents iOS Safari auto-zoom), added `.gm-no-scrollbar`, and cleaned up unused edge-touch handlers.
- **Fixed:** Hardened post-update WebSocket reconnection (`wsClient.svelte.ts`, `auth.svelte.ts`, `RoomPage.svelte`, `GameRoomDO.ts`, `_headers`) with a 6s handshake timeout, 50s staleness watchdog, jittered retry, `online`/`visibilitychange` wake-up, timed `/api/auth/me` retries, `must-revalidate` on `/` & `/games/*`, DO `webSocketError` cleanup & closing-socket filtering, socket teardown before auto-reload, and a `Reconnecting…` pill with `Retry`/`Reload Page` fallbacks.
- **Added:** Completed all **22/22** Möbius Citadel Ring 1 & 2 studio-generated transparent WebP logos (`buddhist_sect`, `kunlun_palace`, `murim_alliance`, `demonic_cult`, `asgard`, `vedas`, `eden`, `chronos_order`, `void_sovereign`, `jade_palace`), removed the 10 replaced SVGs, and updated shared slots on Classic **Mythology** and **Xianxia** boards (`29` SVGs + `22` WebPs).
- **Fixed:** Restored vertical scrolling on the mobile waiting room lobby (`RoomPage.svelte` scroll containers inside `App.svelte`'s `h-dvh overflow-hidden` shell) and extended the mobile playing-page chat panel flush to the bottom action bar (`min-h-[11rem]`, zero bottom gap, tighter Band 3 padding).
- **Added:** Upgraded **12/15** Classic **Mythology** logos to bespoke studio-generated transparent WebPs (`delphi`, `troy`, `bifrost`, `lethe`, `mount_meru`, `valkyries`, `griffin`, `phoenix`, `ambrosia`, `mead_hall`, `hephaestus_forge`, `duat`), removing the 12 replaced SVGs.
- **Added:** Completed **15/15** Classic **Mythology** logos (`avalon`, `atlantis`, `takamagahara`) and upgraded **8/19** Classic **Xianxia** logos (`bamboo_valley`, `cloud_pavilion`, `spirit_market`, `sky_ferry`, `dragon_gate`, `star_bridge`, `mount_hua`, `qingcheng`) to studio-generated transparent WebPs with enclosed white text/coin-hole counters punched out, removing the 11 replaced SVGs.

## [0.1.24] — 2027-01-02
### Mythology & Xianxia Classic Board Editions
- **Added:** Two full 40-tile Classic board themes — **Mythology** (parchment, terracotta & Olympian bronze) and **Xianxia** (rice-paper, jade-celadon & cinnabar ink) — keeping all Classic mechanics, prices, and rents identical while theming all 28 properties, sector titles, and palettes.
- **Added:** `34` new non-square bespoke SVG emblems in `apps/web/public/logos/myth/` (`15`) and `apps/web/public/logos/xianxia/` (`19`), visually verified (fixed `BIFRÖST`, `LETHE`, `PENGLAI ISLE`, and `MERU`). Reuses all `22` existing studio WebP/SVG mythic & Xianxia assets (`56/56` slots mapped).
- **Added:** Host-selectable `boardEdition` (`modern` | `vintage` | `mythology` | `xianxia`) across Create Room, Change Room Setup, Open Rooms badges, `GameRoomDO`, `BoardPreview`, `MonopolyBoard`, `DeedCard`, `/dev`, and the in-game corner gear cycler.
- **Fixed:** Updated `BoardPreview.svelte` from `23` → **`24` Mystery cards**.
- **Fixed:** Fixed mobile in-game chat getting crushed under the board (`flex-1` removed from mobile board `<section>`, `min-h-dvh` on mobile, `min-h-[11rem]` on chat box, and moved `Chat only`/`All feed` into a slim header bar).
- **Fixed:** Fixed spurious `"Live update applied — game paused for 5 seconds"` pauses in `GameRoomDO.ts` by only pausing for real migrations (`notes.length > 0`) or genuine `CF_VERSION_METADATA.id` changes.

## [0.1.23] — 2027-01-02
### Restore Walmart, Bust Logo Cache & 12 Studio-Generated Brand Logos
- **Fixed:** Restored **Walmart** at position `#3` in Möbius Citadel (`packages/monopoly-engine/src/mobius.ts`), removing `Aldi` and `aldi.svg`.
- **Fixed:** Made static asset caching 100% bulletproof via automatic build-time SHA-256 content hashes (`?h=<8-char>`) in `apps/web/vite.config.ts` + `assetUrl.ts` across all `/logos/*`, `/memes/*`, `/brand.jpg`, `/creator-pfp.webp`, `/creator-banner.webp`, and `index.html` icon/`og:image` — changing any single byte invalidates cache immediately even without a version bump.
- **Added:** Replaced **12** Möbius Mid & Inner Ring emblems with bespoke, flood-fill-cutout, tight-cropped **transparent WebP** brand assets (`0.16` to `3.61` real aspect ratios): `chaos_void`, `pangu_domain`, `kim_dokja_company`, `secretive_conclave`, `emperors_court`, `eternal_dao`, `heavenly_court`, `river_styx`, `underworld`, `olympus`, `yggdrasil_root`, `star_stream_bureau`.
- **Fixed:** Visually rendered and fixed the remaining **10** Ring 1/2 SVGs (`chronos_order` unclipped `S`, `demonic_cult` horned `魔`, `murim_alliance` clean `武`/`MA`, `buddhist_sect` layered lotus, `eden` feathered wings, `asgard` interlaced Valknut, `void_sovereign` padding) and boosted label readability in `MobiusBoard.svelte`.

## [0.1.22] — 2027-01-02
### Portaled Dropdowns (Fix Clipped Select Menus)
- **Fixed:** Portaled `CustomSelect` desktop popovers and mobile bottom sheets to `document.body` via Svelte 5 `{@attach}` attachments with viewport-aware fixed positioning, upward auto-flip, and scroll/resize tracking so dropdowns are never clipped inside the **Change Room Setup** popup or other scrollable/animated modals.
- **Changed:** Rebuilt all 22 Möbius Mid & Inner Ring logos one-by-one into non-square, varied brand identities (`22/22` unique `viewBox` ratios from `72×132` to `226×70`) spanning wordmarks, abbreviations (`SSB LIVE`, `KDC`, `MA`), calligraphic characters (`天`, `武`, `魔`, `道`), pure icons, shields, and horizontal lockups; updated `MobiusBoard` to render self-titled marks cleanly full-tile without duplicate labels (rotated cleanly on vertical side rails).

## [0.1.21] — 2027-01-02
### Möbius Citadel (4–8p Spiral Mode) & Unique Tarot Backs
- **Added:** **Möbius Citadel** (`4–8p` solo) on a 64-tile nested 3-ring spiral (`Outer Realm 32 → Mythic Ring 20 → Inner Core 12 → Diagonal Escape 63 → GO`), with 43 companies spanning modern enterprises, Xianxia/Primordial sects & pantheons, and Absolute Nebulas (up to `$9,000`).
- **Added:** Escalating unbiased dice (`2d6 → 3d6 → 4d6`) with `Dice3D` multi-dice throw overlays, `+$3,000` Quad Break bonus, and **9** distinct mythological/Primordial auction masks (`Dao Ancestor Hongjun`, `Goddess Nüwa`, `The Six Paths of Reincarnation Houtu`, `Golden Spirit Holy Mother`).
- **Added:** 7 new Möbius Tarot cards (`Dimensional Ascent`, `Cast Out to the Rim`, `Nebula Swap`, `Scenario Breach`, `Dokkaebi Tribute`, `Cataclysm`, `Potlatch Pact`) — 32 total (`24` standard, `25` Showdown, `31` Möbius).
- **Added:** `MobiusBoard.svelte` with PS2/PS3 zone-streaming viewport, corner 3-ring SVG radar (tap to peek + fog-of-war unlocks), desktop `Map` overview, bespoke mythic crests in `CompanyEmblem.svelte`, and **8** seat token colours.
- **Added:** Secret D1 balance telemetry (`apps/server/migrations/0003_mobius_telemetry.sql`), stripped from all player WS views and exportable as JSON only inside the `404`-guarded `/dev` **Secret Telemetry** tab.
- **Added:** `TarotBackArt.svelte` with 10 bespoke SVG lost-civilization card backs seeded uniquely per `cardId`.
- **Changed:** Simulation-calibrated Möbius defaults (`$30k` start, `$2.5k` GO, `$3.5k` Diagonal Escape gated to active salary, `35m` salary stop, `75%` sell-back, Rent Tax `OFF` by default, Era 2 @ R6 / Era 3 @ R12) — cuts match duration ~25% with real player-to-player bankruptcies.
- **Fixed:** Guarded Speed Die triple-check against `3d6`/`4d6` rolls, fixed `diagonal_escape` payload (`bonus` + `amount`), preserved milestone telemetry events under cap, blocked downsizing 6–8p Möbius rooms into 5p modes, and fixed `pendingM1PlayerId` invariant for `mystery_choice`/`casino`/`sealed_auction`.
- **Fixed:** Hydrogen QA swarm fixes — `mobius64` layout in `maybeAwardSetCompletionBonus` & bot trade valuation, `cast_out_rim`/`nebula_swap` timeout deadlock & jailed-player release, `3d6`/`4d6` jail escape totals & Quad Break, `turnDurationMs` & `floorRatio` telemetry logging, seat-fair Potlatch immunity (2 full turns), `moveTimers` `Map` cancellation & `4d6` hop threshold, persistent `MobiusBoard` center cavity, `RoomPage` Change Setup rent-tax reset & mobile swatch wrapping, `warp_gate` labels, `Est. 0` hiding, Aldi/X monogram bypass (zero 404s), `tarotCards.ts` metadata, Lobby 2×3 mode grid, and `/dev` Simulator/Assets fixes.
- **Fixed:** Economy-aware auction opening price now interpolates between `dynamicFloorRatio` and `100%` (instead of `AUCTION_MIN_OPENING_RATIO`), restoring a dynamic `+6.7%`–`+11.8%` spread above the reserve floor and trimming Möbius `8p` p90 tail from `165` → `110` rounds; bumped `MobiusBoard` tile hover/highlight halos to `z-[15]` above the persistent cavity edge.
- **Added:** Authored 24 bespoke original vector SVG emblems in `apps/web/public/logos/` for every Möbius Mid & Inner Ring sect/pantheon/nebula plus `aldi.svg` and `x.svg` (52/52 unique SVG logos, zero monogram fallbacks), redesigned into 22 distinct non-uniform transparent-ground art styles (woodblock, ink-wash, chop seal, heraldic, editorial, pottery coin, horology, brutalist).
- **Changed:** Locked `MobiusBoard`'s inner square cavity to a constant generous size across all 3 rings (`75%` desktop / `70%` mobile, eliminating shrinkage on Mid/Core), added smooth directional dual-layer fade/zoom transitions with a subtle realm whisper pill, and turned Ring 1/2 top/bottom tiles into wide horizontal emblem plaques.
- **Fixed:** Moved the interactive **3-Ring Live Map** (`MobiusRadarCard.svelte`) out from behind the chat `Send` button into the right desktop rail, and fixed rotated vertical logo clipping (`Visa`, `Zara`, `AliExpress`, `eBay`, etc.) with `container-type: size` on both `MobiusBoard` and `MonopolyBoard`.
- **Chore:** Added root `bun run db:migrate` / `db:migrate:local` scripts targeting `apps/server/wrangler.jsonc`.
- Commits: `596ca69`, `bb7ee00`, `3aaaed7`, `ec6565d`, `68aaa95`

## [0.1.20] — 2027-01-02
### True 3D Tarot Card Back-to-Front Flip
- **Fixed:** Moved fade-in `opacity` off the `preserve-3d` `.gm-tarot-card` container onto `.gm-tarot-stage`, removed `overflow: hidden` from `.gm-tarot-face`, and added an edge-on (`46%` / `90deg`) visibility swap so **only** the ornate lost-civilization back shows first, then **only** the card info shows after the flip.
- **Fixed:** Added bottom padding (`pb-7`) on `TarotRevealModal` so text clears the bottom diamond ornament cleanly.

## [0.1.19] — 2027-01-02
### Align Casino Popup, Dev Handle & Lost-Civilization Tarot Cards
- **Fixed:** Positioned the 3D casino pull lever outside flex flow so the cabinet body, header pill, win/loss popup, and close hint align dead-center (with safe mobile width clamping).
- **Fixed:** Used the signed-in player's display handle instead of raw `actorId` inside `/dev` Animation Lab previews.
- **Fixed:** Fixed mirrored front-face bleed-through during 3D Tarot flips (`translateZ(1px)` face separation + `-webkit-backface-visibility: hidden`) and gave `"Tap anywhere to continue"` clean clearance.
- **Added:** Engraved original lost-civilization geometric filigree (stepped temple corners, astrolabe rings, ley lines, runic ticks, and per-card motif variations) on both faces of `TarotRevealModal.svelte`.
- Commits: `6999d68`

## [0.1.18] — 2027-01-02
### Animation Lab in `/dev` Console
- **Added:** Added an **Animation Lab** tab to the server-gated `/dev` console (`DevSandboxPage.svelte`) to trigger and test `CasinoRevealModal` (custom roll/picks/bet + Loss/Win/Jackpot presets), `TarotRevealModal` (all cards + random), `BankruptRevealModal` (bank sob & 3-beat creditor inheritance), and `Dice3D` (2d6/Doubles/Speed/Triple) with optional SFX.

## [0.1.17] — 2027-01-02
### 3D Vintage Casino Slot Machine & Rich Open Lobby Cards
- **Added:** Built a custom GPU-composited 3D vintage brass & burgundy slot machine reveal (`CasinoRevealModal.svelte`, zero external images) with a glowing marquee, chasing bulbs, star crest, animated red-knob pull lever, lit picked-number pips, and a single spinning 3D hexagonal number drum (`1–6`) shown to everyone at the table.
- **Added:** Bold red `-$1,000` (dynamic `betAmount`) shaking loss popup + board cash float on missed casino spins, plus green/gold win and jackpot popups.
- **Added:** Added synthesized casino spin SFX and included `betAmount` in the engine's `casino_result` event payload.
- **Added:** Extended `RoomSummary` with live `players` (name, avatar, `colorIndex`, `isBot`, `isHost`), `spectatorCount`, and `settings` (`Logic 1`/`Full Set`, `Set Bonus`, `Reroll Charges`, `Rent Tax`, `Speed Die`, and Custom cash/timer/Field Destruction).
- **Change:** Redesigned Open Rooms cards in `MonopolyLobbyPage.svelte` with player seat chips, open-seat slots, spectator count, mode/status badges, and scannable rule chips.
- **Fixed:** Synced `LobbyDirectoryDO` when players change seat colours (`pick_color`) so colour swatches stay live in Open Rooms.
- Commits: `9131a14`, `f379feb`

## [0.1.16] — 2027-01-02
### Fix Blank In-Dev Pages, Caching, WebP Assets & Server Speedups
- **Fixed:** Statically bundled `InDevPage` and `NotFoundPage` inside `App.svelte` so **Mafia**, **Cards Against Humanity**, **Blitz**, and 404 pages never blank out from stale lazy-loaded chunks.
- **Fixed:** Added a bounded `vite:preloadError` auto-reload handler (30s `sessionStorage` cooldown) and `{:catch}` reload fallbacks across every remaining lazy-loaded route.
- **Perf:** Added `apps/web/public/_headers` with immutable 1-year caching for `/assets/*`, 7-day SWR caching for static images/logos, `max-age=0` revalidation for HTML & `version.json`, and baseline security headers.
- **Perf:** Converted bankruptcy meme and creator images to optimized WebP and stripped/resized `brand.jpg` (`1.45 MB` → `179 KB`, **−88%**).
- **Perf:** Edge-cached `/api/leaderboard` (`caches.default`, 30s TTL + SWR) and added `Cache-Control` to `/api/health`.
- **Perf:** Collapsed `getSessionUserById` from 3 sequential D1 queries into 1, batched `getFriendsOverview` with `db.batch()`, parallelized `/api/players/:id/preview` reads, and stopped `LobbyDirectoryDO` from re-sending all 60 chat messages on every room/presence broadcast.
- **Change:** Added a Core Systems Deep Dive to `README.md` covering unbiased multi-factor dice, economy-aware anonymous auctions, and the dynamic reserve floor (`e37a542`).

## [0.1.15] — 2027-01-02
### Bigger Mobile Board Tiles, Tap-Outside Popups & Release Notes Redesign
- **Fixed:** Tapping anywhere outside a floating property deed card on mobile now closes it immediately while keeping direct tile switching.
- **Change:** Shrank the Monopoly board's inner square on phones (`2.15fr` outer ring) so tiles grow ~22% larger with bigger price/rent strips, tax labels, and player beads, with reactive GPU bead alignment.
- **Change:** Redesigned `/info` Release & Patch Notes into a clean categorized open-flow layout (`Security`, `Fixed`, `Added`, `Change`, `Perf`).

## [0.1.14] — 2027-01-02
### Full-Stack Bug Audit, Idle Auto-Close & Reliability Fixes
- **Idle Auto-Close:** WebSocket reconnects/refreshes no longer reset the 15m timer or wipe the 3m warning; `ensureLoaded()` recovers missing alarms and closes overdue rooms immediately via `closeRoomAsIdle()`; invalid lobby actions don't touch the idle clock.
- **Durable Objects & Server:** Serialized cold-start loads, guarded transient `version.json` flaps & player-paused live updates, fixed `team2v2` winning teammates recorded as losses, blocked stale seat-swap host theft & ghost ended-room sockets, claimed match rows atomically before incrementing stats/XP, validated room invites, wrapped cookie decoding safely, and guarded bots during pause votes / alarm spins.
- **Monopoly Engine:** Fixed `executeBankruptcy` wiping another player's active debt / `queuedAuctions`, excluded `2v2` teammates from `pay_each_player`/`collect_from_each` and bot blocking/bidding, preserved Speed Die `M1` bonus moves after Surprise Auction, threaded CSPRNG RNG into all auction mask shuffles, finalized `sealed_auction` on surrender, and fixed Logic 1 mortgaged-count consistency & bot trade valuation.
- **Frontend & UI:** Fixed mobile **Spectators** header ejecting seated players, overlapping dice throws dropping FX/stranding tokens, `skipReveal()` token snapping, mobile paused action bar, `logout()` clearing `activeRoom`, `TradePanel` bankrupt targets / phantom properties / float cash, incoming trade auto-open on reload/urgent phases, `DeedCard` full-set bare highlighting, `WinReportModal` custom seat colors, bankrupt Surrender guard, and Mystery deck count copy (`24`/`25`).
- Commits: `bcf20f7`, `d308896`, `0acc086`

## [0.1.13] — 2027-01-02
### Lobby Self-Switching, Dropdown Fix & Lobby Cleanup
- Spectators can click any open seat to join it directly (`take_seat`), and seated players can click the **Spectators** tab to move to Spectators (`become_spectator`).
- Removed the waiting room subtitle line and the 3-pillar Table Snapshot cards.
- Fixed clipped `Bot difficulty` `CustomSelect` dropdown by removing `overflow-hidden` from the waiting room card.
- Commits: `bd067ee`

## [0.1.12] — 2027-01-02
### Rich Waiting Room, Live Rent Strips & Version Control
- Moved desktop Trade into a viewport-level modal (`max-w-[54rem]`) with tighter fonts and expanded mobile sheet (`82dvh`).
- Displayed live current rent on owned unmortgaged property color strips (`×100`/`×250` for Industry).
- Added click-outside and `Escape` closing for in-table desktop popups and Win Results modal.
- Added Navbar, footer, 3-pillar live table snapshot, and invite/ready strip strictly to the waiting room lobby view.
- Matched Trade, Build & Mortgage, Properties, Rules, History, Surrender, and Sandbox popups to homepage cream-paper editorial styling.
- Added host-only Close / Disband Room control in both the waiting room toolbar and active match settings gear menu.
- Added `v0.1.x` version control, git release tags, and in-site Release / Patch Notes on `/info`.
- Commits: `7b709c8`, `f1ddb9d`, `ffcd8a4`, `2fc67f4`, `e7160d0`, `35c40e5`

## [0.1.11] — 2027-01-02
### Live Deploy Sync, Custom Bid Fix & 7s Reroll Window
- Fixed numeric `<input>` crash in regular and Surprise Sealed-Bid auctions and merged into one dynamic `Bid` button.
- Raised `rerollDecisionSeconds` to `10.5s` (~7 full seconds visible after the 3.4–3.5s dice reveal).
- Added `CF_VERSION_METADATA` + `dist/version.json` deploy tracking, idempotent live-state migrations, 5s timer-safe sync pause, and one-shot client auto-reload.
- Commits: `e157e3b`, `d902bc8`, `4b8222e`

## [0.1.10] — 2027-01-02
### Sandbox Fuzzing, -72% Initial JS & Idle Room Controls
- Added 17-test trade permutation suite and fixed ghost pending trades, 2v2/custom submit gating, and paused decline/cancel guards.
- Added 7-config cross-mode fuzz suite, extended invariants, and fixed friend auto-accept UI mismatch.
- Route-level code splitting reduced initial JS from 533 KB to 149 KB (`-72%`), removed remaining `backdrop-blur`s, deduped `RoomPage`, and trimmed dead CSS.
- Added floating Return to Room/Game bar and 15-minute idle room auto-close with 3-minute countdown warning.
- Commits: `8d7c531`, `4aa7a51`, `825dcef`, `182823e`

## [0.1.9] — 2027-01-02
### 3D Tarot Mystery Reveals, Bankruptcy Art & Trade Rework
- Scoped `PhaseCard` visibility, added 5s reroll destination preview, and slide-in Discord friend request toast.
- Reworked Trade with sector grouping, company logos, red set-completion warnings, upgraded-property trading, and incoming offer auto-open.
- Added 3D OLED black Tarot Mystery reveals shown to everyone and custom 4:3 manhwa bankruptcy/debt crying frames.
- Fixed friendly auction `minIncrement` per auction and added dynamic `RECOMMENDED` debt liquidation queue.
- Removed despair image to tighten the bankruptcy reveal to 2 beats.
- Commits: `55b7cfd`, `15b9621`, `c997164`, `393e50c`, `71061e2`, `51c064e`

## [0.1.8] — 2027-01-02
### Creator Info Page, Host Controls & Spectator Swaps
- Added GitHub & Info navbar buttons, creator Info page (`/info`), and updated footer copy to `Independent project`.
- Added Kick/Ban host controls, profile preview with friend request, 20s Ready Check, and launch loader.
- Capped waiting room chat height with auto-scroll and added separate Spectators list.
- Added true spectator-to-player/bot seat swaps with consent popup, expiry guard, and host-reclaim hardening.
- Commits: `56fde3c`, `54aa6af`, `b0d3a87`, `35363e3`, `7187c04`, `c2d0f9a`, `a898075`, `cf6c7b9`, `aae1eed`

## [0.1.7] — 2027-01-01
### Economy-Aware Anonymous Auctions & Surprise Auction
- Added economy-aware anonymous auctions (dynamic opening price & dynamic reserve floor; `$150` absolute floor).
- Added shuffled mythological masks (teammates stay visible in 2v2) and enlarged Trade/Auction/Properties/Manage panels.
- Added Surprise Auction sealed-bid mystery card.
- Switched to compositor-only 60fps bead glide, 1.7s dice hold, bigger chat fonts with avatars, and full Custom rules builder.
- Commits: `52e63e4`, `fa996aa`, `43e3ed7`, `c8966aa`, `3d5f6b8`, `da2e5a4`, `ae6f74c`, `e032af1`, `2c51e3c`, `49b4c4b`

## [0.1.6] — 2027-01-01
### Production Cloudflare Deployment & Wrangler v4
- Configured production D1 database ID, Workers observability logs, CI asset build ordering, and Wrangler `v4.177.0`.
- Commits: `df40a32`, `e986936`, `7fb0741`, `b2bcb00`

## [0.1.5] — 2027-01-01
### Friends System, List Waiting Room & Unbiased Dice
- Redesigned waiting room with stacked player list, colour picker, post-creation setup controls, and Open/Private toggle.
- Added canonical friendships and 2h room invites with Discord avatars across the site.
- Hardened Discord OAuth2 fetches and canonical HMAC session verification.
- Switched to pure unbiased multi-factor `2d6` (CSPRNG + SHA-256 table entropy + exact rejection sampling) and updated brand mark/favicon.
- Commits: `c68ae58`, `8c2788d`, `2e6880d`, `e50b1cb`, `d4f2320`

## [0.1.4] — 2027-01-01
### Mobile-First Table, CustomSelect & Swipe Drawer
- Overhauled mobile layout with live cavity cards and full-height unified chat.
- Added 1s settled 3D dice hold after roll animations.
- Replaced all native `<select>` elements with `CustomSelect`.
- Added mobile right-edge swipe tools drawer and enlarged glossy tile price bands.
- Commits: `cf748e5`, `4e0b217`, `1f49c66`, `c073e97`

## [0.1.3] — 2027-01-01
### 3D Dice, Real Company Logos & Motion Controller
- Built 60fps `MonopolyMotion` controller with reveal-gated thrown 3D dice.
- Bundled 28 real company SVG logos with proper orientation and clipping.
- Redesigned full-screen board with corner gear menu, `WinReportModal`, edge-anchored glowing `DeedCard`, and unified embedded chat/event feed.
- Commits: `725cbcd`, `e5112d2`, `f9665a4`, `db6f05a`, `45f79de`, `8cb75e1`

## [0.1.2] — 2026-12-31
### Stats, Achievements, Leaderboards & Polish
- Added atomic D1 match finalization, 12 achievements, itemized XP breakdowns, `/profile`, and `/leaderboard`.
- Added `eventLog` replay on reconnect, improved bot debt handling, and removed Svelte 5 `@const` warnings.
- Commits: `da13833`, `4c8366b`, `9c54eb1`

## [0.1.1] — 2026-12-31
### Auth, Durable Objects & First Playable Table
- Added D1 schema, HMAC sessions, guest & Discord OAuth2 auth APIs.
- Built `LobbyDirectoryDO`, `GameRoomDO`, `monopolyAdapter`, and stealth 404 `/dev` gate.
- Built Gamermon SPA shell, lobby, 3-column Monopoly table, and sandbox console.
- Fixed urgent-overlay trapping, trade auto-targeting, CSRF checks, mode-rule preservation, and WS cleanup.
- Commits: `f71c6f9`, `5c2c2f0`, `25a0e00`, `4c633fb`, `5599084`, `c4e9efb`, `fb9d72b`

## [0.1.0] — 2026-12-31
### Initial Monorepo Scaffold & Monopoly Engine
- Scaffolded workspaces (`@gamermon/monopoly-engine`, `@gamermon/shared`, `@gamermon/server`, `@gamermon/web`).
- Ported pure TypeScript Monopoly engine with Logic 1 building, 3-way Rent Tax, Reroll Charges, trimmed Mystery deck, and +1 level color-set bonus.
- Commits: `44ab7c1`, `80c9e40`, `715fe56`

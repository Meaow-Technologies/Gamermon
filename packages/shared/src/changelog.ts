export type ChangeCategory = "security" | "fixed" | "added" | "changed" | "perf";

export interface ReleaseNoteItem {
  kind: ChangeCategory;
  text: string;
  commits?: string[];
}

export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  kind: "major" | "minor" | "patch";
  compareFrom?: string;
  notes: ReleaseNoteItem[];
  commits: string[];
}

/** Single source of truth for the current Gamermon release version. */
export const APP_VERSION = "0.1.25";

/**
 * Full release & patch notes history (newest first), covering every commit
 * in the 0.1.x series. Update this list and bump `APP_VERSION` on new releases.
 */
export const RELEASES: readonly ReleaseEntry[] = [
  {
    version: "0.1.25",
    date: "January 2, 2027",
    title: "Mobile Playing Page Rework & Zero-Overflow Layout",
    summary:
      "Reworked the mobile Monopoly table into a pinned 3-band flex viewport matching 100dvh, fixed the phantom horizontal scrollbar caused by player bead overlays, moved floating side pull tabs into the top/bottom bars so they never overlap board tiles, and tuned heights so the player strip, board, live chat messages, chat input, and action bar all fit cleanly at 360×660 and above.",
    kind: "patch",
    compareFrom: "v0.1.24",
    notes: [
      {
        kind: "fixed",
        text: "Fixed the mobile `100vh` vs `100dvh` height mismatch (`index.html`, `App.svelte`, `RoomPage.svelte`) that caused blank gaps above the bottom action bar on Android Chrome and Safari toolbars.",
      },
      {
        kind: "fixed",
        text: "Fixed phantom horizontal/vertical scrollbars on both Classic (`MonopolyBoard.svelte`) and Möbius (`MobiusBoard.svelte`) boards by changing player bead overlay containers from `overflow-visible` to `overflow-hidden` so translated `inset-0` layers never inflate parent `scrollWidth`.",
      },
      {
        kind: "changed",
        text: "Reworked `MonopolyTable.svelte` on mobile into a pinned 3-band flex layout (Band 1 pinned top bar + compact player strip; Band 2 full-width board + live chat & events with `min-h-[9.5rem]`; Band 3 in-flow bottom action bar) so chat messages and the input box stay visible above the fold at `360×660`, `390×844`, and taller phones without scrolling.",
      },
      {
        kind: "fixed",
        text: "Removed floating left/right `<` and `>` pull tabs that overlapped board tiles on phones, moving Spectators (`👁`) into the top control bar and `Tools` (with trade/mortgage/upgrade status dot) into the bottom action bar while keeping swipe-to-close on both drawers.",
      },
      {
        kind: "fixed",
        text: "Centered the mobile floating `DeedCard` cleanly (`inset-0 flex items-center justify-center`), bumped mobile chat `<input>` text to `text-base` to stop iOS Safari auto-zoom, added `.gm-no-scrollbar` for the horizontal player strip, and removed unused edge-touch handlers.",
      },
      {
        kind: "fixed",
        text: "Hardened post-update WebSocket reconnection (`wsClient.svelte.ts`, `auth.svelte.ts`, `RoomPage.svelte`, `GameRoomDO.ts`, `_headers`): added a 6s handshake timeout, 50s ping/pong staleness watchdog, jittered retry, `online`/`visibilitychange` wake-up, `AbortController`-timed `/api/auth/me` retries, `must-revalidate` on `/` & `/games/*` SPA routes, `webSocketError` cleanup & closing-socket filtering on the DO, clean socket teardown before auto-reload, and a delayed `Reconnecting…` pill with `Retry` / `Reload Page` fallbacks.",
      },
      {
        kind: "added",
        text: "Completed all **22/22** Möbius Citadel Ring 1 & Ring 2 studio-generated transparent WebP brand emblems (added `buddhist_sect`, `kunlun_palace`, `murim_alliance`, `demonic_cult`, `asgard`, `vedas`, `eden`, `chronos_order`, `void_sovereign`, and `jade_palace`), removing the 10 replaced SVGs and upgrading shared slots across both Classic **Mythology** and **Xianxia** boards (`29` SVGs + `22` WebPs total).",
      },
      {
        kind: "fixed",
        text: "Restored vertical scrolling on the mobile waiting room lobby (`RoomPage.svelte` `{:else}` and `removedNotice` containers inside `App.svelte`'s `h-dvh overflow-hidden` route shell) and extended the mobile playing-page chat panel flush to the bottom action bar (`min-h-[11rem]`, zero bottom gap, tighter Band 3 padding).",
      },
      {
        kind: "added",
        text: "Upgraded **12/15** Classic **Mythology** logos to bespoke studio-generated transparent WebPs (`delphi`, `troy`, `bifrost`, `lethe`, `mount_meru`, `valkyries`, `griffin`, `phoenix`, `ambrosia`, `mead_hall`, `hephaestus_forge`, `duat`), removing the 12 replaced SVGs and cleaning enclosed white counters for dark themes.",
      },
      {
        kind: "added",
        text: "Completed all **15/15** Classic **Mythology** logos (`avalon`, `atlantis`, `takamagahara`) and upgraded **8/19** Classic **Xianxia** logos (`bamboo_valley`, `cloud_pavilion`, `spirit_market`, `sky_ferry`, `dragon_gate`, `star_bridge`, `mount_hua`, `qingcheng`) to bespoke studio-generated transparent WebPs with counter-punched text and coin holes, removing the 11 replaced SVGs.",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.24",
    date: "January 2, 2027",
    title: "Mythology & Xianxia Classic Board Editions",
    summary:
      "Added two full 40-tile Classic board themes — Mythology and Xianxia — with dedicated color palettes, renamed sectors & landmarks, 34 new bespoke non-square SVG emblems alongside all 22 existing studio logos, and a host-selectable Board Theme setting across Create Room, Change Room Setup, and Open Rooms.",
    kind: "patch",
    compareFrom: "v0.1.23",
    notes: [
      {
        kind: "added",
        text: "Added Classic Mythology board edition (warm Aegean parchment & bronze palette) mapping all 28 companies to world-mythology realms and crossings (Delphi, Troy, River Styx, Bifröst, River Lethe, Mount Meru, Valkyries, Griffin, Phoenix, Ambrosia, Mead Hall, Avalon, Yggdrasil Root, Hephaestus Forge, Star Stream, Chronos Order, Atlantis, Vedas, Duat, Takamagahara, Secretive Conclave, KDC, Void Sovereign, Underworld, Asgard, Eden, Olympus, Chaos Void).",
      },
      {
        kind: "added",
        text: "Added Classic Xianxia board edition (rice-paper, jade-celadon & cinnabar palette) mapping all 28 companies to Xianxia/Murim sects and primordial thrones (Bamboo Valley, Cloud Pavilion, Spirit Market, Mount Hua, Wudang, Qingcheng, Alchemy Hall, Sword Forge, Hundred Herbs, Peach Garden, Sky Ferry, Murim Alliance, Demonic Cult, Shaolin, Buddhist Sect, Kunlun Palace, Penglai Isle, Dragon Gate, Thunder Temple, Vermilion Hall, Array Tower, Azure Dragon, Jade Palace, Heavenly Court, Emperor's Court, Star Bridge, Pangu Domain, Eternal Dao).",
      },
      {
        kind: "added",
        text: "Authored 34 new non-square bespoke SVG emblems in /logos/myth/ (15) and /logos/xianxia/ (19), visually verified on contact sheets (fixed clipped BIFRÖST, LETHE, PENGLAI ISLE, and MERU spacing).",
      },
      {
        kind: "added",
        text: "Added host-controlled boardEdition setting (Modern, Vintage, Mythology, Xianxia) synced through shared protocol, GameRoomDO, LobbyDirectoryDO, Create Room, Change Room Setup, Open Rooms badges, DeedCard, BoardPreview, /dev, and the in-game corner menu.",
      },
      {
        kind: "fixed",
        text: "Fixed BoardPreview.svelte displaying '23 Mystery cards' instead of '24 Mystery cards'.",
      },
      {
        kind: "fixed",
        text: "Fixed mobile in-game chat collapsing to a sliver beneath the board (removed competing flex-1 on the board wrapper, set min-h-[11rem] and min-h-dvh on mobile, and moved the Chat only toggle into a slim header bar so messages are never overlapped).",
      },
      {
        kind: "fixed",
        text: "Fixed spurious 'Live update applied — game paused for 5 seconds' banners during active matches by only pausing on real rule/timer migrations (notes.length > 0) or genuine CF_VERSION_METADATA.id rollovers — never on silent schema backfills or transient version.json drift.",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.23",
    date: "January 2, 2027",
    title: "Restore Walmart, Bust Logo Cache & 12 Studio-Generated Brand Logos",
    summary:
      "Restored Walmart on Möbius tile #3 (removing Aldi), added automatic SHA-256 build-time content hashes (?h=<8-char>) for all public static assets while keeping 7d/30d SWR caching, replaced 12 Möbius Mid & Inner Ring emblems with bespoke studio-generated transparent WebP brand assets, and fixed clipped/rough artwork on the remaining 10 vectors (including unclipped CHRONOS).",
    kind: "patch",
    compareFrom: "v0.1.22",
    notes: [
      {
        kind: "fixed",
        text: "Restored Walmart at position #3 in Möbius Citadel (replacing Aldi) and deleted the unused aldi.svg and monogram entry.",
      },
      {
        kind: "fixed",
        text: "Made all static asset caching 100% bulletproof via automatic SHA-256 build-time content hashing (?h=<8-char>) in Vite (apps/web/vite.config.ts + assetUrl.ts) covering every /logos/*, /memes/*, /brand.jpg, /creator-pfp.webp, /creator-banner.webp, and index.html icon/og:image — changing any single byte immediately busts browser and edge caches even without bumping APP_VERSION.",
      },
      {
        kind: "added",
        text: "Generated 12 bespoke transparent-background WebP brand logos from scratch with diverse real-world aspect ratios (0.16 to 3.61): Chaos Void, Pangu Domain, Kim Dokja's Co. (KDC), Secretive Conclave, Emperor's Court, Eternal Dao, Heavenly Court, River Styx, Underworld (tall Hades bident), Olympus, Yggdrasil Root, and Star Stream Bureau (SSB LIVE).",
      },
      {
        kind: "fixed",
        text: "Visually rendered and fixed the remaining 10 Ring 1/2 SVG emblems (unclipped CHRONOS, sharp horned Demonic Cult 魔, clean Murim Alliance 武/MA, layered Buddhist Sect lotus, feathered Eden seraphic wings, interlaced Asgard Valknut, and padded Void Sovereign) and improved label readability on non-self-titled MobiusBoard tiles.",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.22",
    date: "January 2, 2027",
    title: "Portaled Dropdowns (Fix Clipped Select Menus)",
    summary:
      "Portaled CustomSelect desktop popovers and mobile bottom sheets to document.body using Svelte 5 {@attach} attachments with viewport-aware flip/clamping so dropdowns are never clipped inside scrollable or transformed modals like Change Room Setup.",
    kind: "patch",
    compareFrom: "v0.1.21",
    notes: [
      {
        kind: "fixed",
        text: "Fixed CustomSelect dropdown menus getting clipped inside the Change Room Setup popup (Mode, Rent Tax, and Custom Rules Builder selectors) and any other overflow/transform-constrained modal by portaling menus to document.body with dynamic fixed positioning, upward auto-flip, and viewport clamping.",
      },
      {
        kind: "fixed",
        text: "Portaled the mobile CustomSelect bottom sheet to document.body as well so it always spans the full screen instead of being trapped inside animated modal stacking contexts.",
      },
      {
        kind: "changed",
        text: "Redesigned all 22 Möbius Mid & Inner Ring logos one-by-one into authentic, non-square brand identities (22/22 unique viewBox aspect ratios from 72×132 tall Hades bident to 226×70 Emperor's Court diadem wordmark) mixing pure symbols, wordmarks, calligraphic Hanja characters (魔, 武, 道, 天), broadcast bugs (SSB LIVE), editorial bookplates (KDC), and heritage lockups — removing redundant duplicate labels from self-titled marks on MobiusBoard.",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.21",
    date: "January 2, 2027",
    title: "Möbius Citadel (4–8p Spiral Mode) & Unique Tarot Backs",
    summary:
      "Added the 64-tile 3-ring Möbius Citadel solo mode (4–8 players) with escalating unbiased 2d6→3d6→4d6 dice, PS2/PS3 zone-streaming board UI with corner radar, 7 new Möbius Tarot cards, secret D1 telemetry export in /dev, and unique lost-civilization Tarot card backs.",
    kind: "patch",
    compareFrom: "v0.1.20",
    notes: [
      {
        kind: "added",
        text: "Added Möbius Citadel (4–8p solo) on a 64-tile nested 3-ring spiral: Outer Realm (32 real companies) → Mythic Ring (20 Xianxia/Primordial sects & pantheons) → Inner Core (12 Absolute Nebulas up to $9,000) → Diagonal Escape Seam (63 → GO).",
      },
      {
        kind: "added",
        text: "Added escalating unbiased dice (Era I 2d6 → Era II 3d6 at Inner Core or R6 → Era III 4d6 at ≤50% alive or R12) with 3D multi-dice rendering, +$3,000 Quad Break bonus, and 9 distinct mythological/Primordial auction masks (adding Dao Ancestor Hongjun, Goddess Nüwa, The Six Paths of Reincarnation Houtu, and Golden Spirit Holy Mother).",
      },
      {
        kind: "added",
        text: "Added 7 exclusive Möbius Tarot cards (Dimensional Ascent, Cast Out to the Rim, Nebula Swap, Scenario Breach, Dokkaebi Tribute, Cataclysm, and Potlatch Pact) bringing the full deck to 32 (31 in Möbius).",
      },
      {
        kind: "added",
        text: "Built MobiusBoard.svelte with PS2/PS3-style zone streaming (renders only the active ring at full readable size with smooth cross-fade/zoom), a live 3-ring SVG corner radar (tap to peek), desktop Map overview, bespoke mythic crests, and 8 seat token colours.",
      },
      {
        kind: "added",
        text: "Added secret Möbius balance telemetry in D1 (migration 0003_mobius_telemetry.sql), strictly stripped from player WebSocket views and downloadable as JSON exclusively from the 404-guarded /dev Secret Telemetry tab.",
      },
      {
        kind: "changed",
        text: "Calibrated Möbius defaults from 450+ headless simulations ($30k start, $2.5k GO, $3.5k Diagonal Escape gated to active salary, 35m salary stop, 75% sell-back, Rent Tax OFF by default, Era 2 @ R6 / Era 3 @ R12), cutting average match length by ~25% while keeping pure player-to-player bankruptcies.",
      },
      {
        kind: "added",
        text: "Added TarotBackArt with 10 bespoke inline-SVG lost-civilization back emblems seeded per cardId so every Tarot card has a unique back engraving.",
      },
      {
        kind: "fixed",
        text: "Fixed Speed Die triple-check hijacking 3d6/4d6 rolls, gated Diagonal Escape payouts to active GO salary, preserved telemetry milestone events (ring unlocks, era switches, bankruptcies) under cap, prevented switching 6–8p Möbius lobbies down into 5p modes, and aligned Speed Die M1 invariant checks with interactive Mystery/Casino/Sealed Auction phases.",
      },
      {
        kind: "fixed",
        text: "Resolved all Hydrogen QA swarm findings: passed mobius64 layout into set-completion bonuses (prevented upgrading unowned tiles & unlocked 11 missing groups) and bot trade pricing; fixed cast_out_rim/nebula_swap timeout deadlocks & jailed-target release; used full 3d6/4d6 totals & Quad Break bonuses on jail escape; recorded turnDurationMs and auction floorRatio in telemetry; made Potlatch immunity seat-order fair (2 full turns for all seats); fixed moveTimers Map cancellation & 4d6 hop threshold in MonopolyMotion; kept MobiusBoard's center cavity mounted across ring switches (with z-[15] hover halos); fixed Change Setup rent-tax reset, 8-swatch mobile wrapping, warp_gate labels, Est. 0 display, Tarot metadata, missing Aldi/X SVG 404s, Lobby 2×3 mode grid, and /dev Simulator/Assets guards.",
      },
      {
        kind: "fixed",
        text: "Fixed economy-aware auction opening curve to interpolate cleanly between the dynamic reserve floor and 100% of listed price (instead of AUCTION_MIN_OPENING_RATIO), restoring a dynamic +6.7% to +11.8% opening-above-floor spread and cutting Möbius 8p p90 tail from 165 to 110 rounds.",
      },
      {
        kind: "added",
        text: "Authored 24 bespoke original vector SVG emblems in /logos/ covering every Möbius Mid Ring sect/pantheon (Heavenly Court, Buddhist Sect, Kunlun Palace, River Styx, Murim Alliance, Demonic Cult, Underworld, Olympus, Asgard, Vedas, Yggdrasil Root, Eden, Chronos Order, Star Stream Bureau), every Inner Core nebula (Chaos Void, Pangu Domain, Kim Dokja's Co., Void Sovereign, Secretive Conclave, Emperor's Court, Jade Palace, Eternal Dao), plus Aldi and X — redesigned with 22 distinct, non-uniform, transparent-ground craft styles (woodblock, ink-wash, chop seal, heraldic, editorial, pottery coin, horology, brutalist).",
      },
      {
        kind: "changed",
        text: "Locked MobiusBoard's inner square cavity to a constant generous size across all 3 rings (75% desktop / 70% mobile, eliminating shrinkage on Mid/Core and matching/exceeding Classic), added directional dual-layer fade/zoom ring transitions with a subtle realm whisper pill, and upgraded Ring 1/2 top/bottom tiles to spacious horizontal emblem plaques.",
      },
      {
        kind: "fixed",
        text: "Moved the interactive 3-Ring Live Map out from behind the chat Send button into the desktop right rail (MobiusRadarCard.svelte) and fixed rotated vertical wordmark clipping (Visa, Zara, AliExpress, eBay, etc.) using container-query sizing on both classic and Möbius boards.",
      },
    ],
    commits: ["596ca69", "bb7ee00", "3aaaed7", "ec6565d", "68aaa95"],
  },
  {
    version: "0.1.20",
    date: "January 2, 2027",
    title: "True 3D Tarot Card Back-to-Front Flip",
    summary:
      "Fixed the CSS preserve-3d flattening bug that made the Tarot card's revealed face show backwards instead of the ornate lost-civilization back on the first half of the flip.",
    kind: "patch",
    compareFrom: "v0.1.19",
    notes: [
      {
        kind: "fixed",
        text: "Moved fade-in opacity off the preserve-3d card container onto its outer stage, removed overflow: hidden from the 3D faces, and added a synchronized edge-on (90deg) visibility swap so only the ornate relic back shows first and only the card details show after the flip.",
      },
      {
        kind: "fixed",
        text: "Increased bottom text padding inside TarotRevealModal so descriptions clear the bottom keystone diamond cleanly.",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.19",
    date: "January 2, 2027",
    title: "Align Casino Popup, Dev Handle & Lost-Civilization Tarot Cards",
    summary:
      "Fixed the horizontal offset on the 3D casino slot machine popup, showed real handles in /dev Animation Lab previews, fixed Tarot card backface bleed-through during 3D flips, and engraved original lost-civilization geometric filigree onto both card faces.",
    kind: "patch",
    compareFrom: "v0.1.18",
    notes: [
      {
        kind: "fixed",
        text: "Positioned the 3D casino pull lever outside flex flow so the cabinet, marquee, single reel drum, win/loss popup, and close hint all share the exact same center axis (with responsive width on narrow phones).",
      },
      {
        kind: "fixed",
        text: "Updated /dev Animation Lab previews to display the signed-in user's handle instead of their raw player ID.",
      },
      {
        kind: "fixed",
        text: "Fixed 3D Tarot card front-face bleed-through during flip by separating front/back Z-planes (translateZ(1px)) and adding -webkit-backface-visibility: hidden, plus increased spacing above the close hint.",
      },
      {
        kind: "added",
        text: "Engraved original lost-civilization geometric filigree (stepped temple corners, astrolabe rings, ley lines, runic ticks, and per-card motif seeds) across both faces of TarotRevealModal.",
      },
    ],
    commits: ["6999d68"],
  },
  {
    version: "0.1.18",
    date: "January 2, 2027",
    title: "Animation Lab in /dev Console",
    summary:
      "Added an Animation & SFX Lab tab to the server-gated /dev console so developers can preview and test the 3D casino slot machine, 3D tarot mystery cards, Lloyd bankruptcy reveals, and 3D thrown dice on demand.",
    kind: "patch",
    compareFrom: "v0.1.17",
    notes: [
      {
        kind: "added",
        text: "Added Animation Lab tab to DevSandboxPage (/dev) with one-click previews and SFX toggle for CasinoRevealModal (custom roll/picks/bet + Loss/Win/Jackpot presets), TarotRevealModal (all cards + random), BankruptRevealModal (bank sob & 3-beat creditor inheritance), and Dice3D (2d6/Doubles/Speed/Triple).",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.17",
    date: "January 2, 2027",
    title: "3D Vintage Casino Slot Machine & Rich Open Lobby Cards",
    summary:
      "Replaced the plain casino outcome notice with a fresh GPU-composited 3D vintage brass & burgundy slot machine animation (with animated pull lever, single spinning drum, and bold red loss popup), and upgraded Open Rooms cards to display players, avatars, seat colours, mode, status, spectator count, and rule settings.",
    kind: "patch",
    compareFrom: "v0.1.16",
    notes: [
      {
        kind: "added",
        text: "Added CasinoRevealModal: a custom pure CSS-3D vintage brass & burgundy slot machine (zero external image assets) with a star finial crest, glowing neon marquee, chasing bulbs, animated red-knob pull lever, lit number pips for the player's picks, and a single 3D cylindrical reel drum that spins onto the rolled number (1–6) for everyone at the table.",
      },
      {
        kind: "added",
        text: "Added a prominent red -$1,000 loss popup (dynamic with betAmount) with shake animation and red board cash float when a player misses their casino pick, plus green/gold win & jackpot popups.",
      },
      {
        kind: "added",
        text: "Added casino spin sound effects in sound.ts and included betAmount inside the engine's casino_result event payload.",
      },
      {
        kind: "added",
        text: "Extended RoomSummary with live players (name, avatar, colorIndex, isBot, isHost), spectatorCount, and rule settings (Logic 1 / Full Set, Set Bonus, Reroll Charges, Rent Tax, Speed Die, and Custom starting cash / turn timer / Field Destruction).",
      },
      {
        kind: "changed",
        text: "Redesigned Open Rooms cards in MonopolyLobbyPage to match the cream-paper editorial aesthetic with mode/status badges, player avatar chips, open-seat placeholders, and a clean Rules row.",
      },
      {
        kind: "fixed",
        text: "Synced lobby directory updates when a player changes their seat colour (pick_color) so colour rings in Open Rooms stay live.",
      },
    ],
    commits: ["9131a14", "f379feb"],
  },
  {
    version: "0.1.16",
    date: "January 2, 2027",
    title: "Fix Blank In-Dev Pages, Caching, WebP Assets & Server Speedups",
    summary:
      "Fixed Mafia, Cards Against Humanity, and Blitz blanking on stale post-deploy chunks, enabled immutable browser/edge caching, shrank static images by 88% with WebP, and cut D1 round-trips across auth, friends, previews, and lobby broadcasts.",
    kind: "patch",
    compareFrom: "v0.1.15",
    notes: [
      {
        kind: "fixed",
        text: "Bundled InDevPage and NotFoundPage statically inside App.svelte so Mafia, Cards Against Humanity, Blitz, and 404 pages always render instantaneously without fetching a separate lazy chunk.",
      },
      {
        kind: "fixed",
        text: "Added a bounded vite:preloadError auto-reload handler (30s sessionStorage cooldown) and a Reload Page {:catch} fallback on every remaining lazy-loaded route so deploys never leave an empty screen.",
      },
      {
        kind: "perf",
        text: "Added apps/web/public/_headers for immutable 1-year browser caching on /assets/*, 7-day SWR caching on /logos/*, /memes/*, and creator images, max-age=0 revalidation on HTML & version.json, plus baseline security headers on static assets.",
      },
      {
        kind: "perf",
        text: "Converted bankruptcy meme and creator images to optimized WebP and stripped/resized brand.jpg — dropping total media payload from 1.45 MB down to 179 KB (-88%).",
      },
      {
        kind: "perf",
        text: "Added 30s Cloudflare edge caching (caches.default + stale-while-revalidate) on /api/leaderboard and Cache-Control headers on /api/health.",
      },
      {
        kind: "perf",
        text: "Collapsed getSessionUserById from 3 sequential D1 queries into 1 scalar-subquery round-trip, batched getFriendsOverview into 1 D1 batch call, parallelized /api/players/:id/preview reads, and stopped LobbyDirectoryDO from re-sending all 60 chat messages on every room/presence update.",
      },
      {
        kind: "changed",
        text: "Added a thorough Core Systems Deep Dive to README.md covering the unbiased multi-factor dice algorithm, intelligent economy auction system, and dynamic reserve floor.",
        commits: ["e37a542"],
      },
    ],
    commits: ["e37a542"],
  },
  {
    version: "0.1.15",
    date: "January 2, 2027",
    title: "Bigger Mobile Board Tiles, Tap-Outside Popups & Release Notes Redesign",
    summary:
      "Shrank the inner board square on phones so property tiles and price/rent bands are much larger and easier to read, fixed tapping outside mobile popups to close them, and rebuilt the Release & Patch Notes layout.",
    kind: "patch",
    compareFrom: "v0.1.14",
    notes: [
      {
        kind: "fixed",
        text: "Tapping anywhere outside a floating property deed card on mobile now closes it immediately while keeping direct tile switching.",
      },
      {
        kind: "changed",
        text: "Shrank the Monopoly board's inner square on phones (2.15fr outer ring) so tiles grow ~22% larger with bigger price/rent strips, tax labels, and player beads — GPU bead positions stay synced across breakpoints.",
      },
      {
        kind: "changed",
        text: "Redesigned the Release & Patch Notes section on /info into a clean, categorized open-flow layout inspired by modern browser release notes (Fixed / Added / Change / Perf / Security).",
      },
    ],
    commits: [],
  },
  {
    version: "0.1.14",
    date: "January 2, 2027",
    title: "Full-Stack Bug Audit, Idle Auto-Close & Reliability Fixes",
    summary:
      "Fixed idle room auto-close plus 30+ verified bugs uncovered by a full audit across the Monopoly engine, Durable Objects, stats/friends APIs, and Svelte 5 frontend.",
    kind: "patch",
    compareFrom: "v0.1.13",
    notes: [
      {
        kind: "security",
        text: "Blocked stale seat-swap invites from stealing Host ownership, validated room existence/status/membership on friend invites, and prevented malformed cookies from throwing HTTP 500s.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "WebSocket reconnects, page refreshes, and deploys no longer reset the 15-minute idle timer or wipe the 3-minute countdown warning; missing alarms now recover on wakeup and overdue rooms close immediately.",
        commits: ["bcf20f7", "d308896"],
      },
      {
        kind: "fixed",
        text: "Every real lobby action (take seat, spectate, ready confirm, pick color, seat invites, bots, setup, start, cancel) and chat message now reliably resets the 15-minute idle clock.",
        commits: ["0acc086"],
      },
      {
        kind: "fixed",
        text: "Serialized cold-start DO loads, stopped transient version.json failures from triggering spurious 5s update pauses, and skipped pause/resume notices on already-paused games.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "Fixed team2v2 winning teammates being recorded as losses and made match row claiming atomic before incrementing player XP/stats.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "Rejected WebSocket upgrades on ended rooms (410), seated newcomers as spectators during Ready Check/launch, closed zombie lobbies when the last human steps out, and guarded rematch/sandbox edge cases.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "Prevented executeBankruptcy from wiping another player's active debt or parked queued auctions, excluded 2v2 teammates from pay_each/collect_from_each and bot blocking/bidding, and preserved Speed Die M1 moves after Surprise Auction.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "Threaded CSPRNG RNG into all remaining auction mask shuffles, finalized Surprise Auctions on surrender, and fixed Logic 1 mortgaged-count consistency and bot trade valuation.",
        commits: ["d308896"],
      },
      {
        kind: "fixed",
        text: "Fixed mobile Spectators header ejecting seated players, overlapping dice rolls dropping FX/stranding tokens, skipReveal snapping, mobile paused action bar, logout clearing active room, TradePanel bankrupt targets / phantom properties / float cash, reload trade hijacking, DeedCard full-set bare highlight, WinReportModal custom seat colors, bankrupt Surrender menu guard, and Mystery deck count copy.",
        commits: ["d308896"],
      },
    ],
    commits: ["bcf20f7", "d308896", "0acc086"],
  },
  {
    version: "0.1.13",
    date: "January 2, 2027",
    title: "Lobby Self-Switching, Dropdown Fix & Lobby Cleanup",
    summary:
      "Added direct spectator/player seat switching in waiting rooms, removed redundant lobby copy and snapshot cards, and fixed the clipped bot-difficulty dropdown.",
    kind: "patch",
    compareFrom: "v0.1.12",
    notes: [
      {
        kind: "fixed",
        text: "Removed overflow-hidden from the waiting room card so the Bot difficulty CustomSelect dropdown no longer clips at the bottom edge.",
        commits: ["bd067ee"],
      },
      {
        kind: "added",
        text: "Spectators can click any open seat to join it directly (take_seat), and seated players can move to Spectators from the Spectators tab (become_spectator).",
        commits: ["bd067ee"],
      },
      {
        kind: "changed",
        text: "Removed the waiting room subtitle line and the 3-pillar Table Snapshot cards to keep the lobby cleaner.",
        commits: ["bd067ee"],
      },
    ],
    commits: ["bd067ee"],
  },
  {
    version: "0.1.12",
    date: "January 2, 2027",
    title: "Rich Waiting Room, Live Rent Strips & Version Control",
    summary:
      "Upgraded the room lobby experience, brought live rent readouts to the board, expanded Trade outside the board square, and added host room disbanding plus in-site release notes.",
    kind: "minor",
    compareFrom: "v0.1.11",
    notes: [
      {
        kind: "added",
        text: "Owned unmortgaged property color strips now display live current rent (including 2× sets, levels, and ×100/×250 for Industry).",
        commits: ["f1ddb9d"],
      },
      {
        kind: "added",
        text: "Added host-only Close / Disband Room control in both the waiting room toolbar and active match settings gear menu.",
        commits: ["35c40e5"],
      },
      {
        kind: "added",
        text: "Added Navbar, footer, and invite/ready strip strictly to the waiting room lobby view, keeping active gameplay full-screen.",
        commits: ["2fc67f4", "e7160d0"],
      },
      {
        kind: "added",
        text: "Introduced v0.1.x version control with CHANGELOG.md, annotated git tags, and Release & Patch Notes on /info.",
      },
      {
        kind: "changed",
        text: "Moved desktop Trade into a roomy viewport-level modal with tighter fonts and expanded mobile sheet height (82dvh).",
        commits: ["7b709c8"],
      },
      {
        kind: "changed",
        text: "Added click-outside and Escape closing for in-table desktop popups and the Win Results modal.",
        commits: ["ffcd8a4"],
      },
      {
        kind: "changed",
        text: "Matched Trade, Build & Mortgage, Properties, Rules, History, Surrender, and Sandbox popups to the homepage cream-paper editorial styling.",
        commits: ["2fc67f4"],
      },
    ],
    commits: ["7b709c8", "f1ddb9d", "ffcd8a4", "2fc67f4", "e7160d0", "35c40e5"],
  },
  {
    version: "0.1.11",
    date: "January 2, 2027",
    title: "Live Deploy Sync, Custom Bid Fix & 7s Reroll Window",
    summary:
      "Fixed custom numeric auction bids, gave players a full ~7s reroll window after the dice reveal, and added seamless 5-second live-update syncing across ongoing games.",
    kind: "patch",
    compareFrom: "v0.1.10",
    notes: [
      {
        kind: "fixed",
        text: "Fixed numeric <input> crash in both regular and Surprise Sealed-Bid auctions and merged into one dynamic Bid button.",
        commits: ["e157e3b"],
      },
      {
        kind: "added",
        text: "Added CF_VERSION_METADATA + dist/version.json deploy tracking, idempotent ongoing-game migrations, a 5-second timer-safe sync pause, and one-shot client auto-reload.",
        commits: ["4b8222e"],
      },
      {
        kind: "changed",
        text: "Raised rerollDecisionSeconds to 10.5s so the reroll card stays visible for ~7 full seconds after the 3.4–3.5s dice reveal.",
        commits: ["d902bc8"],
      },
    ],
    commits: ["e157e3b", "d902bc8", "4b8222e"],
  },
  {
    version: "0.1.10",
    date: "January 2, 2027",
    title: "Sandbox Fuzzing, -72% Initial JS & Idle Room Controls",
    summary:
      "Added exhaustive trade and cross-mode fuzz suites, slashed initial JS bundle size by 72%, and added room return/idle-close safeguards.",
    kind: "minor",
    compareFrom: "v0.1.9",
    notes: [
      {
        kind: "fixed",
        text: "Added 17-test trade permutation suite and fixed ghost pending trades, 2v2/custom submit gating, and paused decline/cancel guards.",
        commits: ["8d7c531"],
      },
      {
        kind: "fixed",
        text: "Added 7-config cross-mode fuzz suite, extended invariants, and fixed friend auto-accept UI state mismatch.",
        commits: ["4aa7a51"],
      },
      {
        kind: "added",
        text: "Added floating Return to Room/Game bar and 15-minute idle room auto-close with a 3-minute countdown warning.",
        commits: ["182823e"],
      },
      {
        kind: "perf",
        text: "Route-level code splitting cut initial JS from 533 KB to 149 KB (-72%), removed remaining backdrop-blurs, deduped RoomPage, and trimmed dead CSS.",
        commits: ["825dcef"],
      },
    ],
    commits: ["8d7c531", "4aa7a51", "825dcef", "182823e"],
  },
  {
    version: "0.1.9",
    date: "January 2, 2027",
    title: "3D Tarot Mystery Reveals, Bankruptcy Art & Trade Rework",
    summary:
      "Major playtest UX overhaul introducing OLED black 3D Tarot Mystery reveals, original manhwa bankruptcy/debt art, grouped trading, and smarter debt liquidation.",
    kind: "minor",
    compareFrom: "v0.1.8",
    notes: [
      {
        kind: "fixed",
        text: "Kept friendly economy-picked auction minIncrement fixed for the duration of each auction instead of escalating mid-bidding.",
        commits: ["c997164"],
      },
      {
        kind: "added",
        text: "Added 3D OLED black Tarot Mystery reveals shown to everyone and custom-generated 4:3 crying bankruptcy/debt frames.",
        commits: ["15b9621", "393e50c", "71061e2"],
      },
      {
        kind: "added",
        text: "Added slide-in Discord friend request toasts, clickable player action menus, and reroll destination previews.",
        commits: ["55b7cfd"],
      },
      {
        kind: "changed",
        text: "Reworked Trade with sector grouping, company logos, red set-completion warnings, upgraded-property trading (auto-refunds buildings), and incoming offer auto-open.",
        commits: ["55b7cfd"],
      },
      {
        kind: "changed",
        text: "Scoped PhaseCard popups so other players' turns stay in the unified chat feed, added a RECOMMENDED debt liquidation queue, and tightened bankruptcy reveal to 2 beats.",
        commits: ["55b7cfd", "71061e2", "51c064e"],
      },
    ],
    commits: ["55b7cfd", "15b9621", "c997164", "393e50c", "71061e2", "51c064e"],
  },
  {
    version: "0.1.8",
    date: "January 2, 2027",
    title: "Creator Info Page, Host Controls & Spectator Swaps",
    summary:
      "Added the Info page with GitHub/Discord links, Kick/Ban host controls, 20-second Ready Check, capped scrollable lobby chat, and spectator seat swapping.",
    kind: "minor",
    compareFrom: "v0.1.7",
    notes: [
      {
        kind: "fixed",
        text: "Rejected expired spectator seat invites on accept and hardened Ready Check, launch countdown, and host reclaim edge cases.",
        commits: ["cf6c7b9", "aae1eed"],
      },
      {
        kind: "added",
        text: "Added GitHub & Info navbar buttons and creator Info page (/info).",
        commits: ["56fde3c"],
      },
      {
        kind: "added",
        text: "Added Kick/Ban host controls, clickable player profile preview with friend requests, 20s Ready Check, and launch loading animation.",
        commits: ["b0d3a87"],
      },
      {
        kind: "added",
        text: "Added separate Spectators lists and true spectator-to-player/bot seat swaps with spectator-only consent popup.",
        commits: ["7187c04", "c2d0f9a", "a898075"],
      },
      {
        kind: "changed",
        text: "Capped waiting room chat height with auto-scroll and updated footer copy to Independent project.",
        commits: ["35363e3", "54aa6af"],
      },
    ],
    commits: ["56fde3c", "54aa6af", "b0d3a87", "35363e3", "7187c04", "c2d0f9a", "a898075", "cf6c7b9", "aae1eed"],
  },
  {
    version: "0.1.7",
    date: "January 1, 2027",
    title: "Economy-Aware Anonymous Auctions & Surprise Auction",
    summary:
      "Introduced intelligent economy-scaled anonymous auctions with mythological masks, a dynamic reserve floor engine, Surprise Auction sealed bids, and smooth 60fps glides.",
    kind: "minor",
    compareFrom: "v0.1.6",
    notes: [
      {
        kind: "added",
        text: "Built economy-aware anonymous auctions (opening price & dynamic reserve floor scale with liquidity, scarcity, set heat, and rent tax; $150 absolute floor).",
        commits: ["43e3ed7", "c8966aa", "3d5f6b8"],
      },
      {
        kind: "added",
        text: "Added freshly shuffled mythological auction masks (teammates stay visible in 2v2) and the Surprise Auction sealed-bid mystery card.",
        commits: ["43e3ed7", "e032af1"],
      },
      {
        kind: "added",
        text: "Collapsed Advanced settings and wired the full Custom rules builder.",
        commits: ["ae6f74c"],
      },
      {
        kind: "changed",
        text: "Enlarged Trade, Auction, Properties, and Manage panels, increased chat readability with player avatars, and extended settled dice hold to 1.7s.",
        commits: ["52e63e4", "fa996aa", "e032af1", "49b4c4b"],
      },
      {
        kind: "perf",
        text: "Switched Monopoly bead glides and animations to compositor-only 60fps transforms.",
        commits: ["2c51e3c"],
      },
    ],
    commits: [
      "52e63e4",
      "fa996aa",
      "43e3ed7",
      "c8966aa",
      "3d5f6b8",
      "da2e5a4",
      "ae6f74c",
      "e032af1",
      "2c51e3c",
      "49b4c4b",
    ],
  },
  {
    version: "0.1.6",
    date: "January 1, 2027",
    title: "Production Cloudflare Deployment & Wrangler v4",
    summary:
      "Configured production D1 bindings, Workers observability logs, CI build ordering, and upgraded Wrangler to v4.177.0.",
    kind: "patch",
    compareFrom: "v0.1.5",
    notes: [
      {
        kind: "fixed",
        text: "Built web assets ahead of server wrangler dry-run in CI builds.",
        commits: ["7fb0741"],
      },
      {
        kind: "changed",
        text: "Configured production D1 database ID, enabled Workers observability invocation logs, and upgraded Wrangler to v4.177.0.",
        commits: ["df40a32", "e986936", "b2bcb00"],
      },
    ],
    commits: ["df40a32", "e986936", "7fb0741", "b2bcb00"],
  },
  {
    version: "0.1.5",
    date: "January 1, 2027",
    title: "Friends System, List Waiting Room & Unbiased Dice",
    summary:
      "Redesigned the waiting room as a list with colour picking, launched Discord-linked friends & room invites, and moved to pure unbiased multi-factor dice.",
    kind: "minor",
    compareFrom: "v0.1.4",
    notes: [
      {
        kind: "security",
        text: "Hardened Discord OAuth2 token/profile fetches and enforced canonical HMAC session verification.",
        commits: ["2e6880d", "e50b1cb"],
      },
      {
        kind: "fixed",
        text: "Fixed private-room delisting and displayed friend Discord avatars consistently.",
        commits: ["d4f2320"],
      },
      {
        kind: "added",
        text: "Added canonical friendships and 2-hour room invites with Discord avatars across navbar, profile, friends, room, and game table.",
        commits: ["c68ae58", "8c2788d"],
      },
      {
        kind: "changed",
        text: "Redesigned waiting room as a stacked player list with colour picker (0..4), post-creation Change setup modal, Open/Private toggling, pure unbiased multi-factor 2d6 (CSPRNG + SHA-256), and new brand mark/favicon.",
        commits: ["c68ae58", "e50b1cb", "d4f2320"],
      },
    ],
    commits: ["c68ae58", "8c2788d", "2e6880d", "e50b1cb", "d4f2320"],
  },
  {
    version: "0.1.4",
    date: "January 1, 2027",
    title: "Mobile-First Table, CustomSelect & Swipe Drawer",
    summary:
      "Rebuilt mobile gameplay with live cavity cards, custom styled dropdowns, a right-edge swipe tools drawer, and larger shining price bands.",
    kind: "minor",
    compareFrom: "v0.1.3",
    notes: [
      {
        kind: "added",
        text: "Added mobile right-edge swipe-out drawer for Properties/Build/Mortgage/Trade and enlarged glossy tile price bands.",
        commits: ["c073e97"],
      },
      {
        kind: "changed",
        text: "Overhauled mobile layout with live board cavity cards, full-height unified chat, and 1s settled 3D dice hold.",
        commits: ["cf748e5", "4e0b217"],
      },
      {
        kind: "changed",
        text: "Replaced every native <select> with custom Gamermon CustomSelect (desktop popover + mobile bottom sheet).",
        commits: ["1f49c66"],
      },
    ],
    commits: ["cf748e5", "4e0b217", "1f49c66", "c073e97"],
  },
  {
    version: "0.1.3",
    date: "January 1, 2027",
    title: "3D Dice, Real Company Logos & Motion Controller",
    summary:
      "Added dedicated 60fps Monopoly animations, thrown 3D dice, 28 real company SVG logos, a bigger navbar-free board, edge-anchored deeds, and the win report modal.",
    kind: "minor",
    compareFrom: "v0.1.2",
    notes: [
      {
        kind: "fixed",
        text: "Contained rotated logos, toggle-closed clicked deeds, synced mobile sheet state, and fixed DO alarm reconnects.",
        commits: ["e5112d2", "45f79de", "8cb75e1"],
      },
      {
        kind: "added",
        text: "Built MonopolyMotion 60fps controller, thrown 3D dice with reveal gating, 28 real company SVGs, corner gear menu, WinReportModal, and edge-anchored glowing DeedCard with Trade button.",
        commits: ["725cbcd", "f9665a4", "db6f05a"],
      },
      {
        kind: "changed",
        text: "Merged game events into one unified embedded center chat/event feed and removed the cosmetics tagline.",
        commits: ["db6f05a", "8cb75e1"],
      },
    ],
    commits: ["725cbcd", "e5112d2", "f9665a4", "db6f05a", "45f79de", "8cb75e1"],
  },
  {
    version: "0.1.2",
    date: "December 31, 2026",
    title: "Stats, Achievements, Leaderboards & Polish",
    summary:
      "Wired atomic D1 match finalization, 12 achievements, live profile and leaderboard pages, eventLog replay, and Svelte 5 optimizations.",
    kind: "minor",
    compareFrom: "v0.1.1",
    notes: [
      {
        kind: "fixed",
        text: "Fixed SQLite leaderboard ordering and removed Svelte 5 @const warnings.",
        commits: ["4c8366b", "9c54eb1"],
      },
      {
        kind: "added",
        text: "Added D1 match finalization, 12 Monopoly achievements, itemized XP breakdowns, live /profile, /leaderboard, and eventLog replay.",
        commits: ["da13833", "4c8366b"],
      },
      {
        kind: "perf",
        text: "Made D1 stat writes atomic, optimized derived board/table views, and improved bot debt handling.",
        commits: ["4c8366b", "9c54eb1"],
      },
    ],
    commits: ["da13833", "4c8366b", "9c54eb1"],
  },
  {
    version: "0.1.1",
    date: "December 31, 2026",
    title: "Auth, Durable Objects & First Playable Table",
    summary:
      "Built D1 auth, HMAC sessions, LobbyDirectoryDO, GameRoomDO, the first live Monopoly lobby and table, and the server-gated /dev sandbox.",
    kind: "minor",
    compareFrom: "v0.1.0",
    notes: [
      {
        kind: "fixed",
        text: "Fixed urgent-overlay trapping, trade tile auto-targeting, CSRF checks, mode-rule preservation, and WS cleanup.",
        commits: ["5599084", "fb9d72b"],
      },
      {
        kind: "added",
        text: "Added D1 schema, HMAC session cookies, guest nickname auth, Discord OAuth2 API routes, LobbyDirectoryDO, GameRoomDO, monopolyAdapter, and stealth 404 /dev gate.",
        commits: ["f71c6f9", "25a0e00"],
      },
      {
        kind: "added",
        text: "Built Gamermon SPA shell, auth modal, hub, mobile-first lobby, 3-column Monopoly table, and /dev sandbox console.",
        commits: ["5c2c2f0", "4c633fb", "c4e9efb"],
      },
    ],
    commits: ["f71c6f9", "5c2c2f0", "25a0e00", "4c633fb", "5599084", "c4e9efb", "fb9d72b"],
  },
  {
    version: "0.1.0",
    date: "December 31, 2026",
    title: "Initial Monorepo Scaffold & Monopoly Engine",
    summary:
      "Scaffolded the Gamermon Bun workspace monorepo and ported the pure TypeScript Monopoly engine with custom Gamermon defaults.",
    kind: "minor",
    notes: [
      {
        kind: "security",
        text: "Guarded /ws/dev with server authorization checks.",
        commits: ["80c9e40"],
      },
      {
        kind: "fixed",
        text: "Isolated Logic 1 building selling and skipped reroll prompt on turn timeout.",
        commits: ["80c9e40"],
      },
      {
        kind: "added",
        text: "Created Bun workspaces (@gamermon/monopoly-engine, @gamermon/shared, @gamermon/server, @gamermon/web), custom Monopoly defaults, and hardened +1 level color-set completion bonus.",
        commits: ["44ab7c1", "715fe56"],
      },
    ],
    commits: ["44ab7c1", "80c9e40", "715fe56"],
  },
];

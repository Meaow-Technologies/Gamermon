# AGENTS.md

Guide for AI coding agents working in **Gamermon** (`github.com/Meaow-Technologies/Gamermon`).

## Project Overview

Gamermon is an open-source multiplayer party & board game platform by **Meaow Technologies**, hosted on **Cloudflare Workers with Static Assets**, **Durable Objects** (WebSocket Hibernation + SQLite + alarms), and **D1**.

- **Toolchain:** Bun (workspaces, scripts, tests) + Vite + **Svelte 5** (runes, avoid deprecated `{@const}` tags and `use:` actions — prefer `{@attach}`) + **Tailwind CSS v4** + TypeScript (strict) + **Hono** + **Zod** + Wrangler.
- **Games:** **Monopoly** (playable first — 6 modes incl. **Möbius Citadel 4–8p**); **Mafia**, **Cards Against Humanity**, and **Blitz** (codename elimination) route to "Still in Development" pages until built.
- **Progression model:** Unified **Global Gamermon XP & Level** across all games + per-game stats, achievements, and leaderboards. Do **not** add skins, cases, shops, or loot systems — and do **not** add a "Zero cosmetics" tagline to user-facing pages or README.
- **Brand & assets:** Gamermon's brand mark and favicon live at `apps/web/public/brand.jpg` (rendered via `BrandMark.svelte`). All **51** unique company logos live in `apps/web/public/logos/` (39 SVGs + 12 studio-generated transparent WebPs; **Walmart** at `#3` on both Classic and Möbius — no Aldi). **Always** wrap any `apps/web/public/*` image URL with `assetUrl("/...")` from `apps/web/src/lib/assetUrl.ts` so Vite's build-time SHA-256 content hash (`?h=<8-char>`) busts browser/CDN caches automatically while keeping `7d/30d SWR` in `_headers`. Never copy images, fonts, SVGs, or branding from Monopolymon or `Example/`.

## Layer Boundaries

```text
packages/monopoly-engine/  Pure TS game engine (zero DOM/Worker/Node fs deps)
packages/shared/           Shared game registry, WS envelopes, Zod schemas
apps/server/               Cloudflare Worker (Hono) + Durable Objects + D1 (Web APIs only)
  wrangler.jsonc           Single-Worker config (use root `bun run db:migrate[:local]`)
  migrations/              0001_init.sql, 0002_friends.sql, 0003_mobius_telemetry.sql
  src/friends/             Friends & room invites (canonical pairs, Discord accounts)
  src/stats/               Achievements, itemized match reports, edge-cached leaderboards
apps/web/                  Svelte 5 + Vite + Tailwind CSS v4 SPA
  vite.config.ts           Auto SHA-256 content-hashing for public/* (`__PUBLIC_ASSET_HASHES__`)
  public/_headers          1y immutable /assets/*, 7d/30d SWR /logos/* & /memes/*
  src/lib/assetUrl.ts      Content-hashed static asset helper (`?h=<sha256-8>`)
  src/components/          Navbar, BrandMark, AuthModal, CustomSelect (`{@attach portal}`, no native <select>)
  src/pages/               Home, Lobby, Room (list + colour picker + setup), Friends, Profile, Leaderboard, Info, Dev
  src/games/monopoly/      Board, MobiusBoard, MobiusRadarCard, Table, DeedCard, PhaseCard, 3D Dice, Casino/Tarot/Bankrupt modals, motion controller
```

## Custom Monopoly Rules (Gamermon Defaults)

- **Building Rule (Logic 1):** No full set required to build (`Solo → Lv 2`, `2 of 3 → Lv 3`, `Full set → Lv 5 Corp`). Classic full-set rule remains toggleable in Custom mode (`requireFullSetToBuild`).
- **Color-Set Bonus:** First player to complete a buildable color set receives a free one-time +1 level on every unmortgaged tile in that sector (`setCompletionBonusEnabled`).
- **Mystery Deck (24 standard / 25 Showdown / 31 Möbius; 32 total):** Duplicate `Birthday` and `Investment Matures` removed; 6 new public-reveal cards added (`Shared Cash Gift`, `Self Level Up`, `Opponent Level Up`, `Self Demolition`, `Opponent Demolition`, **`Surprise Auction`** — random unowned company goes to a **secret sealed-bid auction** where every player submits 1 hidden bid and the highest wins), plus 7 Möbius cards (`Dimensional Ascent`, `Cast Out to the Rim`, `Nebula Swap`, `Scenario Breach`, `Dokkaebi Tribute`, `Cataclysm`, `Potlatch Pact`). Level Up cards bypass Logic 1 cap (max Lv 5 Corp). No-target draws safely resolve with tailored luck messages.
- **Möbius Citadel (`mobius64`, 4–8p solo):** 64-tile nested 3-ring spiral (`Outer 32 → Mythic 20 → Inner Core 12 → Diagonal Escape 63 → GO`). Escalating unbiased dice (`Era I 2d6 → Era II 3d6 @ Core/R6 → Era III 4d6 @ ≤50%/R12`, `+$3,000` Quad Break). Calibrated defaults: `$30k` start, `$2.5k` GO, `$3.5k` Diagonal Escape (gated to active salary), `35m` salary stop, `75%` sell-back, Rent Tax `OFF` by default. Secret balance telemetry persists to D1 (`0003_mobius_telemetry.sql`) and is exportable only inside the 404-guarded `/dev` **Secret Telemetry** tab.
- **Roll Logic (Unbiased Multi-Factor Dice):** Pure unbiased `2d6`/`3d6`/`4d6` (zero bag cushion, zero streak guardrail) using exact rejection sampling over uint32 (`randomIntUnbiased`), fed in production by fresh `crypto.getRandomValues()` XORed with a **SHA-256** digest of live server-observed table entropy (match ID, event sequence, arrival timing delta, player positions/cash) (`createSeededRng` in tests). Casino die & jackpot rolls also use `randomIntUnbiased`.
- **Reroll Charges:** Toggleable (`rerollChargesEnabled`). Max 1 held, earned on passing GO while GO salary is active; stops granting after GO salary ends, **unused charge is kept**.
- **Rent Tax (3-way toggle):** `soft` (default Classic/Speed: min 60 Classic / 45 Speed, `15%`, `+5%` / 10 min, cap `50%`), `off` (default Möbius: 0%), `harsh` (`50% → 99%`).
- **Economy-Aware Anonymous Auctions:** Applies strictly to auctions (never direct buys/rents/taxes/events). The **dynamic opening price** interpolates from `dynamicFloorRatio` to `1.00`, and the **dynamic max-decrease reserve floor** scales intelligently from each company's base-price tier, eligible-bidder median liquidity, board scarcity, sector/set-completion heat, development density, and rent-tax cooling (`$150` absolute floor prevents 1–2 digit bids). The two-bidder affordability guard never breaches the dynamic floor; unaffordable lots go cleanly unsold. **One persistent minimum raise** is selected at auction open (no mid-auction escalating jumps; single dynamic submit button + blank custom input + Pass; **Lock Bid** for Surprise Auction). Bidders wear freshly shuffled **9** mythological & Primordial masks (`Great Sage Heaven's Equal`, `Demon-like Judge of Fire`, `Abyssal Black Flame Dragon`, `Secretive Plotter`, `Queen of the Darkest Springs`, `Dao Ancestor Hongjun`, `Goddess Nüwa`, `The Six Paths of Reincarnation Houtu`, `Golden Spirit Holy Mother`) with server-enforced wire/event redaction; **teammates stay visible to each other in `2v2`**. Winner unmasks when the gavel drops.

## UI & Social Conventions

- **No native `<select>` tags:** Always use `apps/web/src/components/CustomSelect.svelte`, which portals both its desktop popover and mobile bottom sheet to `document.body` via Svelte 5 `{@attach portal}` (never clipped by scrollable or `.gm-card-enter` transformed modals).
- **Dice reveal gating & animations:** `MonopolyMotion` holds settled 3D dice faces for `1700ms` after landing (`showDiceResultPauseMs`), then smoothly glides the persistent GPU-composited player bead tile-by-tile (`260–320ms`/tile) and reveals landed events/cards/Mystery flips. Tapping skips immediately. `MobiusBoard` keeps a **constant `75%` desktop / `70%` mobile inner cavity** across all 3 rings with dual-layer directional fade/zoom transitions, while `MobiusRadarCard` lives in the desktop right rail. Self-titled Ring 1/2 logos (`SELF_TITLED_LOGOS`) render full-tile without duplicate labels.
- **Waiting rooms:** List layout (not card grid), per-player `colorIndex` (`0..7`, carried into gameplay), self-switching between empty seats and Spectators, host Kick/Ban/Swap/Disband, 20s Ready check, post-creation `Change setup` modal, live `Make open` / `Make private` syncing with `LobbyDirectoryDO`, `Invite Friends` modal, and 15m idle auto-close (3m countdown warning).
- **Friends system:** Canonical `friendships` (`user_a < user_b`) + `room_invites` (2h TTL) gated to Discord-linked accounts (`provider === 'discord'`). Discord display name & avatar (with default Discord avatar fallback) render in Navbar, Profile, Friends, Room, and MonopolyTable.

## Security & Git Hygiene

- Never read, log, or commit `.dev.vars`, `.env*`, secrets, or `Example/`.
- `/dev` and `/api/dev/*` must stay server-gated by `DEV_ACCESS_IDS` / `DEV_ACCESS_TOKEN` and return `404` when unauthorized.
- Verify with `bun run typecheck && bun run test && bun run build` (plus `bun run simulate` when touching `packages/monopoly-engine/`).
- **Version control rule (only bump when synced with GitHub):** Before bumping a version, check `git status` and compare `HEAD` against `origin/main`. Only bump `APP_VERSION` in `packages/shared/src/changelog.ts`, root `package.json`, `CHANGELOG.md`, and create a new annotated `v0.1.x` tag when the working tree is clean and already pushed/up to date with `origin/main`. If there are unpushed commits ahead of `origin/main` (or uncommitted edits), keep adding changes to the current unpushed version and move its annotated tag to `HEAD` (no new version bump per commit). Keep releases in `0.1.x` until the user explicitly requests a `0.2.0` / `1.0.0` bump.
- On NixOS, run local `wrangler dev` with `SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt NODE_OPTIONS=--dns-result-order=ipv4first` so outbound Discord OAuth2 TLS succeeds.

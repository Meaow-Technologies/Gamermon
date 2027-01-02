# AGENTS.md

Guide for AI coding agents working in **Gamermon** (`github.com/Meaow-Technologies/Gamermon`).

## Project Overview

Gamermon is an open-source multiplayer party & board game platform by **Meaow Technologies**, hosted on **Cloudflare Workers with Static Assets**, **Durable Objects** (WebSocket Hibernation + SQLite + alarms), and **D1**.

- **Toolchain:** Bun (workspaces, scripts, tests) + Vite + **Svelte 5** (runes, avoid deprecated `{@const}` tags) + **Tailwind CSS v4** + TypeScript (strict) + **Hono** + **Zod** + Wrangler.
- **Games:** **Monopoly** (playable first); **Mafia**, **Cards Against Humanity**, and **Blitz** (codename elimination) route to "Still in Development" pages until built.
- **Progression model:** Unified **Global Gamermon XP & Level** across all games + per-game stats, achievements, and leaderboards. Do **not** add skins, cases, shops, or loot systems — and do **not** add a "Zero cosmetics" tagline to user-facing pages or README.
- **Brand & assets:** Gamermon's brand mark and favicon live at `apps/web/public/brand.jpg` (rendered via `BrandMark.svelte`). The 28 real-company board SVGs are bundled in `apps/web/public/logos/`. Never copy images, fonts, SVGs, or branding from Monopolymon or `Example/`.

## Layer Boundaries

```text
packages/monopoly-engine/  Pure TS game engine (zero DOM/Worker/Node fs deps)
packages/shared/           Shared game registry, WS envelopes, Zod schemas
apps/server/               Cloudflare Worker (Hono) + Durable Objects + D1 (Web APIs only)
  migrations/              0001_init.sql, 0002_friends.sql
  src/friends/             Friends & room invites (canonical pairs, Discord accounts)
  src/stats/               Achievements, itemized match reports, leaderboards
apps/web/                  Svelte 5 + Vite + Tailwind CSS v4 SPA
  src/components/          Navbar, BrandMark, AuthModal, CustomSelect (no native <select>)
  src/pages/               Home, Lobby, Room (list + colour picker + setup), Friends, Profile, Leaderboard, Dev
  src/games/monopoly/      Board, Table, DeedCard, PhaseCard, 3D Dice, WinReportModal, motion controller
```

## Custom Monopoly Rules (Gamermon Defaults)

- **Building Rule (Logic 1):** No full set required to build (`Solo → Lv 2`, `2 of 3 → Lv 3`, `Full set → Lv 5 Corp`). Classic full-set rule remains toggleable in Custom mode (`requireFullSetToBuild`).
- **Color-Set Bonus:** First player to complete a buildable color set receives a free one-time +1 level on every unmortgaged tile in that sector (`setCompletionBonusEnabled`).
- **Mystery Deck (24 standard / 25 Showdown):** Duplicate `Birthday` and `Investment Matures` removed; 6 new public-reveal cards added (`Shared Cash Gift`, `Self Level Up`, `Opponent Level Up`, `Self Demolition`, `Opponent Demolition`, **`Surprise Auction`** — random unowned company goes to a **secret sealed-bid auction** where every player submits 1 hidden bid and the highest wins). Level Up cards bypass Logic 1 cap (max Lv 5 Corp). No-target draws safely resolve with tailored luck messages.
- **Roll Logic (Unbiased Multi-Factor Dice):** Pure unbiased `2d6` (zero bag cushion, zero streak guardrail) using exact rejection sampling over uint32 (`randomIntUnbiased`), fed in production by fresh `crypto.getRandomValues()` XORed with a **SHA-256** digest of live server-observed table entropy (match ID, event sequence, arrival timing delta, player positions/cash) (`createSeededRng` in tests). Casino die & jackpot rolls also use `randomIntUnbiased`.
- **Reroll Charges:** Toggleable (`rerollChargesEnabled`). Max 1 held, earned on passing GO while GO salary is active; stops granting after GO salary ends, **unused charge is kept**.
- **Rent Tax (3-way toggle):** `soft` (default: min 60 Classic / 45 Speed, `15%`, `+5%` / 10 min, cap `50%`), `off` (0%), `harsh` (`50% → 99%`).
- **Economy-Aware Anonymous Auctions:** Applies strictly to auctions (never direct buys/rents/taxes/events). Both the dynamic opening price and the **dynamic max-decrease reserve floor** scale intelligently from each company's base-price tier, eligible-bidder median liquidity, board scarcity, sector/set-completion heat, development density, and rent-tax cooling (no flat hardcoded percentage; `$150` absolute floor prevents 1–2 digit bids). The two-bidder affordability guard never breaches the dynamic floor; unaffordable lots go cleanly unsold. Dynamic minimum raise scales with current bid, market mood, and war escalation (no fixed `+$2/+$10/+$50/+$100` buttons — just default-min button + blank custom input + Pass). Bidders wear freshly shuffled mythological masks (`Great Sage Heaven's Equal`, `Demon-like Judge of Fire`, `Abyssal Black Flame Dragon`, `Secretive Plotter`, `Queen of the Darkest Springs`) with server-enforced wire/event redaction; **teammates stay visible to each other in `2v2`**. Winner unmasks when the gavel drops.

## UI & Social Conventions

- **No native `<select>` tags:** Always use `apps/web/src/components/CustomSelect.svelte` (desktop anchored popover + mobile retro bottom sheet).
- **Dice reveal gating:** `MonopolyMotion` holds settled 3D dice faces for `1700ms` after landing (`showDiceResultPauseMs`), then smoothly glides the persistent GPU-composited player bead tile-by-tile (`260–320ms`/tile) and reveals landed events/cards/Mystery flips. Tapping skips immediately.
- **Waiting rooms:** List layout (not card grid), per-player `colorIndex` (`0..4`, carried into gameplay), post-creation `Change setup` modal, live `Make open` / `Make private` syncing with `LobbyDirectoryDO`, and `Invite Friends` modal.
- **Friends system:** Canonical `friendships` (`user_a < user_b`) + `room_invites` (2h TTL) gated to Discord-linked accounts (`provider === 'discord'`). Discord display name & avatar (with default Discord avatar fallback) render in Navbar, Profile, Friends, Room, and MonopolyTable.

## Security & Git Hygiene

- Never read, log, or commit `.dev.vars`, `.env*`, secrets, or `Example/`.
- `/dev` and `/api/dev/*` must stay server-gated by `DEV_ACCESS_IDS` / `DEV_ACCESS_TOKEN` and return `404` when unauthorized.
- Verify with `bun run typecheck && bun run test && bun run build` (plus `bun run simulate` when touching `packages/monopoly-engine/`).
- **Version control rule (only bump when synced with GitHub):** Before bumping a version, check `git status` and compare `HEAD` against `origin/main`. Only bump `APP_VERSION` in `packages/shared/src/changelog.ts`, root `package.json`, `CHANGELOG.md`, and create a new annotated `v0.1.x` tag when the working tree is clean and already pushed/up to date with `origin/main`. If there are unpushed commits ahead of `origin/main` (or uncommitted edits), keep adding changes to the current unpushed version and move its annotated tag to `HEAD` (no new version bump per commit). Keep releases in `0.1.x` until the user explicitly requests a `0.2.0` / `1.0.0` bump.
- On NixOS, run local `wrangler dev` with `SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt NODE_OPTIONS=--dns-result-order=ipv4first` so outbound Discord OAuth2 TLS succeeds.

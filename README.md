# Gamermon

<p align="center">
  <img src="apps/web/public/brand.jpg" alt="Gamermon" width="96" />
</p>

**Open-source multiplayer board & party games for friends across the world — hosted on Cloudflare.**

Built by [Meaow Technologies](https://github.com/Meaow-Technologies) with **TypeScript**, **Bun**, **Vite**, **Svelte 5**, **Tailwind CSS v4**, **Hono**, **Cloudflare Durable Objects**, and **D1**.

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20DO-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)

## Games

| Game | Status | Notes |
| :--- | :---: | :--- |
| **Monopoly** | Playable | 40-space real-company board with 28 bundled logos, 5 modes, **Logic 1** sector-scaled building, **+1 level color-set bonus**, **24-card Mystery deck** (incl. **Surprise Auction** sealed bids), **Unbiased Multi-Factor Dice + toggleable Reroll Charges**, **economy-aware anonymous auctions** with dynamic reserve floors & mythological masks, Casino corner, **Modern & 90s Vibrant Vintage** editions |
| **Mafia** | In Development | Social deduction with server-hidden roles |
| **Cards Against Humanity** | In Development | Party card game with private hands |
| **Blitz** | In Development | Secret-codename guessing elimination game |

## Features

- **Real-time worldwide multiplayer** powered by SQLite-backed **Cloudflare Durable Objects** with WebSocket Hibernation and alarm-driven turn/auction/debt clocks.
- **Instant access + Discord OAuth2:** Play immediately with a guest nickname, or sign in with **Discord** to sync your username and avatar, unlock **Friends & 1-click room invites**, and save progress across devices.
- **List-style Waiting Rooms:** Unique per-player colour picker, post-creation **Change setup** modal, open/private toggle, bot management, invite link copy, and live room chat.
- **Economy-Aware Anonymous Auctions:** Applies strictly to auctions (direct buys, rents, taxes, and other events stay at full price). Both the **opening price** and the **dynamic max-decrease reserve floor** scale intelligently from each company's base-price tier, eligible-bidder median liquidity, board scarcity, sector/set-completion heat, development density, and rent-tax cooling (absolute `$150` floor; unaffordable lots go cleanly unsold). Minimum raises scale dynamically with the market and bidding-war escalation — just one default-min button, a blank custom bid box, and **Pass**. Bidders hide behind freshly shuffled mythological masks (`Great Sage Heaven's Equal`, `Demon-like Judge of Fire`, `Abyssal Black Flame Dragon`, `Secretive Plotter`, `Queen of the Darkest Springs`) with server-enforced WebSocket/event redaction; **teammates stay visible to each other in `2v2`**, and the winner unmasks when the gavel drops.
- **Mobile-first Monopoly Table:** Zero-dead-space full-viewport layout with live buy/turn cards inside the board cavity, glossy shining price bands, floating deed inspection, readable unified chronological Chat + Events feed with **player avatars** (`Chat only` toggle), and a right-edge swipe drawer for `Properties`, `Build / Sell`, `Mortgage`, and `Trade`.
- **Desktop Board Polish:** Dead-center board with an enlarged embedded unified Chat + Events feed (seat-tinted pills, avatars, larger readable typography), edge-anchored `DeedCard` popups next to each tile, toggle-close on repeat click, silky GPU-composited player bead gliding across tiles, deliberately paced smooth CSS 3D thrown dice (`1.7–1.8s` throw + `1.7s` settled hold & spoiler-gated reveals), and custom accessible dropdowns (`CustomSelect`).
- **Comprehensive Win Report:** Standings, newly unlocked achievements, *Almost There* progress bars, itemized XP breakdown, and global level progression.
- **Unified Global XP & Level:** One Gamermon XP pool summed across all games, with per-game profile tabs and leaderboards.
- **Light & Dark UI** + **Modern & 90s Vibrant Vintage** board themes.

## Core Systems Deep Dive

### 1. Unbiased Multi-Factor Dice Rolling Algorithm

Gamermon intentionally avoids both artificial "dice bags" (which cushion streaks and secretly tilt future odds) and naive `Math.random()` / modulo-biased rolls. Every roll is **mathematically uniform and independent** — strategy lives in your buying, building, trading, and bidding decisions.

Implementation: [`apps/server/src/durable-objects/GameRoomDO.ts`](apps/server/src/durable-objects/GameRoomDO.ts) (`createTableEntropyRng`) · [`packages/monopoly-engine/src/rng.ts`](packages/monopoly-engine/src/rng.ts) (`randomIntUnbiased`) · [`packages/monopoly-engine/src/actions.ts`](packages/monopoly-engine/src/actions.ts) (`rollDiceValues`).

1. **Multi-Factor Server Entropy + SHA-256 Conditioning (`createTableEntropyRng`):**
   Before resolving any player action, match start, or alarm inside `GameRoomDO`, the server gathers:
   - A fresh **256-bit (32-byte) OS/hardware CSPRNG seed** via `crypto.getRandomValues()`.
   - Live server-observed table metadata encoded as UTF-8 bytes:
     ```text
     matchId | serverSeq | actorId | nowMs | deltaMs | playerPositionsAndCash
     ```
     where `deltaMs` is the elapsed millisecond gap since the previous entropy request, and `playerPositionsAndCash` captures every player's live `position:cash` state.
   - The 32-byte hardware seed and table metadata are concatenated and hashed with **SHA-256** (`crypto.subtle.digest("SHA-256", combined)`), producing eight 32-bit mix words (`mixWords[0..7]`).
2. **Fresh Hardware Draw Per Number:**
   Every individual random draw pulls a **brand-new** 32-bit value from `crypto.getRandomValues()` and XORs it with the next rotating SHA-256 word:
   ```ts
   word = mixWords[idx % 8];
   rawUint32 = (liveHardwareUint32 ^ word) >>> 0;
   ```
   Because each draw mixes fresh cryptographic bytes rather than stepping a predictable seed, observing past rolls reveals zero information about future ones.
3. **Exact Rejection Sampling (Zero Modulo Bias):**
   Simply computing `rawUint32 % span` slightly favors lower faces whenever `2^32` isn't evenly divisible by `span` (for a 6-sided die, `2^32 % 6 = 4`, making faces `1–4` appear slightly more often than `5–6`). `randomIntUnbiased(rng, min, max)` eliminates that bias completely:
   ```ts
   const span = max - min + 1;
   const range = 0x1_0000_0000;        // 2^32
   const limit = range - (range % span);
   let value = rng.nextUint32() >>> 0;
   while (value >= limit) {
     value = rng.nextUint32() >>> 0;   // reject tail values & redraw
   }
   return min + (value % span);
   ```
   Every die face has exact probability **1/6**, and every 2d6 pair `(d1, d2)` has exact probability **1/36**.
4. **Consistent Everywhere Luck Matters:**
   The same `randomIntUnbiased` + table-entropy pipeline powers:
   - Standard `2d6` rolls and optional **Speed Die** faces.
   - **Casino** die rolls (`1–6`) and jackpot checks (`1 in casinoJackpotOdds`).
   - **Surprise Auction** random unowned-company selection and sealed-bid tie-breaks.
   - Fresh **mythological mask shuffling** at the start of every auction (so masks never correlate with seat order or turn index).
5. **Reproducible Testing & Separate Reroll Mechanic:**
   - Unit tests and headless simulations inject `createSeededRng(seed)` (Mulberry32 with `nextUint32`) into the exact same `randomIntUnbiased` path for deterministic runs.
   - Optional **Reroll Charges** (toggleable; max `1` held, granted on passing GO while GO salary is active and kept if unused after GO salary ends) are purely a strategic player choice and never alter the underlying die distribution.
   - Legacy `drawHybrid2d6` / dice-bag helpers remain in `rng.ts` only for backwards compatibility with older tests and are **never** used by active matches.

---

### 2. Intelligent Economy Auction System

When a company goes to auction (declined landing, expired mortgage, forced own-mortgage auction, or a queued auction opening later), the engine evaluates the **live table economy** instead of opening at a flat hardcoded percentage. This pricing engine applies **strictly to auctions** — direct buys, rents, taxes, and other events always charge full listed price.

Implementation: [`packages/monopoly-engine/src/auction.ts`](packages/monopoly-engine/src/auction.ts) (`computeAuctionOpeningQuote`, `computeAuctionMinIncrement`, `assignAuctionMasks`, `buildPublicAuctionView`, `redactAuctionState`, `redactAuctionEventForViewer`).

#### Live Market Signals (`economyIndex` ∈ `[0, 1]`)

| Signal | Weight | How It's Computed | Purpose |
| :--- | :---: | :--- | :--- |
| **Eligible-Bidder Liquidity** (`liquidityNorm`) | `+0.32` | `clamp((medianCash / startingCash) / 1.4, 0, 1)` | Uses the **median** cash of eligible bidders so one wealthy "whale" cannot distort prices for the rest of the table. |
| **Board Scarcity** (`scarcityRatio`) | `+0.28` | `clamp(ownedCount / 28, 0, 1)` | Raises auction valuations naturally as unowned lots become scarce. |
| **Sector & Set-Completion Heat** (`sectorHeat`) | `+0.26` | `0.32` if 1 bidder owns a tile in the sector, `0.62` if 2+ do; **`+0.38`** if anyone can complete the set; `+0.10` for non-buildable Finance/Industry hub synergy; `+0.12` if the lot already has buildings (non-declined auctions) | Captures real strategic value when players contest a color set or monopoly synergy. |
| **Macro Velocity** (`macroNorm`) | `+0.14` | `clamp(devDensity * 0.8 + (salaryActive ? 0.2 : 0), 0, 1)`, where `devDensity = totalBuildingLevels / 28` | Reflects how developed and cash-injected the board currently is. |
| **Rent-Tax Deflation Cooling** (`rentTaxCooling`) | `−` | `rentTaxRate * 0.38` | Relieves upward price pressure once progressive rent taxes begin draining liquidity from owners (`soft`: `15% → 50%`, `harsh`: `50% → 99%`, `off`: `0%`). |

```text
economyIndex = clamp(
  0.32 * liquidityNorm
  + 0.28 * scarcityRatio
  + 0.26 * sectorHeat
  + 0.14 * macroNorm
  - rentTaxCooling,
  0, 1
)
```

#### Market Mood Bands

| `economyIndex` | Mood | Label |
| :--- | :--- | :--- |
| `< 0.25` | `cold` | Cold Market |
| `0.25 – 0.44` | `cool` | Cool Market |
| `0.45 – 0.64` | `balanced` | Balanced Market |
| `0.65 – 0.81` | `warm` | Warm Market |
| `≥ 0.82` | `hot` | Hot Market |

#### Opening Price Curve

- Maps `economyIndex` linearly from **`20%` (`AUCTION_MIN_OPENING_RATIO`) to `100%` (`AUCTION_MAX_OPENING_RATIO`)** of the company's listed base price, rounded to the nearest **`$50`**:
  ```text
  rawRatio   = 0.20 + 0.80 * economyIndex
  openingBid = clamp(roundTo50(company.price * rawRatio), dynamicFloor, company.price)
  ```
- Queued auctions (e.g., from bankruptcies or multiple expirations) **re-evaluate `computeAuctionOpeningQuote` and re-shuffle masks** at the exact moment each queued lot opens, never using stale snapshot prices.

#### Persistent Minimum Raise Increment

To avoid frustrating mid-auction jump spikes while still matching the lot's tier and market heat, `computeAuctionMinIncrement` chooses **one** clean step when the auction opens and keeps it **constant for the entire auction**:

```text
rate = 0.04 + 0.04 * economyIndex   // 4% in a cold market -> 8% in a hot market
raw  = clamp(listedPrice * rate, $50, $500)
minIncrement = nearest step in [$50, $100, $150, $200, $250, $300, $400, $500]
```

#### Anonymous Mythological Masks & Server-Enforced Redaction

- Every auction freshly shuffles five masks with `randomIntUnbiased`:
  - `Great Sage Heaven's Equal`
  - `Demon-like Judge of Fire`
  - `Abyssal Black Flame Dragon`
  - `Secretive Plotter`
  - `Queen of the Darkest Springs`
- **No DevTools leaks:** Before broadcasting over WebSockets, `redactAuctionState` clears `originPlayerId`, `highestBidderId`, `eligibleOrder`, `passedPlayerIds`, and `masks`. `redactAuctionEventForViewer` strips `bidderName` / `bidderTeam` from live events.
- **Team visibility (`2v2`):** Teammates see each other's name alongside their mask (e.g., `Alex [Secretive Plotter]`), while opponents remain completely anonymous until the gavel drops.
- **Surprise Auction (Mystery Card):** Selects a random unowned company via `randomIntUnbiased` and runs a **secret sealed-bid round** where every eligible player locks in one hidden bid. `redactSealedAuctionState` wipes all bids on the wire until simultaneous reveal; ties break via `randomIntUnbiased`.

---

### 3. Dynamic Price Decrease System (Intelligent Reserve Floor)

Instead of hardcoding a flat maximum discount (like "never below 50%") that treats a starter `$600` company the same as a `$4,000` blue-chip landmark, Gamermon computes an **intelligent reserve floor (`dynamicFloor`)** for every individual auction.

#### Formula

1. **Intrinsic Base-Price Tier (`priceTier`):**
   Anchors reserve resistance to the company's position between the cheapest (`$600`) and most expensive (`$4,000`) board companies, plus a slight bonus for non-buildable Finance/Industry hubs:
   ```text
   priceTier        = clamp((company.price - 600) / (4000 - 600), 0, 1)
   intrinsicReserve = 0.24 + 0.20 * priceTier + (!groupInfo.buildable ? 0.04 : 0)
   ```
   Starter `$600` lots start with a `0.24` intrinsic reserve, Finance/Industry hubs get `+0.04`, and `$4,000` blue-chips start at `0.44` — resisting fire-sales far more strongly than low-tier lots.

2. **Live Market Adjustment (`dynamicFloorRatio`):**
   ```text
   dynamicFloorRatio = clamp(
     intrinsicReserve
     + 0.18 * scarcityRatio
     + 0.20 * sectorHeat
     + 0.12 * liquidityNorm
     + 0.10 * devDensity
     - 0.14 * rentTaxRate,
     0.20,  // DYNAMIC_FLOOR_ABS_MIN
     0.85   // DYNAMIC_FLOOR_ABS_MAX
   )
   ```

3. **Dollar Conversion & Absolute Safety Floor:**
   ```text
   dynamicFloor = min(
     company.price,
     max($150, roundTo50(company.price * dynamicFloorRatio))
   )
   ```
   The **`$150` `AUCTION_HARD_FLOOR`** guarantees no company can ever drop to single- or two-digit bids, even in an extreme cold-market scenario.

#### Example Reserve Floor Values Across Board Tiers

| Scenario | Company | Market Conditions | `dynamicFloorRatio` | Dynamic Floor |
| :--- | :--- | :--- | :---: | :---: |
| Early starter | `$600` buildable | `scarcity 0.10`, `heat 0`, `liq 0.71`, `dev 0`, `tax 0` | `34%` | **`$200`** |
| Empty/cold starter | `$600` buildable | all signals `0` | `24%` (→ hard floor) | **`$150`** |
| Early hub | `$2,000` non-buildable | `scarcity 0.10`, `heat 0`, `liq 0.71`, `dev 0`, `tax 0` | `47%` | **`$950`** |
| Early blue-chip | `$4,000` buildable | `scarcity 0.10`, `heat 0`, `liq 0.71`, `dev 0`, `tax 0` | `54%` | **`$2,200`** |
| Hot contested blue-chip | `$4,000` buildable | `scarcity 0.80`, `heat 1.0`, `liq 0.90`, `dev 0.60`, `tax 0` | `85%` (capped) | **`$3,400`** |
| Late rent-tax cooling | `$4,000` buildable | `scarcity 0.85`, `heat 0`, `liq 0.40`, `dev 0.50`, `tax 0.50` | `62%` | **`$2,500`** |

#### Two-Bidder Competitive Affordability Guard & Unsold Handling

- After calculating `openingBid` from the market curve, the engine checks the **second-richest eligible bidder** (or the sole eligible bidder if only one exists):
  ```text
  fairCap = floor((referenceCash * 0.65) / 50) * 50
  if (openingBid > fairCap && openingBid > dynamicFloor) {
    openingBid = max(dynamicFloor, fairCap)
  }
  ```
  This cools inflated opening bids so a single cash-rich player cannot instantly shut out everyone else — **while strictly never breaching `dynamicFloor`**.
- **Clean Unsold Rule:** If **no** eligible bidder holds at least `openingBid` in cash (always `≥ dynamicFloor ≥ $150`), the auction immediately resolves as **unsold** instead of discounting further into fire-sale territory. (For expired-mortgage auctions, the property is released cleanly according to the mortgage rules.)

## Architecture

```text
Gamermon/
├── apps/
│   ├── web/                    # Svelte 5 + Vite + Tailwind CSS v4 (SPA)
│   │   └── public/
│   │       ├── brand.jpg       # Gamermon brand emblem & favicon
│   │       └── logos/          # 28 bundled company SVG logos
│   └── server/                 # Cloudflare Worker (Hono) + Durable Objects + D1
│       ├── migrations/         # 0001_init.sql, 0002_friends.sql
│       └── src/
│           ├── auth/           # HMAC sessions + Discord OAuth2
│           ├── dev/            # Stealth allowlisted /dev sandbox auth
│           ├── durable-objects/# LobbyDirectoryDO, GameRoomDO
│           ├── friends/        # Friend requests & room invites (D1)
│           └── stats/          # Achievements, XP reports, leaderboards
├── packages/
│   ├── shared/                 # Game registry, WebSocket protocol, Zod schemas
│   └── monopoly-engine/        # Pure deterministic TypeScript Monopoly engine (economy auctions, dice, AI)
├── .github/workflows/ci.yml    # Typecheck, build, tests, headless simulation
└── .dev.vars.example           # Secret placeholders (copy to apps/server/.dev.vars)
```

## Quick Start

Requires **Bun ≥ 1.2**.

```bash
bun install
cp .dev.vars.example apps/server/.dev.vars
cd apps/server && bunx wrangler d1 migrations apply gamermon --local && cd ../..
bun run typecheck
bun run test
bun run simulate
bun run build
```

For local LAN testing (e.g. phone on the same Wi-Fi), run Wrangler with `--ip 0.0.0.0`:

```bash
cd apps/server && bunx wrangler dev --ip 0.0.0.0 --port 8787 --local
```

> **NixOS tip:** If local `workerd` throws an internal error on outbound Discord OAuth2 `fetch`, pass your CA bundle and prefer IPv4:
> `SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt NODE_OPTIONS=--dns-result-order=ipv4first bunx wrangler dev --ip 0.0.0.0 --port 8787 --local`

## Deploying to Cloudflare

See [DEPLOYMENT.md](DEPLOYMENT.md) for step-by-step D1 setup, migrations, Worker secrets, and `bun run deploy`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [AGENTS.md](AGENTS.md).

## Disclaimer

Gamermon is an independent open-source fan project by Meaow Technologies. It is not affiliated with, endorsed by, or sponsored by Hasbro, Inc. or any company referenced on the board. All trademarks belong to their respective owners.

## License

[MIT](LICENSE)

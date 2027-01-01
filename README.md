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

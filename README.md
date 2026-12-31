# Gamermon

**Open-source multiplayer board & party games for friends across the world — hosted on Cloudflare.**

Built by [Meaow Technologies](https://github.com/Meaow-Technologies) with **TypeScript**, **Bun**, **Vite**, **Svelte 5**, **Tailwind CSS v4**, **Hono**, **Cloudflare Durable Objects**, and **D1**.

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20DO-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)

## Games

| Game | Status | Notes |
| :--- | :---: | :--- |
| **Monopoly** | Active | 40-space real-company board, 5 modes, **Logic 1** sector-scaled building, **23-card Mystery deck**, **Hybrid Fate Dice + toggleable Reroll Charges**, 10%-open round-robin auctions, Casino corner, **Modern & 90s Vibrant Vintage** editions |
| **Mafia** | In Development | Social deduction with server-hidden roles |
| **Cards Against Humanity** | In Development | Party card game with private hands |
| **Blitz** | In Development | Secret-codename guessing elimination game |

## Features

- **Real-time worldwide multiplayer** powered by SQLite-backed **Cloudflare Durable Objects** with WebSocket Hibernation and alarm-driven timers.
- **Zero-friction access:** Play immediately with a guest nickname, or link/sign in with **Discord OAuth2**.
- **Unified Global XP & Level:** One Gamermon XP pool summed across all games, with per-game profile tabs and leaderboards.
- **Zero cosmetics:** Strictly focused on clean gameplay, stats, XP, levels, and achievements.
- **Light & Dark UI** + **Modern & 90s Vibrant Vintage** Monopoly board themes.

## Architecture

```text
Gamermon/
├── apps/
│   ├── web/                    # Svelte 5 + Vite + Tailwind CSS v4 (SPA)
│   └── server/                 # Cloudflare Worker (Hono) + Durable Objects + D1
├── packages/
│   ├── shared/                 # Game registry, WebSocket protocol, Zod schemas
│   └── monopoly-engine/        # Pure deterministic TypeScript Monopoly engine
├── .github/workflows/ci.yml    # Typecheck, build, tests, headless simulation
└── .dev.vars.example           # Secret placeholders (copy to apps/server/.dev.vars)
```

## Quick Start

Requires **Bun ≥ 1.2**.

```bash
bun install
cp .dev.vars.example apps/server/.dev.vars
bun run typecheck
bun run test
bun run simulate
bun run build
```

## Deploying to Cloudflare

1. Install dependencies with `bun install`.
2. Create a D1 database (`bunx wrangler d1 create gamermon`) and update `database_id` in `apps/server/wrangler.jsonc`.
3. Set secrets (`SESSION_SECRET`, optional `DISCORD_*`, optional `DEV_ACCESS_*`) via `bunx wrangler secret put <NAME>`.
4. Run `bun run deploy`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [AGENTS.md](AGENTS.md).

## Disclaimer

Gamermon is an independent open-source fan project by Meaow Technologies. It is not affiliated with, endorsed by, or sponsored by Hasbro, Inc. or any company referenced on the board. All trademarks belong to their respective owners.

## License

[MIT](LICENSE)

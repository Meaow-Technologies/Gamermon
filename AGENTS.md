# AGENTS.md

Guide for AI coding agents working in **Gamermon** (`github.com/Meaow-Technologies/Gamermon`).

## Project Overview

Gamermon is an open-source multiplayer party & board game platform by **Meaow Technologies**, hosted on **Cloudflare Workers with Static Assets**, **Durable Objects** (WebSocket Hibernation + SQLite + alarms), and **D1**.

- **Toolchain:** Bun (workspaces, scripts, tests) + Vite + **Svelte 5** (runes) + **Tailwind CSS v4** + TypeScript (strict) + **Hono** + **Zod** + Wrangler.
- **Games:** **Monopoly** (playable first); **Mafia**, **Cards Against Humanity**, and **Blitz** (codename elimination) route to "Still in Development" pages until built.
- **Zero cosmetics:** Unified **Global Gamermon XP & Level** across all games + per-game stats, achievements, and leaderboards. Do **not** add skins, cases, shops, or loot systems.
- **Original assets only:** Monopolymon was referenced strictly for engine logic. Never copy images, fonts, SVGs, or branding from Monopolymon or `Example/`.

## Layer Boundaries

```text
packages/monopoly-engine/  Pure TS game engine (zero DOM/Worker/Node fs deps)
packages/shared/           Shared game registry, WS envelopes, Zod schemas
apps/server/               Cloudflare Worker (Hono) + Durable Objects + D1 (Web APIs only)
apps/web/                  Svelte 5 + Vite + Tailwind CSS v4 SPA
```

## Custom Monopoly Rules (Gamermon Defaults)

- **Building Rule (Logic 1):** No full set required to build (`Solo → Lv 2`, `2 of 3 → Lv 3`, `Full set → Lv 5 Corp`). Classic full-set rule remains toggleable in Custom mode (`requireFullSetToBuild`).
- **Mystery Deck (23 standard / 24 Showdown):** Duplicate `Birthday` and `Investment Matures` removed; 5 new public-reveal cards added (`Shared Cash Gift`, `Self Level Up`, `Opponent Level Up`, `Self Demolition`, `Opponent Demolition`). Level Up cards bypass Logic 1 cap (max Lv 5 Corp). No-target draws safely resolve with tailored luck messages.
- **Roll Logic (Unbiased Multi-Factor Dice):** Pure unbiased `2d6` (zero bag cushion, zero streak guardrail) using exact rejection sampling over uint32 (`randomIntUnbiased`), fed in production by fresh `crypto.getRandomValues()` XORed with a **SHA-256** digest of live server-observed table entropy (match ID, event sequence, arrival timing delta, player positions) (`createSeededRng` in tests).
- **Reroll Charges:** Toggleable (`rerollChargesEnabled`). Max 1 held, earned on passing GO while GO salary is active; stops granting after GO salary ends, **unused charge is kept**.
- **Rent Tax (3-way toggle):** `soft` (default: min 60 Classic / 45 Speed, `15%`, `+5%` / 10 min, cap `50%`), `off` (0%), `harsh` (`50% → 99%`).
- **Custom Auctions:** 10% opening bid, round-robin (20s clock), `+$2`/`+$10`/`+$50`/`+$100` + custom bid, decliner excluded by default.

## Security & Git Hygiene

- Never read, log, or commit `.dev.vars`, `.env*`, secrets, or `Example/`.
- `/dev` and `/api/dev/*` must stay server-gated by `DEV_ACCESS_IDS` / `DEV_ACCESS_TOKEN` and return `404` when unauthorized.
- Verify with `bun run typecheck && bun run test && bun run build` (plus `bun run simulate` when touching `packages/monopoly-engine/`).

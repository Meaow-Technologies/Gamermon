# Contributing to Gamermon

Thank you for helping build **Gamermon**!

## Development Setup

Requirements: **Bun ≥ 1.2** (package manager, workspace runner, tests) and a modern browser.

```bash
bun install
cp .dev.vars.example apps/server/.dev.vars
bun run db:migrate:local
bun run typecheck
bun run test
bun run simulate
bun run build
```

## Architecture Boundaries

- `packages/monopoly-engine/` — Pure, deterministic TypeScript game engine. **Never** import DOM, Svelte, Hono, Cloudflare Workers, or Node `fs` APIs here.
- `packages/shared/` — Cross-app game registry, WebSocket message envelopes, room/lobby types, and Zod schemas.
- `apps/server/` — Cloudflare Worker (`Hono`), Durable Objects (`LobbyDirectoryDO`, `GameRoomDO`), and D1 schema/migrations. Uses standard Web APIs only (`Request`, `Response`, `WebSocket`, `crypto`).
- `apps/web/` — **Svelte 5 + Vite + Tailwind CSS v4** SPA deployed alongside the Worker via Cloudflare Workers with Static Assets.

## Design & Product Principles

- **Gameplay-focused progression:** No skins, loot boxes, cases, crafting wheels, or shops. Gamermon tracks gameplay stats, unified Global XP, levels, achievements, and leaderboards only.
- **Custom controls, content-hashed assets & mobile-first polish:** Use `CustomSelect.svelte` instead of native `<select>` elements, wrap every `apps/web/public/*` image URL with `assetUrl()` (`apps/web/src/lib/assetUrl.ts`) so Vite appends automatic SHA-256 `?h=` cache-busters, use Svelte 5 `{@attach}` instead of deprecated `use:`, avoid `{@const}` tags, and verify mobile layouts at `360px`–`430px`.
- **Server-authoritative multiplayer:** Every room validates actions, timestamps, roles, and hidden state inside `GameRoomDO`.
- **Stealth `/dev` console:** Never expose `/dev` or `/api/dev/*` in public menus or weaken server-side allowlist checks.

## Submitting Changes

1. Create a focused branch (`feat/...`, `fix/...`, `docs/...`).
2. Keep commits small and conventional (e.g., `feat(engine): ...`, `fix(server): ...`).
3. Ensure `bun run typecheck && bun run test && bun run build` passes before opening a PR.
4. Never commit `.dev.vars`, `.env*`, API keys, or local `Example/` files.

# Deploying Gamermon to Cloudflare

Gamermon deploys as a **single Cloudflare Worker with Static Assets** (`apps/server/wrangler.jsonc`), bundling the Svelte 5 SPA, Hono REST API, SQLite-backed Durable Objects (`LobbyDirectoryDO`, `GameRoomDO`), and D1 database.

## 1. One-Time Cloudflare Setup

```bash
bun install

# Create the D1 database and copy the returned `database_id` into apps/server/wrangler.jsonc
bunx wrangler d1 create gamermon

# Apply all database schema migrations (0001_init.sql, 0002_friends.sql)
bunx wrangler d1 migrations apply gamermon --remote
```

## 2. Configure Secrets

Set secrets from `apps/server/`:

```bash
# Required in production (generate a 32-byte random hex string)
bunx wrangler secret put SESSION_SECRET
bunx wrangler secret put APP_ORIGIN             # e.g. https://gamermon.yourdomain.com

# Optional: Discord OAuth2 (guest nickname login works without these)
bunx wrangler secret put DISCORD_CLIENT_ID
bunx wrangler secret put DISCORD_CLIENT_SECRET
bunx wrangler secret put DISCORD_REDIRECT_URI   # e.g. https://gamermon.yourdomain.com/api/auth/discord/callback

# Optional: Secret /dev testing console (returns 404 to everyone else)
bunx wrangler secret put DEV_ACCESS_IDS         # comma-separated Discord IDs or player IDs
bunx wrangler secret put DEV_ACCESS_TOKEN       # optional token for local/guest testing
```

## 3. Deploy

```bash
bun run typecheck && bun run test && bun run simulate && bun run deploy
```

> **Note:** Local dev uses `.dev.vars` (`cp .dev.vars.example apps/server/.dev.vars`). Never commit `.dev.vars`.
> Upgrading Wrangler to `4.x` (`bun add -D wrangler@latest`) is optional and clears the v3 update notice.

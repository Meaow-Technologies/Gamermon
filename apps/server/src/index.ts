import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { GAME_REGISTRY } from "@gamermon/shared";
import { authRoutes, isDiscordConfigured } from "./auth/routes.js";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  LOBBY_DIRECTORY: DurableObjectNamespace<LobbyDirectoryDO>;
  GAME_ROOM: DurableObjectNamespace<GameRoomDO>;
  APP_ORIGIN?: string;
  SESSION_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  DISCORD_REDIRECT_URI?: string;
  DEV_ACCESS_IDS?: string;
  DEV_ACCESS_TOKEN?: string;
}

/** Global room directory & lobby chat Durable Object (implemented in Phase 2). */
export class LobbyDirectoryDO extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ ok: true, service: "lobby-directory" }), {
      headers: { "content-type": "application/json" },
    });
  }
}

/** Authoritative per-room Durable Object hosting any GameAdapter (implemented in Phase 2). */
export class GameRoomDO extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ ok: true, service: "game-room" }), {
      headers: { "content-type": "application/json" },
    });
  }
}

const app = new Hono<{ Bindings: Env }>();

// Baseline HTTP security headers for API responses.
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Frame-Options", "DENY");
});

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    platform: "Gamermon",
    games: GAME_REGISTRY.map((g) => ({ id: g.id, status: g.status })),
    discordConfigured: isDiscordConfigured(c.env),
  }),
);

app.route("/api/auth", authRoutes);

// Stealth guard: /api/dev/* and /ws/dev/* always return 404 until allowlist auth is wired in Phase 2.
app.all("/api/dev/*", (c) => c.notFound());
app.all("/api/dev", (c) => c.notFound());
app.all("/ws/dev/*", (c) => c.notFound());
app.all("/ws/dev", (c) => c.notFound());

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/")) {
      return app.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};

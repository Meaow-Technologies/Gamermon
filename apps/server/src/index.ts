import { Hono } from "hono";
import { CreateRoomSchema, DevSandboxCreateSchema, GAME_REGISTRY, RoomCodeSchema } from "@gamermon/shared";
import {
  authRoutes,
  getAuthenticatedPlayerId,
  isDiscordConfigured,
  isSameOriginMutation,
} from "./auth/routes.js";
import { getSessionUserById } from "./auth/store.js";
import { isDevAuthorized } from "./dev/auth.js";
import { friendRoutes } from "./friends/routes.js";
import { GameRoomDO } from "./durable-objects/GameRoomDO.js";
import { LobbyDirectoryDO } from "./durable-objects/LobbyDirectoryDO.js";
import { getFullPlayerProfile, getLeaderboardEntries } from "./stats/store.js";

export { GameRoomDO, LobbyDirectoryDO };

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  LOBBY_DIRECTORY: DurableObjectNamespace<LobbyDirectoryDO>;
  GAME_ROOM: DurableObjectNamespace<GameRoomDO>;
  CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string };
  APP_ORIGIN?: string;
  SESSION_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  DISCORD_REDIRECT_URI?: string;
  DEV_ACCESS_IDS?: string;
  DEV_ACCESS_TOKEN?: string;
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]!;
  return out;
}

const app = new Hono<{ Bindings: Env }>();

// Baseline HTTP security headers + no-store caching for private/auth/dev API responses.
app.use("*", async (c, next) => {
  await next();
  if (c.res.status !== 101) {
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "DENY");
    const p = new URL(c.req.url).pathname;
    if (p.startsWith("/api/auth") || p.startsWith("/api/profile") || p.startsWith("/api/friends") || p.startsWith("/api/dev")) {
      c.header("Cache-Control", "no-store");
    }
  }
});

app.get("/api/health", (c) => {
  c.header("Cache-Control", "public, max-age=10, s-maxage=30");
  return c.json({
    ok: true,
    platform: "Gamermon",
    games: GAME_REGISTRY.map((g) => ({ id: g.id, status: g.status })),
    discordConfigured: isDiscordConfigured(c.env),
    versionId: c.env.CF_VERSION_METADATA?.id ?? "dev",
  });
});

app.route("/api/auth", authRoutes);
app.route("/api/friends", friendRoutes);

// Live unified cross-game profile (requires session)
app.get("/api/profile", async (c) => {
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const profile = await getFullPlayerProfile(c.env.DB, playerId);
  if (!profile) return c.json({ error: "Profile not found." }, 404);
  return c.json(profile);
});

// Live leaderboard (Global XP or per-game Monopoly) — edge-cached 30s to avoid repeated full D1 scans.
app.get("/api/leaderboard", async (c) => {
  const scopeParam = c.req.query("game");
  const sortParam = c.req.query("sort");
  const scope: "global" | "monopoly" = scopeParam === "monopoly" ? "monopoly" : "global";
  const sort: "xp" | "wins" | "net_worth" =
    sortParam === "wins" || sortParam === "net_worth" ? sortParam : "xp";

  const cacheUrl = new URL(c.req.url);
  cacheUrl.search = `?game=${scope}&sort=${sort}`;
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const edgeCache =
    typeof caches !== "undefined"
      ? ((caches as unknown as { default?: Cache }).default ?? null)
      : null;
  if (edgeCache) {
    const hit = await edgeCache.match(cacheKey).catch(() => null);
    if (hit) return hit;
  }

  try {
    const entries = await getLeaderboardEntries(c.env.DB, scope, sort);
    const res = c.json({ scope, sort, entries });
    res.headers.set("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60");
    if (edgeCache) {
      try {
        c.executionCtx.waitUntil(edgeCache.put(cacheKey, res.clone()));
      } catch {
        // Ignore when running outside Workers ExecutionContext (e.g. unit tests)
      }
    }
    return res;
  } catch {
    return c.json({ scope, sort, entries: [] });
  }
});

// Public player preview popup (safe non-sensitive summary + friend relation when both use Discord)
app.get("/api/players/:id/preview", async (c) => {
  const targetId = c.req.param("id").trim();
  if (!targetId || targetId.length > 64) return c.json({ error: "Invalid player ID." }, 400);

  const [target, statsRow, viewerPlayerId] = await Promise.all([
    getSessionUserById(c.env.DB, targetId),
    c.env.DB.prepare(
      `SELECT games_played, wins FROM player_game_stats WHERE player_id = ?1 AND game_id = 'monopoly'`,
    )
      .bind(targetId)
      .first<{ games_played: number; wins: number }>(),
    getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null),
  ]);
  if (!target) return c.json({ error: "Player not found." }, 404);

  const viewer = viewerPlayerId ? await getSessionUserById(c.env.DB, viewerPlayerId) : null;

  let relation: "self" | "none" | "friend" | "incoming" | "outgoing" | "unavailable" = "unavailable";
  if (viewer) {
    if (viewer.id === target.id) {
      relation = "self";
    } else if (viewer.provider === "discord" && target.provider === "discord") {
      const userA = viewer.id < target.id ? viewer.id : target.id;
      const userB = viewer.id < target.id ? target.id : viewer.id;
      const fRow = await c.env.DB.prepare(
        `SELECT status, requested_by FROM friendships WHERE user_a = ?1 AND user_b = ?2`,
      )
        .bind(userA, userB)
        .first<{ status: "pending" | "accepted"; requested_by: string }>();
      if (!fRow) relation = "none";
      else if (fRow.status === "accepted") relation = "friend";
      else relation = fRow.requested_by === viewer.id ? "outgoing" : "incoming";
    }
  }

  return c.json({
    id: target.id,
    handle: target.handle,
    provider: target.provider,
    avatarUrl: target.avatarUrl,
    globalXp: target.globalXp,
    level: target.level,
    monopolyPlayed: Number(statsRow?.games_played ?? 0),
    monopolyWins: Number(statsRow?.wins ?? 0),
    relation,
  });
});

// Open room list from LobbyDirectoryDO
app.get("/api/rooms", async (c) => {
  const stub = c.env.LOBBY_DIRECTORY.get(c.env.LOBBY_DIRECTORY.idFromName("global"));
  const res = await stub.fetch("https://internal/rooms");
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": "application/json" },
  });
});

// Create a Monopoly room
app.post("/api/rooms", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) {
    return c.json({ error: "Sign in with a guest nickname or Discord to create a room." }, 401);
  }
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user) return c.json({ error: "Session expired." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = CreateRoomSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid room settings." }, 400);
  }
  if (parsed.data.gameId !== "monopoly") {
    return c.json({ error: "That game is still in development." }, 400);
  }

  // Try up to 4 unique codes
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateRoomCode();
    const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(code));
    const initRes = await stub.fetch("https://internal/init", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code,
        hostId: user.id,
        hostName: user.handle,
        hostAvatarUrl: user.avatarUrl,
        config: parsed.data,
      }),
    });
    if (initRes.status === 409) continue;
    if (!initRes.ok) return c.json({ error: "Could not initialize room." }, 500);
    return c.json({ code, joinUrl: `/games/monopoly/play/${code}` }, 201);
  }
  return c.json({ error: "Could not allocate a unique room code. Please try again." }, 503);
});

// Room info lookup (returns 404 for unknown rooms or unauthorized dev sandbox rooms)
app.get("/api/rooms/:code", async (c) => {
  const parsed = RoomCodeSchema.safeParse(c.req.param("code"));
  if (!parsed.success) return c.notFound();
  const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(parsed.data));
  const res = await stub.fetch("https://internal/info");
  if (!res.ok) return c.notFound();
  const data = (await res.json()) as { room: { isDevSandbox: boolean } };
  if (data.room.isDevSandbox) {
    const dev = await isDevAuthorized(c.req.raw, c.env);
    if (!dev.ok) return c.notFound();
  }
  return c.json(data);
});

// Live lobby WebSocket upgrade
app.get("/ws/lobby", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.text("Expected WebSocket upgrade", 426);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  const user = playerId ? await getSessionUserById(c.env.DB, playerId) : null;
  const stub = c.env.LOBBY_DIRECTORY.get(c.env.LOBBY_DIRECTORY.idFromName("global"));
  const internalUrl = new URL("https://internal/ws");
  if (user) {
    internalUrl.searchParams.set("uid", user.id);
    internalUrl.searchParams.set("handle", user.handle);
  }
  return stub.fetch(internalUrl.toString(), {
    headers: { upgrade: "websocket" },
  });
});

// Live game room WebSocket upgrade (verifies session and attaches trusted identity headers)
app.get("/ws/room/:code", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.text("Expected WebSocket upgrade", 426);
  }
  const parsed = RoomCodeSchema.safeParse(c.req.param("code"));
  if (!parsed.success) return c.notFound();

  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  const user = playerId ? await getSessionUserById(c.env.DB, playerId) : null;
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!user && !dev.ok) {
    return c.text("Authentication required", 401);
  }

  const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(parsed.data));
  const infoRes = await stub.fetch("https://internal/info");
  if (!infoRes.ok) return c.notFound();
  const info = (await infoRes.json()) as { room: { isDevSandbox: boolean } };
  if (info.room.isDevSandbox && !dev.ok) {
    return c.notFound();
  }

  const internalUrl = new URL("https://internal/ws");
  internalUrl.searchParams.set("uid", user?.id ?? dev.actorId ?? "dev");
  internalUrl.searchParams.set("handle", user?.handle ?? "Developer");
  if (user?.avatarUrl) internalUrl.searchParams.set("avatar", user.avatarUrl);
  if (dev.ok) internalUrl.searchParams.set("dev", "1");

  return stub.fetch(internalUrl.toString(), {
    headers: { upgrade: "websocket" },
  });
});

// Secret /dev testing endpoints — strictly return 404 when unauthorized!
app.get("/api/dev/me", async (c) => {
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!dev.ok) return c.notFound();
  return c.json({ ok: true, actorId: dev.actorId });
});

app.post("/api/dev/sandbox", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!dev.ok) return c.notFound();

  const body = await c.req.json().catch(() => null);
  const parsed = DevSandboxCreateSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid sandbox options." }, 400);
  }

  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  const user = playerId ? await getSessionUserById(c.env.DB, playerId) : null;
  const hostId = user?.id ?? dev.actorId ?? "dev_host";
  const hostName = user?.handle ?? "DevTester";
  const code = generateRoomCode();
  const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(code));

  const initRes = await stub.fetch("https://internal/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code,
      hostId,
      hostName,
      hostAvatarUrl: user?.avatarUrl ?? null,
      isDevSandbox: true,
      fastTimers: parsed.data.fastTimers,
      includeHostSeat: parsed.data.includeSelf,
      initialBots: parsed.data.bots,
      config: {
        gameId: "monopoly",
        isPrivate: true,
        maxPlayers:
          parsed.data.mode === "showdown"
            ? 3
            : parsed.data.mode === "team2v2"
              ? 4
              : parsed.data.mode === "mobius"
                ? Math.min(8, Math.max(4, (parsed.data.includeSelf ? 1 : 0) + parsed.data.bots.length))
                : Math.min(5, Math.max(2, (parsed.data.includeSelf ? 1 : 0) + parsed.data.bots.length)),
        mode: parsed.data.mode,
        boardEdition: parsed.data.boardEdition,
        rerollChargesEnabled: parsed.data.rerollChargesEnabled,
        rentTaxMode: parsed.data.rentTaxMode,
        requireFullSetToBuild: parsed.data.requireFullSetToBuild,
        setCompletionBonusEnabled: parsed.data.setCompletionBonusEnabled,
      },
    }),
  });
  if (!initRes.ok) return c.json({ error: "Failed to create sandbox room." }, 500);
  return c.json({ code, joinUrl: `/games/monopoly/play/${code}` }, 201);
});

// Secret Möbius Citadel telemetry inspection & export — strictly return 404 when unauthorized!
app.get("/api/dev/telemetry", async (c) => {
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!dev.ok) return c.notFound();
  try {
    const rows = await c.env.DB.prepare(
      `SELECT id, room_code, is_sandbox, player_count, rounds, duration_ms, winner_name, summary_json, rules_json, created_at_ms
       FROM mobius_telemetry
       ORDER BY created_at_ms DESC
       LIMIT 100`,
    ).all<{
      id: string;
      room_code: string;
      is_sandbox: number;
      player_count: number;
      rounds: number;
      duration_ms: number;
      winner_name: string | null;
      summary_json: string;
      rules_json: string;
      created_at_ms: number;
    }>();
    const items = (rows.results ?? []).map((r) => ({
      id: r.id,
      roomCode: r.room_code,
      isSandbox: Boolean(r.is_sandbox),
      playerCount: Number(r.player_count),
      rounds: Number(r.rounds),
      durationMs: Number(r.duration_ms),
      winnerName: r.winner_name,
      summary: JSON.parse(r.summary_json || "{}"),
      rules: JSON.parse(r.rules_json || "{}"),
      createdAtMs: Number(r.created_at_ms),
    }));
    return c.json({ items });
  } catch {
    return c.json({ items: [], migrationRequired: true });
  }
});

app.get("/api/dev/telemetry/:id/export", async (c) => {
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!dev.ok) return c.notFound();
  const id = c.req.param("id").trim();
  if (!id || id.length > 100) return c.notFound();
  try {
    const row = await c.env.DB.prepare(
      `SELECT id, room_code, is_sandbox, player_count, rounds, duration_ms, winner_name, summary_json, rules_json, events_json, created_at_ms
       FROM mobius_telemetry WHERE id = ?1`,
    )
      .bind(id)
      .first<{
        id: string;
        room_code: string;
        is_sandbox: number;
        player_count: number;
        rounds: number;
        duration_ms: number;
        winner_name: string | null;
        summary_json: string;
        rules_json: string;
        events_json: string;
        created_at_ms: number;
      }>();
    if (!row) return c.notFound();
    const payload = {
      id: row.id,
      roomCode: row.room_code,
      isSandbox: Boolean(row.is_sandbox),
      playerCount: Number(row.player_count),
      rounds: Number(row.rounds),
      durationMs: Number(row.duration_ms),
      winnerName: row.winner_name,
      createdAtMs: Number(row.created_at_ms),
      summary: JSON.parse(row.summary_json || "{}"),
      rules: JSON.parse(row.rules_json || "{}"),
      events: JSON.parse(row.events_json || "[]"),
    };
    const safeName = row.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="mobius-telemetry-${safeName}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return c.json({ error: "Telemetry table unavailable." }, 500);
  }
});

app.delete("/api/dev/telemetry/:id", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const dev = await isDevAuthorized(c.req.raw, c.env);
  if (!dev.ok) return c.notFound();
  const id = c.req.param("id").trim();
  if (!id || id.length > 100) return c.notFound();
  try {
    const res = await c.env.DB.prepare(`DELETE FROM mobius_telemetry WHERE id = ?1`).bind(id).run();
    if (!res.meta?.changes) return c.notFound();
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "Telemetry table unavailable." }, 500);
  }
});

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

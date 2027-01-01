import { Hono } from "hono";
import { z } from "zod";
import { RoomCodeSchema } from "@gamermon/shared";
import { getAuthenticatedPlayerId, isSameOriginMutation } from "../auth/routes.js";
import { getSessionUserById } from "../auth/store.js";
import type { Env } from "../index.js";
import {
  dismissRoomInvite,
  getFriendsOverview,
  removeFriendOrCancel,
  respondFriendRequest,
  searchPlayersByHandle,
  sendFriendRequest,
  sendRoomInvite,
} from "./store.js";

const RequestFriendSchema = z.object({ targetId: z.string().min(1).max(64) });
const RespondFriendSchema = z.object({ userId: z.string().min(1).max(64), accept: z.boolean() });
const InviteFriendSchema = z.object({
  toPlayerId: z.string().min(1).max(64),
  roomCode: RoomCodeSchema,
});

export const friendRoutes = new Hono<{ Bindings: Env }>();

friendRoutes.get("/", async (c) => {
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user) return c.json({ error: "Session expired." }, 401);
  if (user.provider !== "discord") {
    return c.json({
      requiresAccount: true,
      friends: [],
      incoming: [],
      outgoing: [],
      invites: [],
    });
  }
  const overview = await getFriendsOverview(c.env.DB, user.id);
  return c.json({ requiresAccount: false, ...overview });
});

friendRoutes.get("/search", async (c) => {
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user) return c.json({ error: "Session expired." }, 401);
  if (user.provider !== "discord") {
    return c.json({ error: "Sign in with Discord to search and add friends." }, 403);
  }
  const q = c.req.query("q") ?? "";
  const results = await searchPlayersByHandle(c.env.DB, user.id, q);
  return c.json({ results });
});

friendRoutes.post("/request", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user || user.provider !== "discord") {
    return c.json({ error: "Sign in with Discord to add friends." }, 403);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = RequestFriendSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid player ID." }, 400);
  const res = await sendFriendRequest(c.env.DB, user.id, parsed.data.targetId);
  if (!res.ok) return c.json({ error: res.error }, 400);
  return c.json(res);
});

friendRoutes.post("/respond", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user || user.provider !== "discord") {
    return c.json({ error: "Sign in with Discord to manage friend requests." }, 403);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = RespondFriendSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid request." }, 400);
  const res = await respondFriendRequest(c.env.DB, user.id, parsed.data.userId, parsed.data.accept);
  if (!res.ok) return c.json({ error: res.error }, 400);
  return c.json({ ok: true });
});

friendRoutes.post("/invite", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user || user.provider !== "discord") {
    return c.json({ error: "Sign in with Discord to invite friends." }, 403);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = InviteFriendSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid invite." }, 400);

  // Verify the room exists, isn't ended/sandbox, and the sender is actually in it.
  const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(parsed.data.roomCode));
  const infoRes = await stub.fetch("https://internal/info");
  if (!infoRes.ok) return c.json({ error: "Room not found." }, 404);
  const info = (await infoRes.json()) as {
    room: {
      status: string;
      isDevSandbox: boolean;
      hostId: string;
      seats: Array<{ id: string }>;
      spectators?: Array<{ id: string }>;
    };
  };
  if (info.room.isDevSandbox) return c.json({ error: "Room not found." }, 404);
  if (info.room.status === "ended") return c.json({ error: "That room is already closed." }, 400);
  const inRoom =
    info.room.hostId === user.id ||
    info.room.seats.some((s) => s.id === user.id) ||
    Boolean(info.room.spectators?.some((s) => s.id === user.id));
  if (!inRoom) return c.json({ error: "Join the room before inviting friends." }, 403);

  const res = await sendRoomInvite(c.env.DB, user.id, parsed.data.toPlayerId, parsed.data.roomCode);
  if (!res.ok) return c.json({ error: res.error }, 400);
  return c.json({ ok: true });
});

friendRoutes.delete("/invites/:id", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  await dismissRoomInvite(c.env.DB, playerId, c.req.param("id"));
  return c.json({ ok: true });
});

friendRoutes.delete("/:userId", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  if (!playerId) return c.json({ error: "Not authenticated." }, 401);
  const user = await getSessionUserById(c.env.DB, playerId);
  if (!user || user.provider !== "discord") {
    return c.json({ error: "Sign in with Discord to manage friends." }, 403);
  }
  await removeFriendOrCancel(c.env.DB, user.id, c.req.param("userId"));
  return c.json({ ok: true });
});

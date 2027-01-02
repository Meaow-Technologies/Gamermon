/**
 * D1-backed Friend System & Room Invites.
 * Uses canonical ordering (user_a < user_b) so duplicate/mirror friendship rows are impossible.
 */

export interface FriendUserSummary {
  id: string;
  handle: string;
  avatarUrl: string | null;
  provider: "guest" | "discord";
  sinceMs?: number;
}

export interface RoomInviteSummary {
  id: string;
  roomCode: string;
  fromPlayerId: string;
  fromHandle: string;
  fromAvatarUrl: string | null;
  createdAtMs: number;
}

export interface FriendsOverview {
  friends: FriendUserSummary[];
  incoming: FriendUserSummary[];
  outgoing: FriendUserSummary[];
  invites: RoomInviteSummary[];
}

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

const INVITE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export async function getFriendsOverview(
  db: D1Database,
  playerId: string,
  nowMs = Date.now(),
): Promise<FriendsOverview> {
  const minCreated = nowMs - INVITE_TTL_MS;
  const [rows, invRows] = await db.batch([
    db
      .prepare(
        `SELECT f.user_a, f.user_b, f.requested_by, f.status, f.updated_at_ms,
                p.id AS other_id, p.handle, p.avatar_url, p.provider
           FROM friendships f
           JOIN players p ON p.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
          WHERE f.user_a = ?1 OR f.user_b = ?1
          ORDER BY f.updated_at_ms DESC`,
      )
      .bind(playerId),
    db
      .prepare(
        `SELECT i.id, i.room_code, i.from_player_id, i.created_at_ms,
                p.handle AS from_handle, p.avatar_url AS from_avatar_url
           FROM room_invites i
           JOIN players p ON p.id = i.from_player_id
          WHERE i.to_player_id = ?1 AND i.created_at_ms >= ?2
          ORDER BY i.created_at_ms DESC
          LIMIT 20`,
      )
      .bind(playerId, minCreated),
  ]);

  const friends: FriendUserSummary[] = [];
  const incoming: FriendUserSummary[] = [];
  const outgoing: FriendUserSummary[] = [];

  for (const r of (rows?.results ?? []) as Array<{
    user_a: string;
    user_b: string;
    requested_by: string;
    status: "pending" | "accepted";
    updated_at_ms: number;
    other_id: string;
    handle: string;
    avatar_url: string | null;
    provider: "guest" | "discord";
  }>) {
    const summary: FriendUserSummary = {
      id: r.other_id,
      handle: r.handle,
      avatarUrl: r.avatar_url,
      provider: r.provider,
      sinceMs: r.updated_at_ms,
    };
    if (r.status === "accepted") friends.push(summary);
    else if (r.requested_by === playerId) outgoing.push(summary);
    else incoming.push(summary);
  }

  const invites: RoomInviteSummary[] = (
    (invRows?.results ?? []) as Array<{
      id: string;
      room_code: string;
      from_player_id: string;
      created_at_ms: number;
      from_handle: string;
      from_avatar_url: string | null;
    }>
  ).map((r) => ({
    id: r.id,
    roomCode: r.room_code,
    fromPlayerId: r.from_player_id,
    fromHandle: r.from_handle,
    fromAvatarUrl: r.from_avatar_url,
    createdAtMs: r.created_at_ms,
  }));

  return { friends, incoming, outgoing, invites };
}

export async function searchPlayersByHandle(
  db: D1Database,
  viewerId: string,
  query: string,
): Promise<Array<FriendUserSummary & { relation: "none" | "friend" | "incoming" | "outgoing" }>> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[%_\\]/g, "")}%`;
  const rows = await db
    .prepare(
      `SELECT p.id, p.handle, p.avatar_url, p.provider,
              f.status, f.requested_by
         FROM players p
         LEFT JOIN friendships f
           ON f.user_a = CASE WHEN ?1 < p.id THEN ?1 ELSE p.id END
          AND f.user_b = CASE WHEN ?1 < p.id THEN p.id ELSE ?1 END
        WHERE p.provider = 'discord'
          AND p.id != ?1
          AND LOWER(p.handle) LIKE LOWER(?2)
        ORDER BY p.handle ASC
        LIMIT 10`,
    )
    .bind(viewerId, pattern)
    .all<{
      id: string;
      handle: string;
      avatar_url: string | null;
      provider: "guest" | "discord";
      status: "pending" | "accepted" | null;
      requested_by: string | null;
    }>();

  return (rows.results ?? []).map((r) => ({
    id: r.id,
    handle: r.handle,
    avatarUrl: r.avatar_url,
    provider: r.provider,
    relation:
      r.status === "accepted"
        ? "friend"
        : r.status === "pending"
          ? r.requested_by === viewerId
            ? "outgoing"
            : "incoming"
          : "none",
  }));
}

export async function sendFriendRequest(
  db: D1Database,
  fromId: string,
  targetId: string,
  nowMs = Date.now(),
): Promise<{ ok: true; status: "pending" | "accepted" } | { ok: false; error: string }> {
  if (fromId === targetId) return { ok: false, error: "You can't add yourself." };

  const target = await db
    .prepare(`SELECT id, provider FROM players WHERE id = ?1`)
    .bind(targetId)
    .first<{ id: string; provider: string }>();
  if (!target || target.provider !== "discord") {
    return { ok: false, error: "Player not found or not using a Discord account." };
  }

  const [a, b] = canonicalPair(fromId, targetId);
  const existing = await db
    .prepare(`SELECT status, requested_by FROM friendships WHERE user_a = ?1 AND user_b = ?2`)
    .bind(a, b)
    .first<{ status: "pending" | "accepted"; requested_by: string }>();

  if (existing) {
    if (existing.status === "accepted") return { ok: false, error: "Already friends." };
    if (existing.requested_by === fromId) return { ok: false, error: "Request already sent." };
    // Mirror pending request exists — auto-accept!
    await db
      .prepare(`UPDATE friendships SET status = 'accepted', updated_at_ms = ?3 WHERE user_a = ?1 AND user_b = ?2`)
      .bind(a, b, nowMs)
      .run();
    return { ok: true, status: "accepted" };
  }

  try {
    await db
      .prepare(
        `INSERT INTO friendships (user_a, user_b, requested_by, status, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, ?3, 'pending', ?4, ?4)`,
      )
      .bind(a, b, fromId, nowMs)
      .run();
    return { ok: true, status: "pending" };
  } catch (err) {
    // Handle concurrent mutual request race cleanly (auto-accept if the other side inserted first).
    const msg = err instanceof Error ? err.message : "";
    if (!msg.toLowerCase().includes("unique")) throw err;
    const raced = await db
      .prepare(`SELECT status, requested_by FROM friendships WHERE user_a = ?1 AND user_b = ?2`)
      .bind(a, b)
      .first<{ status: "pending" | "accepted"; requested_by: string }>();
    if (!raced) return { ok: false, error: "Could not send request. Please try again." };
    if (raced.status === "accepted") return { ok: false, error: "Already friends." };
    if (raced.requested_by === fromId) return { ok: false, error: "Request already sent." };
    await db
      .prepare(`UPDATE friendships SET status = 'accepted', updated_at_ms = ?3 WHERE user_a = ?1 AND user_b = ?2`)
      .bind(a, b, nowMs)
      .run();
    return { ok: true, status: "accepted" };
  }
}

export async function respondFriendRequest(
  db: D1Database,
  viewerId: string,
  otherId: string,
  accept: boolean,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [a, b] = canonicalPair(viewerId, otherId);
  const existing = await db
    .prepare(`SELECT status, requested_by FROM friendships WHERE user_a = ?1 AND user_b = ?2`)
    .bind(a, b)
    .first<{ status: "pending" | "accepted"; requested_by: string }>();

  if (!existing || existing.status !== "pending") {
    return { ok: false, error: "No pending request found." };
  }
  if (existing.requested_by === viewerId) {
    return { ok: false, error: "You cannot accept your own request." };
  }

  if (accept) {
    await db
      .prepare(`UPDATE friendships SET status = 'accepted', updated_at_ms = ?3 WHERE user_a = ?1 AND user_b = ?2`)
      .bind(a, b, nowMs)
      .run();
  } else {
    await db.prepare(`DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2`).bind(a, b).run();
  }
  return { ok: true };
}

export async function removeFriendOrCancel(
  db: D1Database,
  viewerId: string,
  otherId: string,
): Promise<void> {
  const [a, b] = canonicalPair(viewerId, otherId);
  await db.prepare(`DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2`).bind(a, b).run();
}

export async function sendRoomInvite(
  db: D1Database,
  fromId: string,
  toId: string,
  roomCode: string,
  nowMs = Date.now(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [a, b] = canonicalPair(fromId, toId);
  const f = await db
    .prepare(`SELECT status FROM friendships WHERE user_a = ?1 AND user_b = ?2`)
    .bind(a, b)
    .first<{ status: string }>();
  if (!f || f.status !== "accepted") {
    return { ok: false, error: "You can only invite accepted friends." };
  }

  const id = `inv_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db
    .prepare(
      `INSERT INTO room_invites (id, room_code, from_player_id, to_player_id, created_at_ms)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(room_code, to_player_id) DO UPDATE SET
         from_player_id = excluded.from_player_id,
         created_at_ms = excluded.created_at_ms`,
    )
    .bind(id, roomCode.toUpperCase(), fromId, toId, nowMs)
    .run();
  return { ok: true };
}

export async function dismissRoomInvite(
  db: D1Database,
  viewerId: string,
  inviteId: string,
): Promise<void> {
  await db
    .prepare(`DELETE FROM room_invites WHERE id = ?1 AND to_player_id = ?2`)
    .bind(inviteId, viewerId)
    .run();
}

import { computeLevelFromXp, type SessionUser } from "@gamermon/shared";
import { randomTokenHex } from "./crypto.js";

export interface PlayerRow {
  id: string;
  handle: string;
  provider: "guest" | "discord";
  discord_id: string | null;
  avatar_url: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}

/** Loads a player + their amalgamated Global Gamermon XP across ALL games + achievements. */
export async function getSessionUserById(db: D1Database, playerId: string): Promise<SessionUser | null> {
  const player = await db
    .prepare(
      `SELECT id, handle, provider, discord_id, avatar_url, created_at_ms, updated_at_ms
       FROM players WHERE id = ?1`,
    )
    .bind(playerId)
    .first<PlayerRow>();
  if (!player) return null;

  const gameXpRow = await db
    .prepare(`SELECT COALESCE(SUM(xp), 0) AS total_xp FROM player_game_stats WHERE player_id = ?1`)
    .bind(playerId)
    .first<{ total_xp: number }>();

  const achXpRow = await db
    .prepare(`SELECT COALESCE(SUM(bonus_xp), 0) AS total_bonus FROM achievements WHERE player_id = ?1`)
    .bind(playerId)
    .first<{ total_bonus: number }>();

  const globalXp = Number(gameXpRow?.total_xp ?? 0) + Number(achXpRow?.total_bonus ?? 0);
  const { level } = computeLevelFromXp(globalXp);

  return {
    id: player.id,
    handle: player.handle,
    provider: player.provider,
    avatarUrl: player.avatar_url,
    globalXp,
    level,
  };
}

export async function createGuestPlayer(db: D1Database, nickname: string): Promise<SessionUser> {
  const now = Date.now();
  const id = `gst_${randomTokenHex(12)}`;
  await db
    .prepare(
      `INSERT INTO players (id, handle, provider, discord_id, avatar_url, created_at_ms, updated_at_ms)
       VALUES (?1, ?2, 'guest', NULL, NULL, ?3, ?3)`,
    )
    .bind(id, nickname, now)
    .run();

  return {
    id,
    handle: nickname,
    provider: "guest",
    avatarUrl: null,
    globalXp: 0,
    level: 1,
  };
}

export async function updateGuestNickname(
  db: D1Database,
  playerId: string,
  nickname: string,
): Promise<SessionUser | null> {
  const now = Date.now();
  const updated = await db
    .prepare(`UPDATE players SET handle = ?1, updated_at_ms = ?2 WHERE id = ?3 AND provider = 'guest'`)
    .bind(nickname, now, playerId)
    .run();
  if (!updated.meta.changes) return null;
  return getSessionUserById(db, playerId);
}

/**
 * Links or creates a Discord-authenticated player.
 * If the caller currently holds a guest session and the Discord ID has no account yet,
 * upgrades that exact guest row in place so zero XP, matches, or achievements are lost.
 */
export async function upsertDiscordPlayer(
  db: D1Database,
  discord: { id: string; handle: string; avatarUrl: string | null },
  existingGuestId: string | null,
): Promise<SessionUser> {
  const now = Date.now();
  const existing = await db
    .prepare(`SELECT id FROM players WHERE discord_id = ?1`)
    .bind(discord.id)
    .first<{ id: string }>();

  if (existing) {
    await db
      .prepare(
        `UPDATE players SET handle = ?1, avatar_url = ?2, updated_at_ms = ?3 WHERE id = ?4`,
      )
      .bind(discord.handle, discord.avatarUrl, now, existing.id)
      .run();
    return (await getSessionUserById(db, existing.id))!;
  }

  if (existingGuestId) {
    const upgraded = await db
      .prepare(
        `UPDATE players
         SET handle = ?1, provider = 'discord', discord_id = ?2, avatar_url = ?3, updated_at_ms = ?4
         WHERE id = ?5 AND provider = 'guest' AND discord_id IS NULL`,
      )
      .bind(discord.handle, discord.id, discord.avatarUrl, now, existingGuestId)
      .run();
    if (upgraded.meta.changes) {
      return (await getSessionUserById(db, existingGuestId))!;
    }
  }

  const newId = `dsc_${randomTokenHex(12)}`;
  await db
    .prepare(
      `INSERT INTO players (id, handle, provider, discord_id, avatar_url, created_at_ms, updated_at_ms)
       VALUES (?1, ?2, 'discord', ?3, ?4, ?5, ?5)`,
    )
    .bind(newId, discord.handle, discord.id, discord.avatarUrl, now)
    .run();

  return (await getSessionUserById(db, newId))!;
}

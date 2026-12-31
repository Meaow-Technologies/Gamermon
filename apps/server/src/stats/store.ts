import { computeLevelFromXp, GAME_REGISTRY, type GameId } from "@gamermon/shared";
import type { MatchSummary } from "../games/adapter.js";
import {
  emptyMonopolyStats,
  evaluateMonopolyAchievements,
  mergeMonopolyStats,
  MONOPOLY_ACHIEVEMENTS,
  type MonopolyLifetimeStats,
  type MonopolyMatchDelta,
} from "./achievements.js";

/**
 * Idempotently persists a completed human Monopoly match into D1.
 * Guarded by `INSERT OR IGNORE` on `matches.id` so retries/alarms never double-award XP.
 * Bots never receive XP, stats, or achievements.
 */
export async function finalizeMonopolyMatch(
  db: D1Database,
  matchId: string,
  roomCode: string,
  summary: MatchSummary,
  deltasByPlayer: Record<string, MonopolyMatchDelta>,
  startedAtMs: number,
  endedAtMs: number,
): Promise<boolean> {
  // Atomic idempotency guard: if this matchId already exists, bail out cleanly.
  const insertMatch = await db
    .prepare(
      `INSERT OR IGNORE INTO matches (id, room_code, game_id, mode, started_at_ms, ended_at_ms, duration_ms, summary_json)
       VALUES (?1, ?2, 'monopoly', ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(
      matchId,
      roomCode,
      summary.mode,
      startedAtMs,
      endedAtMs,
      Math.max(0, Math.round(summary.durationMs)),
      JSON.stringify({ winner: summary.participants[0]?.displayName ?? null }),
    )
    .run();

  if (!insertMatch.meta.changes) {
    return false;
  }

  // Insert all participants (bots recorded with player_id = NULL, xp_earned = 0)
  for (const part of summary.participants) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO match_participants (match_id, player_id, display_name, is_bot, placement, net_worth, xp_earned)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(
        matchId,
        part.isBot ? null : part.playerId,
        part.displayName,
        part.isBot ? 1 : 0,
        part.placement,
        part.netWorth,
        part.isBot ? 0 : part.xpEarned,
      )
      .run();

    if (part.isBot || !part.playerId) continue;

    // Ensure player row exists before updating stats
    const exists = await db
      .prepare(`SELECT id FROM players WHERE id = ?1`)
      .bind(part.playerId)
      .first<{ id: string }>();
    if (!exists) continue;

    const existingStats = await db
      .prepare(
        `SELECT xp, games_played, wins, current_streak, best_streak, stats_json
         FROM player_game_stats WHERE player_id = ?1 AND game_id = 'monopoly'`,
      )
      .bind(part.playerId)
      .first<{
        xp: number;
        games_played: number;
        wins: number;
        current_streak: number;
        best_streak: number;
        stats_json: string;
      }>();

    const won = part.placement === 1;
    const prevParsed = existingStats
      ? (JSON.parse(existingStats.stats_json || "{}") as Partial<MonopolyLifetimeStats>)
      : emptyMonopolyStats();
    const delta = deltasByPlayer[part.playerId] ?? {
      won,
      mode: summary.mode,
      netWorth: part.netWorth ?? 0,
      rentCollected: 0,
      auctionsWon: 0,
      buildingsBuilt: 0,
      setBonusesEarned: 0,
      mysteryCardsDrawn: 0,
      casinoBets: 0,
      casinoWins: 0,
      casinoJackpots: 0,
      rerollsUsed: 0,
    };

    const gamesPlayed = (existingStats?.games_played ?? 0) + 1;
    const wins = (existingStats?.wins ?? 0) + (won ? 1 : 0);
    const currentStreak = won ? (existingStats?.current_streak ?? 0) + 1 : 0;
    const bestStreak = Math.max(existingStats?.best_streak ?? 0, currentStreak);
    const xp = (existingStats?.xp ?? 0) + part.xpEarned;
    const mergedStats = mergeMonopolyStats(prevParsed, { ...delta, won, netWorth: part.netWorth ?? delta.netWorth });

    await db
      .prepare(
        `INSERT INTO player_game_stats (player_id, game_id, xp, games_played, wins, current_streak, best_streak, stats_json, updated_at_ms)
         VALUES (?1, 'monopoly', ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(player_id, game_id) DO UPDATE SET
           xp = excluded.xp,
           games_played = excluded.games_played,
           wins = excluded.wins,
           current_streak = excluded.current_streak,
           best_streak = excluded.best_streak,
           stats_json = excluded.stats_json,
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(
        part.playerId,
        xp,
        gamesPlayed,
        wins,
        currentStreak,
        bestStreak,
        JSON.stringify(mergedStats),
        endedAtMs,
      )
      .run();

    // Evaluate and unlock new Monopoly achievements
    const achRows = await db
      .prepare(`SELECT achievement_id FROM achievements WHERE player_id = ?1 AND game_id = 'monopoly'`)
      .bind(part.playerId)
      .all<{ achievement_id: string }>();
    const unlockedSet = new Set((achRows.results ?? []).map((r) => r.achievement_id));
    const newlyUnlocked = evaluateMonopolyAchievements(
      { gamesPlayed, wins, bestStreak, stats: mergedStats },
      unlockedSet,
    );
    for (const ach of newlyUnlocked) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO achievements (player_id, game_id, achievement_id, bonus_xp, unlocked_at_ms)
           VALUES (?1, 'monopoly', ?2, ?3, ?4)`,
        )
        .bind(part.playerId, ach.id, ach.bonusXp, endedAtMs)
        .run();
    }
  }

  return true;
}

export async function getFullPlayerProfile(db: D1Database, playerId: string) {
  const player = await db
    .prepare(`SELECT id, handle, provider, avatar_url, created_at_ms FROM players WHERE id = ?1`)
    .bind(playerId)
    .first<{ id: string; handle: string; provider: "guest" | "discord"; avatar_url: string | null; created_at_ms: number }>();
  if (!player) return null;

  const gameStatsRows = await db
    .prepare(
      `SELECT game_id, xp, games_played, wins, current_streak, best_streak, stats_json
       FROM player_game_stats WHERE player_id = ?1`,
    )
    .bind(playerId)
    .all<{
      game_id: GameId;
      xp: number;
      games_played: number;
      wins: number;
      current_streak: number;
      best_streak: number;
      stats_json: string;
    }>();

  const achRows = await db
    .prepare(
      `SELECT game_id, achievement_id, bonus_xp, unlocked_at_ms
       FROM achievements WHERE player_id = ?1`,
    )
    .bind(playerId)
    .all<{ game_id: GameId; achievement_id: string; bonus_xp: number; unlocked_at_ms: number }>();

  const recentRows = await db
    .prepare(
      `SELECT m.id, m.room_code, m.game_id, m.mode, m.ended_at_ms, mp.placement, mp.net_worth, mp.xp_earned
       FROM match_participants mp
       JOIN matches m ON m.id = mp.match_id
       WHERE mp.player_id = ?1
       ORDER BY m.ended_at_ms DESC
       LIMIT 15`,
    )
    .bind(playerId)
    .all<{
      id: string;
      room_code: string;
      game_id: GameId;
      mode: string;
      ended_at_ms: number;
      placement: number;
      net_worth: number | null;
      xp_earned: number;
    }>();

  const byGame = new Map((gameStatsRows.results ?? []).map((r) => [r.game_id, r]));
  const achMap = new Map(
    (achRows.results ?? []).map((r) => [`${r.game_id}:${r.achievement_id}`, r.unlocked_at_ms]),
  );

  const bonusXpTotal = (achRows.results ?? []).reduce((sum, r) => sum + Number(r.bonus_xp ?? 0), 0);
  const gameXpTotal = (gameStatsRows.results ?? []).reduce((sum, r) => sum + Number(r.xp ?? 0), 0);
  const globalXp = gameXpTotal + bonusXpTotal;
  const levelInfo = computeLevelFromXp(globalXp);

  const gamesBreakdown = GAME_REGISTRY.map((g) => {
    const row = byGame.get(g.id);
    const achBonus = (achRows.results ?? [])
      .filter((a) => a.game_id === g.id)
      .reduce((sum, a) => sum + Number(a.bonus_xp ?? 0), 0);
    return {
      gameId: g.id,
      name: g.name,
      xp: Number(row?.xp ?? 0) + achBonus,
      gamesPlayed: Number(row?.games_played ?? 0),
      wins: Number(row?.wins ?? 0),
      currentStreak: Number(row?.current_streak ?? 0),
      bestStreak: Number(row?.best_streak ?? 0),
    };
  });

  const monoRow = byGame.get("monopoly");
  const monoStats: MonopolyLifetimeStats = monoRow
    ? { ...emptyMonopolyStats(), ...(JSON.parse(monoRow.stats_json || "{}") as Partial<MonopolyLifetimeStats>) }
    : emptyMonopolyStats();

  return {
    player: {
      id: player.id,
      handle: player.handle,
      provider: player.provider,
      avatarUrl: player.avatar_url,
      createdAtMs: player.created_at_ms,
    },
    globalXp,
    ...levelInfo,
    totalGamesPlayed: gamesBreakdown.reduce((sum, g) => sum + g.gamesPlayed, 0),
    totalWins: gamesBreakdown.reduce((sum, g) => sum + g.wins, 0),
    gamesBreakdown,
    monopoly: {
      gamesPlayed: Number(monoRow?.games_played ?? 0),
      wins: Number(monoRow?.wins ?? 0),
      currentStreak: Number(monoRow?.current_streak ?? 0),
      bestStreak: Number(monoRow?.best_streak ?? 0),
      stats: monoStats,
      achievements: MONOPOLY_ACHIEVEMENTS.map((a) => ({
        ...a,
        unlockedAtMs: achMap.get(`monopoly:${a.id}`) ?? null,
      })),
    },
    recentMatches: recentRows.results ?? [],
  };
}

export async function getLeaderboardEntries(
  db: D1Database,
  scope: "global" | "monopoly",
  sort: "xp" | "wins" | "net_worth",
) {
  if (scope === "global") {
    const rows = await db
      .prepare(
        `SELECT p.handle, p.provider,
                COALESCE((SELECT SUM(xp) FROM player_game_stats WHERE player_id = p.id), 0) +
                COALESCE((SELECT SUM(bonus_xp) FROM achievements WHERE player_id = p.id), 0) AS global_xp,
                COALESCE((SELECT SUM(games_played) FROM player_game_stats WHERE player_id = p.id), 0) AS games_played,
                COALESCE((SELECT SUM(wins) FROM player_game_stats WHERE player_id = p.id), 0) AS wins
         FROM players p
         WHERE games_played > 0 OR global_xp > 0
         ORDER BY global_xp DESC, wins DESC
         LIMIT 50`,
      )
      .all<{ handle: string; provider: string; global_xp: number; games_played: number; wins: number }>();

    return (rows.results ?? []).map((r, i) => ({
      rank: i + 1,
      handle: r.handle,
      provider: r.provider,
      xp: Number(r.global_xp),
      level: computeLevelFromXp(Number(r.global_xp)).level,
      gamesPlayed: Number(r.games_played),
      wins: Number(r.wins),
      highestNetWorth: null as number | null,
    }));
  }

  const rows = await db
    .prepare(
      `SELECT p.handle, p.provider, s.xp, s.games_played, s.wins, s.stats_json
       FROM player_game_stats s
       JOIN players p ON p.id = s.player_id
       WHERE s.game_id = 'monopoly'
       ORDER BY ${sort === "wins" ? "s.wins DESC, s.xp DESC" : "s.xp DESC, s.wins DESC"}
       LIMIT 50`,
    )
    .all<{
      handle: string;
      provider: string;
      xp: number;
      games_played: number;
      wins: number;
      stats_json: string;
    }>();

  const mapped = (rows.results ?? []).map((r) => {
    const parsed = JSON.parse(r.stats_json || "{}") as Partial<MonopolyLifetimeStats>;
    return {
      handle: r.handle,
      provider: r.provider,
      xp: Number(r.xp),
      level: computeLevelFromXp(Number(r.xp)).level,
      gamesPlayed: Number(r.games_played),
      wins: Number(r.wins),
      highestNetWorth: Number(parsed.highestNetWorth ?? 0),
    };
  });

  if (sort === "net_worth") {
    mapped.sort((a, b) => (b.highestNetWorth ?? 0) - (a.highestNetWorth ?? 0));
  }

  return mapped.map((entry, idx) => ({ rank: idx + 1, ...entry }));
}

import {
  computeLevelFromXp,
  GAME_REGISTRY,
  type GameId,
  type MatchEndPlayerReport,
  type MatchEndReport,
  type MatchEndXpLine,
} from "@gamermon/shared";
import type { MatchSummary } from "../games/adapter.js";
import {
  computeAlmostThereAchievements,
  emptyMonopolyStats,
  evaluateMonopolyAchievements,
  mergeMonopolyStats,
  MONOPOLY_ACHIEVEMENTS,
  type MonopolyLifetimeStats,
  type MonopolyMatchDelta,
} from "./achievements.js";

export function buildMatchXpBreakdown(
  placement: number,
  delta: MonopolyMatchDelta,
): { total: number; lines: MatchEndXpLine[] } {
  const lines: MatchEndXpLine[] = [{ label: "Match finished", amount: 60 }];
  const placeBonus = placement === 1 ? 120 : placement === 2 ? 50 : placement === 3 ? 25 : 0;
  if (placeBonus > 0) lines.push({ label: placement === 1 ? "Victory bonus" : `Place #${placement} bonus`, amount: placeBonus });
  const rentXp = Math.min(60, Math.floor(delta.rentCollected / 200));
  if (rentXp > 0) lines.push({ label: "Rent collected", amount: rentXp });
  const buildXp = Math.min(50, delta.buildingsBuilt * 10);
  if (buildXp > 0) lines.push({ label: "Buildings built", amount: buildXp });
  const bonusPlayXp = Math.min(40, delta.setBonusesEarned * 15 + delta.auctionsWon * 5 + delta.casinoWins * 10);
  if (bonusPlayXp > 0) lines.push({ label: "Auctions, sets & casino", amount: bonusPlayXp });
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return { total, lines };
}

/**
 * Idempotently persists a completed human Monopoly match into D1 and returns
 * a rich MatchEndReport for the comprehensive post-match popup.
 */
export async function finalizeMonopolyMatchWithReport(
  db: D1Database,
  matchId: string,
  roomCode: string,
  summary: MatchSummary,
  deltasByPlayer: Record<string, MonopolyMatchDelta>,
  startedAtMs: number,
  endedAtMs: number,
): Promise<{ inserted: boolean; report: MatchEndReport }> {
  const zeroStats = {
    rentCollected: 0,
    buildingsBuilt: 0,
    auctionsWon: 0,
    setBonusesEarned: 0,
    mysteryCardsDrawn: 0,
    casinoBets: 0,
    casinoWins: 0,
    casinoJackpots: 0,
    rerollsUsed: 0,
  };

  const buildAlreadyExistsReport = () => ({
    inserted: false as const,
    report: {
      matchId,
      mode: summary.mode,
      durationMs: Math.max(0, Math.round(summary.durationMs)),
      isSandbox: false,
      participants: summary.participants.map((p) => {
        const won = p.won ?? p.placement === 1;
        const d: MonopolyMatchDelta = (p.playerId && deltasByPlayer[p.playerId])
          ? { ...deltasByPlayer[p.playerId]!, won }
          : {
              won,
              mode: summary.mode,
              netWorth: p.netWorth ?? 0,
              ...zeroStats,
            };
        const xp = p.isBot ? { total: 0, lines: [] } : buildMatchXpBreakdown(p.placement, d);
        return {
          playerId: p.isBot ? null : p.playerId,
          displayName: p.displayName,
          isBot: p.isBot,
          placement: p.placement,
          netWorth: p.netWorth ?? 0,
          xpEarned: xp.total,
          xpBreakdown: xp.lines,
          levelBefore: 1,
          levelAfter: 1,
          globalXpAfter: 0,
          currentLevelXp: 0,
          nextLevelXp: 500,
          stats: {
            rentCollected: d.rentCollected,
            buildingsBuilt: d.buildingsBuilt,
            auctionsWon: d.auctionsWon,
            setBonusesEarned: d.setBonusesEarned,
            mysteryCardsDrawn: d.mysteryCardsDrawn,
            casinoBets: d.casinoBets,
            casinoWins: d.casinoWins,
            casinoJackpots: d.casinoJackpots,
            rerollsUsed: d.rerollsUsed,
          },
          unlockedAchievements: [],
          almostThere: [],
        };
      }),
    },
  });

  // Atomically claim the match row BEFORE running player stat increments so concurrent retries never double-count XP/stats.
  const insertMatchRes = await db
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
  if (!insertMatchRes.meta?.changes) {
    return buildAlreadyExistsReport();
  }

  const statements: D1PreparedStatement[] = [];

  const reportByPlayer = new Map<string, MatchEndPlayerReport>();

  // Batch-read existing stats, global XP totals & achievements for all human participants in parallel.
  const humanParts = summary.participants.filter((p) => !p.isBot && p.playerId);
  const humanIds = humanParts.map((p) => p.playerId!);
  const validPlayers = new Set<string>();
  const statsByPlayer = new Map<
    string,
    {
      player_id: string;
      xp: number;
      games_played: number;
      wins: number;
      current_streak: number;
      best_streak: number;
      stats_json: string;
    }
  >();
  const unlockedByPlayer = new Map<string, Set<string>>();
  const globalXpBeforeByPlayer = new Map<string, number>();

  if (humanIds.length > 0) {
    const placeholders = humanIds.map((_, i) => `?${i + 1}`).join(",");
    const [playerRows, statsRows, achRows, otherXpRows, bonusSumRows] = await Promise.all([
      db
        .prepare(`SELECT id FROM players WHERE id IN (${placeholders})`)
        .bind(...humanIds)
        .all<{ id: string }>(),
      db
        .prepare(
          `SELECT player_id, xp, games_played, wins, current_streak, best_streak, stats_json
           FROM player_game_stats WHERE game_id = 'monopoly' AND player_id IN (${placeholders})`,
        )
        .bind(...humanIds)
        .all<{
          player_id: string;
          xp: number;
          games_played: number;
          wins: number;
          current_streak: number;
          best_streak: number;
          stats_json: string;
        }>(),
      db
        .prepare(
          `SELECT player_id, achievement_id FROM achievements
           WHERE game_id = 'monopoly' AND player_id IN (${placeholders})`,
        )
        .bind(...humanIds)
        .all<{ player_id: string; achievement_id: string }>(),
      db
        .prepare(
          `SELECT player_id, SUM(xp) AS total_xp FROM player_game_stats
           WHERE player_id IN (${placeholders}) GROUP BY player_id`,
        )
        .bind(...humanIds)
        .all<{ player_id: string; total_xp: number }>(),
      db
        .prepare(
          `SELECT player_id, SUM(bonus_xp) AS total_bonus FROM achievements
           WHERE player_id IN (${placeholders}) GROUP BY player_id`,
        )
        .bind(...humanIds)
        .all<{ player_id: string; total_bonus: number }>(),
    ]);

    for (const r of playerRows.results ?? []) validPlayers.add(r.id);
    for (const r of statsRows.results ?? []) statsByPlayer.set(r.player_id, r);
    for (const row of achRows.results ?? []) {
      const set = unlockedByPlayer.get(row.player_id) ?? new Set<string>();
      set.add(row.achievement_id);
      unlockedByPlayer.set(row.player_id, set);
    }
    for (const r of otherXpRows.results ?? []) {
      globalXpBeforeByPlayer.set(r.player_id, Number(r.total_xp ?? 0));
    }
    for (const r of bonusSumRows.results ?? []) {
      globalXpBeforeByPlayer.set(
        r.player_id,
        (globalXpBeforeByPlayer.get(r.player_id) ?? 0) + Number(r.total_bonus ?? 0),
      );
    }
  }

  for (const part of summary.participants) {
    const pid = part.isBot ? null : part.playerId;
    const won = part.won ?? part.placement === 1;
    const delta: MonopolyMatchDelta = (pid && deltasByPlayer[pid])
      ? { ...deltasByPlayer[pid]!, won }
      : {
          won,
          mode: summary.mode,
          netWorth: part.netWorth ?? 0,
          ...zeroStats,
        };
    const matchXp = part.isBot ? { total: 0, lines: [] } : buildMatchXpBreakdown(part.placement, delta);

    // Record participant row with the exact calculated match XP (bots = 0, NULL player_id).
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO match_participants (match_id, player_id, display_name, is_bot, placement, net_worth, xp_earned)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
        )
        .bind(
          matchId,
          pid,
          part.displayName,
          part.isBot ? 1 : 0,
          part.placement,
          part.netWorth,
          part.isBot ? 0 : matchXp.total,
        ),
    );

    if (!pid || !validPlayers.has(pid)) continue;

    const existingStats = statsByPlayer.get(pid);
    const prevParsed = existingStats
      ? (JSON.parse(existingStats.stats_json || "{}") as Partial<MonopolyLifetimeStats>)
      : emptyMonopolyStats();

    const gamesPlayed = (existingStats?.games_played ?? 0) + 1;
    const wins = (existingStats?.wins ?? 0) + (won ? 1 : 0);
    const currentStreak = won ? (existingStats?.current_streak ?? 0) + 1 : 0;
    const bestStreak = Math.max(existingStats?.best_streak ?? 0, currentStreak);
    const xp = (existingStats?.xp ?? 0) + matchXp.total;
    const mergedStats = mergeMonopolyStats(prevParsed, {
      ...delta,
      won,
      netWorth: part.netWorth ?? delta.netWorth,
    });

    statements.push(
      db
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
        .bind(pid, xp, gamesPlayed, wins, currentStreak, bestStreak, JSON.stringify(mergedStats), endedAtMs),
    );

    const alreadyUnlocked = unlockedByPlayer.get(pid) ?? new Set<string>();
    const newlyUnlocked = evaluateMonopolyAchievements(
      { gamesPlayed, wins, bestStreak, stats: mergedStats },
      alreadyUnlocked,
    );
    const achBonusSum = newlyUnlocked.reduce((s, a) => s + a.bonusXp, 0);
    for (const ach of newlyUnlocked) {
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO achievements (player_id, game_id, achievement_id, bonus_xp, unlocked_at_ms)
             VALUES (?1, 'monopoly', ?2, ?3, ?4)`,
          )
          .bind(pid, ach.id, ach.bonusXp, endedAtMs),
      );
    }

    const updatedUnlocked = new Set(alreadyUnlocked);
    for (const ach of newlyUnlocked) updatedUnlocked.add(ach.id);

    const globalXpBefore = globalXpBeforeByPlayer.get(pid) ?? 0;
    const globalXpAfter = globalXpBefore + matchXp.total + achBonusSum;
    const levelBefore = computeLevelFromXp(globalXpBefore).level;
    const afterLevel = computeLevelFromXp(globalXpAfter);
    const xpLines = [...matchXp.lines];
    if (achBonusSum > 0) xpLines.push({ label: `Achievements (${newlyUnlocked.length})`, amount: achBonusSum });

    reportByPlayer.set(pid, {
      playerId: pid,
      displayName: part.displayName,
      isBot: false,
      placement: part.placement,
      netWorth: part.netWorth ?? 0,
      xpEarned: matchXp.total + achBonusSum,
      xpBreakdown: xpLines,
      levelBefore,
      levelAfter: afterLevel.level,
      globalXpAfter,
      currentLevelXp: afterLevel.currentLevelXp,
      nextLevelXp: afterLevel.nextLevelXp,
      stats: {
        rentCollected: delta.rentCollected,
        buildingsBuilt: delta.buildingsBuilt,
        auctionsWon: delta.auctionsWon,
        setBonusesEarned: delta.setBonusesEarned,
        mysteryCardsDrawn: delta.mysteryCardsDrawn,
        casinoBets: delta.casinoBets,
        casinoWins: delta.casinoWins,
        casinoJackpots: delta.casinoJackpots,
        rerollsUsed: delta.rerollsUsed,
      },
      unlockedAchievements: newlyUnlocked.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        bonusXp: a.bonusXp,
      })),
      almostThere: computeAlmostThereAchievements(
        { gamesPlayed, wins, bestStreak, stats: mergedStats },
        updatedUnlocked,
      ),
    });
  }

  // Execute atomically as a single SQLite transaction!
  const results = await db.batch(statements);
  const reportParticipants: MatchEndPlayerReport[] = summary.participants.map((p) => {
    if (!p.isBot && p.playerId && reportByPlayer.has(p.playerId)) {
      return reportByPlayer.get(p.playerId)!;
    }
    return {
      playerId: p.isBot ? null : p.playerId,
      displayName: p.displayName,
      isBot: p.isBot,
      placement: p.placement,
      netWorth: p.netWorth ?? 0,
      xpEarned: 0,
      xpBreakdown: [],
      levelBefore: 1,
      levelAfter: 1,
      globalXpAfter: 0,
      currentLevelXp: 0,
      nextLevelXp: 500,
      stats: { ...zeroStats },
      unlockedAchievements: [],
      almostThere: [],
    };
  });

  return {
    inserted: Boolean(results[0]?.meta.changes),
    report: {
      matchId,
      mode: summary.mode,
      durationMs: Math.max(0, Math.round(summary.durationMs)),
      isSandbox: false,
      participants: reportParticipants,
    },
  };
}

/** Backwards-compatible boolean wrapper for callers/tests that only care about persistence status. */
export async function finalizeMonopolyMatch(
  db: D1Database,
  matchId: string,
  roomCode: string,
  summary: MatchSummary,
  deltasByPlayer: Record<string, MonopolyMatchDelta>,
  startedAtMs: number,
  endedAtMs: number,
): Promise<boolean> {
  const res = await finalizeMonopolyMatchWithReport(db, matchId, roomCode, summary, deltasByPlayer, startedAtMs, endedAtMs);
  return res.inserted;
}

export async function getFullPlayerProfile(db: D1Database, playerId: string) {
  const [player, gameStatsRows, achRows, recentRows] = await Promise.all([
    db
      .prepare(`SELECT id, handle, provider, avatar_url, created_at_ms FROM players WHERE id = ?1`)
      .bind(playerId)
      .first<{
        id: string;
        handle: string;
        provider: "guest" | "discord";
        avatar_url: string | null;
        created_at_ms: number;
      }>(),
    db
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
      }>(),
    db
      .prepare(
        `SELECT game_id, achievement_id, bonus_xp, unlocked_at_ms
         FROM achievements WHERE player_id = ?1`,
      )
      .bind(playerId)
      .all<{ game_id: GameId; achievement_id: string; bonus_xp: number; unlocked_at_ms: number }>(),
    db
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
      }>(),
  ]);
  if (!player) return null;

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
    ? {
        ...emptyMonopolyStats(),
        ...(JSON.parse(monoRow.stats_json || "{}") as Partial<MonopolyLifetimeStats>),
      }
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

/**
 * Single-pass SQLite leaderboard queries using pre-aggregated subqueries and HAVING
 * (avoids SQLite SELECT-alias-in-WHERE error and ranks net_worth in SQL before LIMIT 50).
 */
export async function getLeaderboardEntries(
  db: D1Database,
  scope: "global" | "monopoly",
  sort: "xp" | "wins" | "net_worth",
) {
  if (scope === "global") {
    const rows = await db
      .prepare(
        `SELECT p.handle, p.provider,
                COALESCE(pg.total_xp, 0) + COALESCE(ac.total_bonus, 0) AS global_xp,
                COALESCE(pg.games_played, 0) AS games_played,
                COALESCE(pg.wins, 0) AS wins
         FROM players p
         LEFT JOIN (
           SELECT player_id, SUM(xp) AS total_xp, SUM(games_played) AS games_played, SUM(wins) AS wins
           FROM player_game_stats
           GROUP BY player_id
         ) pg ON pg.player_id = p.id
         LEFT JOIN (
           SELECT player_id, SUM(bonus_xp) AS total_bonus
           FROM achievements
           GROUP BY player_id
         ) ac ON ac.player_id = p.id
         WHERE COALESCE(pg.games_played, 0) > 0 OR COALESCE(pg.total_xp, 0) + COALESCE(ac.total_bonus, 0) > 0
         ORDER BY global_xp DESC, wins DESC, p.handle ASC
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

  const orderBy =
    sort === "wins"
      ? "s.wins DESC, s.xp DESC, p.handle ASC"
      : sort === "net_worth"
        ? "highest_net_worth DESC, s.wins DESC, s.xp DESC"
        : "s.xp DESC, s.wins DESC, p.handle ASC";

  const rows = await db
    .prepare(
      `SELECT p.handle, p.provider, s.xp, s.games_played, s.wins,
              CAST(COALESCE(json_extract(s.stats_json, '$.highestNetWorth'), 0) AS INTEGER) AS highest_net_worth
       FROM player_game_stats s
       JOIN players p ON p.id = s.player_id
       WHERE s.game_id = 'monopoly'
       ORDER BY ${orderBy}
       LIMIT 50`,
    )
    .all<{
      handle: string;
      provider: string;
      xp: number;
      games_played: number;
      wins: number;
      highest_net_worth: number;
    }>();

  return (rows.results ?? []).map((r, idx) => ({
    rank: idx + 1,
    handle: r.handle,
    provider: r.provider,
    xp: Number(r.xp),
    level: computeLevelFromXp(Number(r.xp)).level,
    gamesPlayed: Number(r.games_played),
    wins: Number(r.wins),
    highestNetWorth: Number(r.highest_net_worth),
  }));
}

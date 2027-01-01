import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { finalizeMonopolyMatch, getFullPlayerProfile, getLeaderboardEntries } from "../src/stats/store.js";

/** Tiny D1-compatible adapter backed by real in-memory SQLite (`bun:sqlite`). */
function createSqliteD1(): D1Database {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const schema = readFileSync(join(import.meta.dirname, "../migrations/0001_init.sql"), "utf8");
  sqlite.exec(schema);

  const makeStmt = (sql: string, params: unknown[] = []) => {
    const stmt: Record<string, unknown> = {
      sql,
      params,
      bind(...nextParams: unknown[]) {
        return makeStmt(sql, nextParams);
      },
      async first<T>() {
        return (sqlite.query(sql).get(...(params as [])) as T | null) ?? null;
      },
      async all<T>() {
        return { results: sqlite.query(sql).all(...(params as [])) as T[], success: true, meta: {} };
      },
      async run() {
        const res = sqlite.query(sql).run(...(params as []));
        return { success: true, meta: { changes: res.changes } };
      },
    };
    return stmt;
  };

  return {
    prepare(sql: string) {
      return makeStmt(sql) as unknown as D1PreparedStatement;
    },
    async batch(statements: D1PreparedStatement[]) {
      const tx = sqlite.transaction(() => {
        return statements.map((s) => {
          const raw = s as unknown as { sql: string; params: unknown[] };
          const res = sqlite.query(raw.sql).run(...(raw.params as []));
          return { success: true, results: [], meta: { changes: res.changes } };
        });
      });
      return tx() as unknown as D1Result[];
    },
  } as unknown as D1Database;
}

describe("D1 stats & leaderboard SQL integration", () => {
  it("finalizes matches atomically, enforces idempotency, excludes bots, and ranks SQLite leaderboards", async () => {
    const db = createSqliteD1();
    const now = 1_700_000_000_000;

    // Seed 2 human players
    await db
      .prepare(
        `INSERT INTO players (id, handle, provider, discord_id, avatar_url, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, 'guest', NULL, NULL, ?3, ?3)`,
      )
      .bind("p1", "Alice", now)
      .run();
    await db
      .prepare(
        `INSERT INTO players (id, handle, provider, discord_id, avatar_url, created_at_ms, updated_at_ms)
         VALUES (?1, ?2, 'discord', '12345', NULL, ?3, ?3)`,
      )
      .bind("p2", "Bob", now)
      .run();

    const summary = {
      gameId: "monopoly" as const,
      mode: "speed",
      durationMs: 1_200_000,
      participants: [
        { playerId: "p1", displayName: "Alice", isBot: false, placement: 1, netWorth: 62_000, xpEarned: 250 },
        { playerId: "p2", displayName: "Bob", isBot: false, placement: 2, netWorth: 90_000, xpEarned: 115 },
        { playerId: null, displayName: "Astor (H)", isBot: true, placement: 3, netWorth: 0, xpEarned: 0 },
      ],
    };

    const deltas = {
      p1: {
        won: true,
        mode: "speed",
        netWorth: 62_000,
        rentCollected: 15_000,
        auctionsWon: 2,
        buildingsBuilt: 4,
        setBonusesEarned: 1,
        mysteryCardsDrawn: 3,
        casinoBets: 1,
        casinoWins: 1,
        casinoJackpots: 0,
        rerollsUsed: 1,
      },
      p2: {
        won: false,
        mode: "speed",
        netWorth: 90_000,
        rentCollected: 22_000,
        auctionsWon: 1,
        buildingsBuilt: 2,
        setBonusesEarned: 0,
        mysteryCardsDrawn: 1,
        casinoBets: 0,
        casinoWins: 0,
        casinoJackpots: 0,
        rerollsUsed: 0,
      },
    };

    // First finalize succeeds
    expect(await finalizeMonopolyMatch(db, "m1", "ABC123", summary, deltas, now - 10_000, now)).toBe(true);
    // Second finalize with same matchId is a strict no-op (idempotent!)
    expect(await finalizeMonopolyMatch(db, "m1", "ABC123", summary, deltas, now - 10_000, now)).toBe(false);

    // Simulate future XP earned in Mafia for Bob to verify Global XP rollup across games!
    await db
      .prepare(
        `INSERT INTO player_game_stats (player_id, game_id, xp, games_played, wins, current_streak, best_streak, stats_json, updated_at_ms)
         VALUES ('p2', 'mafia', 800, 3, 2, 1, 2, '{}', ?1)`,
      )
      .bind(now)
      .run();

    const p1Profile = await getFullPlayerProfile(db, "p1");
    expect(p1Profile?.totalGamesPlayed).toBe(1);
    expect(p1Profile?.totalWins).toBe(1);
    // Itemized XP (60 finish + 120 win + 60 rent + 40 build + 35 bonus = 315)
    // + achievements (first_win 100 + tycoon_50k 150 + casino_win 100 + mode_champ 150 = 500) = 815
    expect(p1Profile?.globalXp).toBe(815);
    expect(p1Profile?.monopoly.stats.totalRentCollected).toBe(15_000);

    // Global XP leaderboard ranks Bob (195 + 150 + 800 = 1145) above Alice (815)
    const globalLb = await getLeaderboardEntries(db, "global", "xp");
    expect(globalLb.map((e) => e.handle)).toEqual(["Bob", "Alice"]);

    // Monopoly Net Worth leaderboard sorts directly in SQLite before LIMIT 50 (Bob 90k > Alice 62k)
    const worthLb = await getLeaderboardEntries(db, "monopoly", "net_worth");
    expect(worthLb.map((e) => e.handle)).toEqual(["Bob", "Alice"]);
    expect(worthLb[0]?.highestNetWorth).toBe(90_000);

    // Monopoly Wins leaderboard ranks Alice (1 win) above Bob (0 wins)
    const winsLb = await getLeaderboardEntries(db, "monopoly", "wins");
    expect(winsLb.map((e) => e.handle)).toEqual(["Alice", "Bob"]);
  });
});

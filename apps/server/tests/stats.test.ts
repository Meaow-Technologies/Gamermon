import { describe, expect, it } from "vitest";
import {
  emptyMonopolyStats,
  evaluateMonopolyAchievements,
  mergeMonopolyStats,
  MONOPOLY_ACHIEVEMENTS,
} from "../src/stats/achievements.js";

describe("Monopoly achievements & lifetime stats", () => {
  it("defines 12 gameplay-only achievements with zero cosmetics", () => {
    expect(MONOPOLY_ACHIEVEMENTS).toHaveLength(12);
    expect(new Set(MONOPOLY_ACHIEVEMENTS.map((a) => a.id)).size).toBe(12);
    expect(MONOPOLY_ACHIEVEMENTS.every((a) => a.bonusXp > 0)).toBe(true);
  });

  it("merges match deltas and unlocks eligible achievements exactly once", () => {
    const merged = mergeMonopolyStats(emptyMonopolyStats(), {
      won: true,
      mode: "speed",
      netWorth: 55_000,
      rentCollected: 12_000,
      auctionsWon: 3,
      buildingsBuilt: 5,
      setBonusesEarned: 2,
      mysteryCardsDrawn: 4,
      casinoBets: 2,
      casinoWins: 1,
      casinoJackpots: 0,
      rerollsUsed: 1,
    });
    expect(merged.modeWins.speed).toBe(1);
    expect(merged.highestNetWorth).toBe(55_000);

    const unlocked = evaluateMonopolyAchievements(
      { gamesPlayed: 1, wins: 1, bestStreak: 1, stats: merged },
      new Set(),
    );
    const ids = unlocked.map((u) => u.id);
    expect(ids).toContain("first_win");
    expect(ids).toContain("tycoon_50k");
    expect(ids).toContain("casino_win");
    expect(ids).toContain("mode_champ");

    // Re-evaluating with unlocked set returns zero duplicates
    const secondPass = evaluateMonopolyAchievements(
      { gamesPlayed: 1, wins: 1, bestStreak: 1, stats: merged },
      new Set(ids),
    );
    expect(secondPass).toHaveLength(0);
  });
});

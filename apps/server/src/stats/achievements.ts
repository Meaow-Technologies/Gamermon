export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  bonusXp: number;
}

export interface MonopolyLifetimeStats {
  modeWins: Record<string, number>;
  highestNetWorth: number;
  totalRentCollected: number;
  auctionsWon: number;
  buildingsBuilt: number;
  setBonusesEarned: number;
  mysteryCardsDrawn: number;
  casinoBets: number;
  casinoWins: number;
  casinoJackpots: number;
  rerollsUsed: number;
}

export interface MonopolyMatchDelta {
  won: boolean;
  mode: string;
  netWorth: number;
  rentCollected: number;
  auctionsWon: number;
  buildingsBuilt: number;
  setBonusesEarned: number;
  mysteryCardsDrawn: number;
  casinoBets: number;
  casinoWins: number;
  casinoJackpots: number;
  rerollsUsed: number;
}

/** 12 gameplay-only Monopoly achievements (strictly zero cosmetics). */
export const MONOPOLY_ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: "first_win", name: "First Victory", description: "Win your first Monopoly match.", bonusXp: 100 },
  { id: "veteran_5", name: "Table Regular", description: "Finish 5 Monopoly matches.", bonusXp: 120 },
  { id: "hat_trick", name: "On a Roll", description: "Win 3 Monopoly matches in a row.", bonusXp: 200 },
  { id: "tycoon_50k", name: "Sector Tycoon", description: "Finish a match with $50,000+ net worth.", bonusXp: 150 },
  { id: "auction_shark", name: "Bargain Hunter", description: "Win 10 companies at auction.", bonusXp: 150 },
  { id: "builder_15", name: "Empire Builder", description: "Build 15 branches or Corporations.", bonusXp: 150 },
  { id: "set_bonus_5", name: "Complete Control", description: "Claim 5 color-set completion bonuses.", bonusXp: 175 },
  { id: "mystery_10", name: "Fate Seeker", description: "Draw 10 Mystery cards.", bonusXp: 100 },
  { id: "casino_win", name: "Lucky Sevens", description: "Win a Casino bet on #20.", bonusXp: 100 },
  { id: "casino_jackpot", name: "Jackpot Breaker", description: "Hit the progressive Casino jackpot.", bonusXp: 250 },
  { id: "reroll_gamble", name: "Push Your Luck", description: "Spend 5 Reroll Charges.", bonusXp: 100 },
  { id: "mode_champ", name: "All-Rounder", description: "Win in Speed, Showdown, or Teams 2v2.", bonusXp: 150 },
];

export function emptyMonopolyStats(): MonopolyLifetimeStats {
  return {
    modeWins: {},
    highestNetWorth: 0,
    totalRentCollected: 0,
    auctionsWon: 0,
    buildingsBuilt: 0,
    setBonusesEarned: 0,
    mysteryCardsDrawn: 0,
    casinoBets: 0,
    casinoWins: 0,
    casinoJackpots: 0,
    rerollsUsed: 0,
  };
}

export function mergeMonopolyStats(
  prev: Partial<MonopolyLifetimeStats>,
  delta: MonopolyMatchDelta,
): MonopolyLifetimeStats {
  const modeWins = { ...(prev.modeWins ?? {}) };
  if (delta.won) {
    modeWins[delta.mode] = (modeWins[delta.mode] ?? 0) + 1;
  }
  return {
    modeWins,
    highestNetWorth: Math.max(prev.highestNetWorth ?? 0, delta.netWorth),
    totalRentCollected: (prev.totalRentCollected ?? 0) + delta.rentCollected,
    auctionsWon: (prev.auctionsWon ?? 0) + delta.auctionsWon,
    buildingsBuilt: (prev.buildingsBuilt ?? 0) + delta.buildingsBuilt,
    setBonusesEarned: (prev.setBonusesEarned ?? 0) + delta.setBonusesEarned,
    mysteryCardsDrawn: (prev.mysteryCardsDrawn ?? 0) + delta.mysteryCardsDrawn,
    casinoBets: (prev.casinoBets ?? 0) + delta.casinoBets,
    casinoWins: (prev.casinoWins ?? 0) + delta.casinoWins,
    casinoJackpots: (prev.casinoJackpots ?? 0) + delta.casinoJackpots,
    rerollsUsed: (prev.rerollsUsed ?? 0) + delta.rerollsUsed,
  };
}

export function evaluateMonopolyAchievements(
  totals: { gamesPlayed: number; wins: number; bestStreak: number; stats: MonopolyLifetimeStats },
  alreadyUnlocked: Set<string>,
): AchievementDef[] {
  const s = totals.stats;
  const checks: Record<string, boolean> = {
    first_win: totals.wins >= 1,
    veteran_5: totals.gamesPlayed >= 5,
    hat_trick: totals.bestStreak >= 3,
    tycoon_50k: s.highestNetWorth >= 50_000,
    auction_shark: s.auctionsWon >= 10,
    builder_15: s.buildingsBuilt >= 15,
    set_bonus_5: s.setBonusesEarned >= 5,
    mystery_10: s.mysteryCardsDrawn >= 10,
    casino_win: s.casinoWins >= 1,
    casino_jackpot: s.casinoJackpots >= 1,
    reroll_gamble: s.rerollsUsed >= 5,
    mode_champ:
      (s.modeWins.speed ?? 0) >= 1 ||
      (s.modeWins.showdown ?? 0) >= 1 ||
      (s.modeWins.team2v2 ?? 0) >= 1,
  };

  return MONOPOLY_ACHIEVEMENTS.filter((a) => !alreadyUnlocked.has(a.id) && checks[a.id]);
}

export interface AlmostThereAchievement {
  id: string;
  name: string;
  description: string;
  current: number;
  target: number;
  prefix?: string;
}

/** Returns up to 3 closest locked achievements with progress toward unlocking. */
export function computeAlmostThereAchievements(
  totals: { gamesPlayed: number; wins: number; bestStreak: number; stats: MonopolyLifetimeStats },
  unlocked: Set<string>,
  limit = 3,
): AlmostThereAchievement[] {
  const s = totals.stats;
  const candidates: Array<{ id: string; current: number; target: number; prefix?: string }> = [
    { id: "first_win", current: totals.wins, target: 1 },
    { id: "veteran_5", current: totals.gamesPlayed, target: 5 },
    { id: "hat_trick", current: totals.bestStreak, target: 3 },
    { id: "tycoon_50k", current: s.highestNetWorth, target: 50_000, prefix: "$" },
    { id: "auction_shark", current: s.auctionsWon, target: 10 },
    { id: "builder_15", current: s.buildingsBuilt, target: 15 },
    { id: "set_bonus_5", current: s.setBonusesEarned, target: 5 },
    { id: "mystery_10", current: s.mysteryCardsDrawn, target: 10 },
    { id: "reroll_gamble", current: s.rerollsUsed, target: 5 },
  ];

  return candidates
    .filter((c) => !unlocked.has(c.id) && c.current < c.target)
    .map((c) => {
      const def = MONOPOLY_ACHIEVEMENTS.find((a) => a.id === c.id)!;
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        current: c.current,
        target: c.target,
        prefix: c.prefix,
        ratio: c.current / c.target,
      };
    })
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, limit)
    .map(({ ratio: _r, ...rest }) => rest);
}

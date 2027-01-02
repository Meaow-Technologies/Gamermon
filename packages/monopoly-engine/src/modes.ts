import type { GameMode, RentTaxMode, RulesConfig } from "./types.js";

/** Default quick-increment buttons for Monopolymon round-robin auctions. */
export const DEFAULT_AUCTION_INCREMENTS: readonly number[] = [2, 10, 50, 100];

/** Default auction opening bid ratio: 0.10 = 90% below listed price. */
export const DEFAULT_AUCTION_OPENING_PRICE_RATIO = 0.1;

/** Custom table configuration options & ranges matching monopoly-game.io/en. */
export interface CustomRulesOverrides {
  baseMode?: "classic" | "speed";
  startingCash?: number;
  turnTimerSeconds?: number;
  salaryStopMinutes?: number;
  rentTaxStartMinutes?: number;
  mortgageDurationRounds?: number;
  buildingSellBackRatio?: 0.5 | 0.75 | 1;
  buildEvenly?: boolean;
  oneBuildPerGroupPerTurn?: boolean;
  speedDieEnabled?: boolean;
  speedDieJoinRound?: number;
  auctionOwnMortgage?: boolean;
  fieldDestructionCard?: boolean;
  auctionOpeningPriceRatio?: number;
  auctionExcludeDecliner?: boolean;
  auctionAllowCustomBid?: boolean;
  requireFullSetToBuild?: boolean;
  rerollChargesEnabled?: boolean;
  rentTaxMode?: RentTaxMode;
  sharedCashGiftAmount?: number;
  setCompletionBonusEnabled?: boolean;
}

/** Returns the rent tax curve for each 3-way preset. */
export function getRentTaxPresetConfig(
  rentTaxMode: RentTaxMode,
  baseMode: "classic" | "speed",
): Pick<
  RulesConfig,
  | "rentTaxMode"
  | "rentTaxStartMinutes"
  | "rentTaxStartPercent"
  | "rentTaxStepPercent"
  | "rentTaxStepMinutes"
  | "rentTaxMaxPercent"
> {
  switch (rentTaxMode) {
    case "off":
      return {
        rentTaxMode: "off",
        rentTaxStartMinutes: 9999,
        rentTaxStartPercent: 0,
        rentTaxStepPercent: 0,
        rentTaxStepMinutes: 10,
        rentTaxMaxPercent: 0,
      };
    case "harsh":
      return {
        rentTaxMode: "harsh",
        rentTaxStartMinutes: baseMode === "speed" ? 40 : 61,
        rentTaxStartPercent: 0.5,
        rentTaxStepPercent: 0.1,
        rentTaxStepMinutes: 5,
        rentTaxMaxPercent: 0.99,
      };
    case "soft":
    default:
      return {
        rentTaxMode: "soft",
        rentTaxStartMinutes: baseMode === "speed" ? 45 : 60,
        rentTaxStartPercent: 0.15,
        rentTaxStepPercent: 0.05,
        rentTaxStepMinutes: 10,
        rentTaxMaxPercent: 0.5,
      };
  }
}

const SHARED_AUCTION_AND_ECONOMY_DEFAULTS = {
  goSalary: 2000,
  goLandingBonus: 1000,
  jailFine: 500,
  rentTaxMode: "soft" as RentTaxMode,
  rentTaxStartPercent: 0.15,
  rentTaxStepPercent: 0.05,
  rentTaxStepMinutes: 10,
  rentTaxMaxPercent: 0.5,
  auctionOpeningPriceRatio: DEFAULT_AUCTION_OPENING_PRICE_RATIO,
  auctionIncrements: DEFAULT_AUCTION_INCREMENTS,
  auctionExcludeDecliner: true,
  auctionAllowCustomBid: true,
  auctionBidTimerSeconds: 20,
  debtTimerSeconds: 60,
  maxTradesPerTurn: 3,
  maxConsecutiveTimeouts: 3,
  casinoBetAmount: 1000,
  casinoJackpotContribution: 500,
  casinoJackpotOdds: 20,
  pauseVoteTimerSeconds: 30,
  requireFullSetToBuild: false,
  rerollChargesEnabled: true,
  // Includes ~3.5s for client 3D dice tumble + result hold (1.7–1.8s + 1.7s) so the
  // reroll window stays visible for a full ~7s once it appears.
  rerollDecisionSeconds: 10.5,
  sharedCashGiftAmount: 2000,
  setCompletionBonusEnabled: true,
} as const;

export function createRulesConfig(
  mode: GameMode,
  custom?: CustomRulesOverrides,
): RulesConfig {
  const applyGamermonToggles = (base: RulesConfig): RulesConfig => {
    const rentTaxMode: RentTaxMode = custom?.rentTaxMode ?? base.rentTaxMode;
    const taxPreset = getRentTaxPresetConfig(rentTaxMode, base.baseMode);
    const rentTaxStartMinutes =
      rentTaxMode === "off"
        ? taxPreset.rentTaxStartMinutes
        : clamp(
            Math.max(custom?.rentTaxStartMinutes ?? taxPreset.rentTaxStartMinutes, base.salaryStopMinutes),
            10,
            150,
          );
    return {
      ...base,
      ...taxPreset,
      rentTaxStartMinutes,
      requireFullSetToBuild: custom?.requireFullSetToBuild ?? base.requireFullSetToBuild,
      rerollChargesEnabled: custom?.rerollChargesEnabled ?? base.rerollChargesEnabled,
      sharedCashGiftAmount: custom?.sharedCashGiftAmount ?? base.sharedCashGiftAmount,
      setCompletionBonusEnabled: custom?.setCompletionBonusEnabled ?? base.setCompletionBonusEnabled,
      turnTimerSeconds:
        custom?.turnTimerSeconds !== undefined
          ? clampStep(custom.turnTimerSeconds, 30, 120, 15)
          : base.turnTimerSeconds,
    };
  };

  switch (mode) {
    case "classic":
      return applyGamermonToggles({
        ...SHARED_AUCTION_AND_ECONOMY_DEFAULTS,
        mode: "classic",
        baseMode: "classic",
        minPlayers: 2,
        maxPlayers: 5,
        startingCash: 15000,
        turnTimerSeconds: 75,
        salaryStopMinutes: 46,
        ...getRentTaxPresetConfig("soft", "classic"),
        mortgageDurationRounds: 7,
        buildingSellBackRatio: 1,
        buildEvenly: true,
        oneBuildPerGroupPerTurn: true,
        speedDieEnabled: false,
        speedDieJoinRound: 8,
        auctionOwnMortgage: false,
        fieldDestructionCard: false,
        dealBoardAtStart: false,
        teamMode: false,
        enforceTradeBalance: true,
      });

    case "speed":
      return applyGamermonToggles({
        ...SHARED_AUCTION_AND_ECONOMY_DEFAULTS,
        mode: "speed",
        baseMode: "speed",
        minPlayers: 2,
        maxPlayers: 5,
        startingCash: 17500,
        turnTimerSeconds: 45,
        salaryStopMinutes: 30,
        ...getRentTaxPresetConfig("soft", "speed"),
        mortgageDurationRounds: 7,
        buildingSellBackRatio: 1,
        buildEvenly: false,
        oneBuildPerGroupPerTurn: true,
        speedDieEnabled: true,
        speedDieJoinRound: 8,
        auctionOwnMortgage: false,
        fieldDestructionCard: false,
        dealBoardAtStart: false,
        teamMode: false,
        enforceTradeBalance: true,
      });

    case "showdown":
      return applyGamermonToggles({
        ...SHARED_AUCTION_AND_ECONOMY_DEFAULTS,
        mode: "showdown",
        baseMode: "speed",
        minPlayers: 3,
        maxPlayers: 3,
        startingCash: 25000,
        turnTimerSeconds: 45,
        salaryStopMinutes: 30,
        ...getRentTaxPresetConfig("soft", "speed"),
        mortgageDurationRounds: 7,
        buildingSellBackRatio: 0.75,
        buildEvenly: false,
        oneBuildPerGroupPerTurn: false,
        speedDieEnabled: true,
        speedDieJoinRound: 8,
        auctionOwnMortgage: true,
        fieldDestructionCard: true,
        dealBoardAtStart: true,
        teamMode: false,
        enforceTradeBalance: true,
      });

    case "team2v2":
      return applyGamermonToggles({
        ...SHARED_AUCTION_AND_ECONOMY_DEFAULTS,
        mode: "team2v2",
        baseMode: "classic",
        minPlayers: 4,
        maxPlayers: 4,
        startingCash: 15000,
        turnTimerSeconds: 75,
        salaryStopMinutes: 46,
        ...getRentTaxPresetConfig("soft", "classic"),
        mortgageDurationRounds: 7,
        buildingSellBackRatio: 1,
        buildEvenly: true,
        oneBuildPerGroupPerTurn: true,
        speedDieEnabled: false,
        speedDieJoinRound: 8,
        auctionOwnMortgage: false,
        fieldDestructionCard: false,
        dealBoardAtStart: false,
        teamMode: true,
        enforceTradeBalance: true,
      });

    case "mobius":
      return applyGamermonToggles({
        ...SHARED_AUCTION_AND_ECONOMY_DEFAULTS,
        mode: "mobius",
        baseMode: "speed",
        minPlayers: 4,
        maxPlayers: 8,
        startingCash: 30000,
        goSalary: 2500,
        goLandingBonus: 1000,
        diagonalEscapeBonus: 3500,
        jailFine: 1000,
        turnTimerSeconds: 35,
        salaryStopMinutes: 35,
        ...getRentTaxPresetConfig("off", "speed"),
        mortgageDurationRounds: 7,
        buildingSellBackRatio: 0.75,
        buildEvenly: true,
        oneBuildPerGroupPerTurn: true,
        speedDieEnabled: false,
        speedDieJoinRound: 99,
        auctionOwnMortgage: false,
        fieldDestructionCard: false,
        dealBoardAtStart: false,
        teamMode: false,
        enforceTradeBalance: true,
        casinoBetAmount: 1500,
        casinoJackpotContribution: 750,
        boardLayout: "mobius64",
        diceEscalationEnabled: true,
        era2RoundTrigger: 6,
        era3RoundTrigger: 12,
        mobiusMysteryCards: true,
      });

    case "custom": {
      const baseMode = custom?.baseMode ?? "classic";
      const base = createRulesConfig(baseMode);
      const startingCash = clampStep(custom?.startingCash ?? base.startingCash, 5000, 50000, 2500);
      const turnTimerSeconds = clampStep(
        custom?.turnTimerSeconds ?? base.turnTimerSeconds,
        30,
        120,
        15,
      );
      const salaryStopMinutes = clamp(custom?.salaryStopMinutes ?? base.salaryStopMinutes, 10, 120);
      const mortgageDurationRounds = clamp(
        Math.round(custom?.mortgageDurationRounds ?? base.mortgageDurationRounds),
        3,
        15,
      );
      const speedDieJoinRound = clamp(
        Math.round(custom?.speedDieJoinRound ?? base.speedDieJoinRound),
        1,
        21,
      );
      const auctionOpeningPriceRatio = clamp(
        custom?.auctionOpeningPriceRatio ?? base.auctionOpeningPriceRatio,
        0.01,
        1,
      );
      const sellBack = custom?.buildingSellBackRatio ?? base.buildingSellBackRatio;
      const validSellBack: 0.5 | 0.75 | 1 =
        sellBack === 0.5 || sellBack === 0.75 || sellBack === 1 ? sellBack : 1;
      const rentTaxMode: RentTaxMode = custom?.rentTaxMode ?? base.rentTaxMode;
      const taxPreset = getRentTaxPresetConfig(rentTaxMode, baseMode);
      const finalRentTaxStartMinutes =
        rentTaxMode === "off"
          ? taxPreset.rentTaxStartMinutes
          : clamp(
              Math.max(custom?.rentTaxStartMinutes ?? taxPreset.rentTaxStartMinutes, salaryStopMinutes),
              10,
              150,
            );

      return {
        ...base,
        ...taxPreset,
        mode: "custom",
        baseMode,
        startingCash,
        turnTimerSeconds,
        salaryStopMinutes,
        rentTaxStartMinutes: finalRentTaxStartMinutes,
        mortgageDurationRounds,
        buildingSellBackRatio: validSellBack,
        buildEvenly: custom?.buildEvenly ?? base.buildEvenly,
        oneBuildPerGroupPerTurn: custom?.oneBuildPerGroupPerTurn ?? base.oneBuildPerGroupPerTurn,
        speedDieEnabled: custom?.speedDieEnabled ?? base.speedDieEnabled,
        speedDieJoinRound,
        auctionOwnMortgage: custom?.auctionOwnMortgage ?? base.auctionOwnMortgage,
        fieldDestructionCard: custom?.fieldDestructionCard ?? base.fieldDestructionCard,
        auctionOpeningPriceRatio,
        auctionExcludeDecliner: custom?.auctionExcludeDecliner ?? base.auctionExcludeDecliner,
        auctionAllowCustomBid: custom?.auctionAllowCustomBid ?? base.auctionAllowCustomBid,
        requireFullSetToBuild: custom?.requireFullSetToBuild ?? base.requireFullSetToBuild,
        rerollChargesEnabled: custom?.rerollChargesEnabled ?? base.rerollChargesEnabled,
        sharedCashGiftAmount: custom?.sharedCashGiftAmount ?? base.sharedCashGiftAmount,
        setCompletionBonusEnabled:
          custom?.setCompletionBonusEnabled ?? base.setCompletionBonusEnabled,
      };
    }
  }
}

/** Returns the opening auction bid for a property (rounded to nearest integer dollar, minimum $1). */
export function getAuctionOpeningBid(price: number, rules: RulesConfig): number {
  return Math.max(1, Math.round(price * rules.auctionOpeningPriceRatio));
}

/** Returns a human-readable summary of a custom ruleset for Discord lobby cards. */
export function formatRulesSummary(rules: RulesConfig): string {
  const parts = [
    `Mode: ${rules.mode.toUpperCase()}`,
    `Cash: $${rules.startingCash.toLocaleString()}`,
    `Turn: ${rules.turnTimerSeconds}s`,
    `Salary ends: ${rules.salaryStopMinutes}m`,
    `Rent tax: ${rules.rentTaxMode === "off" ? "Off" : `${rules.rentTaxMode} (${rules.rentTaxStartMinutes}m, ${Math.round(rules.rentTaxStartPercent * 100)}%→${Math.round(rules.rentTaxMaxPercent * 100)}%)`}`,
    `Build: ${rules.requireFullSetToBuild ? "Full set" : "Logic 1 (sector-scaled)"}`,
    `Reroll charges: ${rules.rerollChargesEnabled ? "On" : "Off"}`,
    `Mortgage: ${rules.mortgageDurationRounds}r`,
    `Sell-back: ${Math.round(rules.buildingSellBackRatio * 100)}%`,
    `Even build: ${rules.buildEvenly ? "On" : "Off"}`,
    `1/group/turn: ${rules.oneBuildPerGroupPerTurn ? "On" : "Off"}`,
    `Speed Die: ${rules.speedDieEnabled ? `On (r${rules.speedDieJoinRound})` : "Off"}`,
    `Auction open: ${Math.round(rules.auctionOpeningPriceRatio * 100)}%`,
  ];
  if (rules.auctionOwnMortgage) parts.push("Auction own mortgage: On");
  if (rules.fieldDestructionCard) parts.push("Field Destruction card: On");
  if (rules.teamMode) parts.push("Teams: 2v2");
  return parts.join(" · ");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampStep(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return clamp(snapped, min, max);
}

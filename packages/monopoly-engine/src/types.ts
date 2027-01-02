/**
 * Core types for the Monopolymon game engine.
 * Designed to be 100% Discord-agnostic so it can power bots, CLIs, web UIs, and simulations.
 */

export type GameMode = "classic" | "speed" | "showdown" | "team2v2" | "mobius" | "custom";

export type BoardLayout = "classic40" | "mobius64";

export type RentTaxMode = "soft" | "off" | "harsh";

export type ClassicColorGroupId =
  | "supermarkets"
  | "apparel"
  | "cafes"
  | "social"
  | "airlines"
  | "marketplaces"
  | "automotive"
  | "technology";

export type ClassicPropertyGroupId = ClassicColorGroupId | "finance" | "industry";

export type ColorGroupId =
  | ClassicColorGroupId
  | "immortal_sects"
  | "martial_guilds"
  | "pantheons"
  | "arcane_orders"
  | "primordial_thrones"
  | "constellation_nebulas"
  | "absolute_sovereigns";

export type PropertyGroupId = ColorGroupId | "finance" | "industry" | "mythic_gates";

export type BotDifficulty = "easy" | "normal" | "hard";

export interface ColorGroupInfo {
  id: PropertyGroupId;
  name: string;
  hexColor: string;
  buildCost: number | null;
  buildable: boolean;
  positions: readonly number[];
}

export interface CornerSpace {
  position: number;
  kind: "go" | "jail" | "casino" | "go_to_jail" | "warp_gate";
  name: string;
  /** Ring index (0 = Outer, 1 = Mid, 2 = Inner) for mobius64. */
  ring?: 0 | 1 | 2;
  /** Target ring unlocked/entered when passing a warp_gate. */
  targetRing?: 0 | 1 | 2;
}

export interface ChanceSpace {
  position: number;
  kind: "chance";
  name: "Chance" | "Mystery";
  ring?: 0 | 1 | 2;
}

export interface TaxSpace {
  position: number;
  kind: "tax";
  name: string;
  amount: number;
  ring?: 0 | 1 | 2;
}

export interface CompanySpace {
  position: number;
  kind: "company";
  id: string;
  name: string;
  group: PropertyGroupId;
  price: number;
  mortgageValue: number;
  /** Cost per branch (levels 1-4) and Corporation (level 5). Null for Finance, Industry & Mythic Gates. */
  buildCost: number | null;
  /**
   * Rent table for buildable companies: [base, 1 branch, 2 branches, 3 branches, 4 branches, corporation].
   * Null for Finance, Industry & Mythic Gates (calculated dynamically).
   */
  rentTable: readonly [number, number, number, number, number, number] | null;
  /** Ring index (0 = Outer, 1 = Mid, 2 = Inner) for mobius64. */
  ring?: 0 | 1 | 2;
  /** Profile metadata. */
  profile: {
    founded: number;
    sector: string;
    headquarters: string;
  };
}

export type BoardSpace = CornerSpace | ChanceSpace | TaxSpace | CompanySpace;

export type SpeedDieFace = "1" | "2" | "3" | "bus" | "m1";

export interface DiceRoll {
  die1: number;
  die2: number;
  /** Additional unbiased d6 dice rolled during Möbius Era II (3d6 -> 1 extra) and Era III (4d6 -> 2 extra). */
  extraDice?: number[];
  /** Number of standard d6 dice rolled (2, 3, or 4). */
  diceCount?: number;
  speedDie: SpeedDieFace | null;
  /** True when rolling 2d6 doubles, 3d6 triples, or 4d6 3-of-a-kind (grants extra turn). */
  isDoubles: boolean;
  /** True when speedDie is numeric and die1 === die2 === Number(speedDie), or 3d6/4d6 all-match jackpot. */
  isTriple: boolean;
  /** True when 4d6 rolls four of a kind (Scenario Break!). */
  isQuad?: boolean;
  /** Numeric sum of active dice (for speed die "1"|"2"|"3", includes it; BUS/M1 uses die1+die2 initially). */
  total: number;
}

export interface RulesConfig {
  mode: GameMode;
  baseMode: "classic" | "speed";
  minPlayers: number;
  maxPlayers: number;
  startingCash: number;
  goSalary: number;
  goLandingBonus: number;
  jailFine: number;
  turnTimerSeconds: number;
  /** Minutes elapsed when GO salary stops being paid. */
  salaryStopMinutes: number;
  /** Minutes elapsed when progressive rent tax begins. */
  rentTaxStartMinutes: number;
  /** Starting rent tax percentage (0.50 = 50%). */
  rentTaxStartPercent: number;
  /** Additional rent tax percentage added every step interval. */
  rentTaxStepPercent: number;
  /** Interval in minutes between rent tax increases. */
  rentTaxStepMinutes: number;
  /** Maximum rent tax percentage cap (0.99 = 99%). */
  rentTaxMaxPercent: number;
  /** Rounds before an unredeemed mortgage is forcibly auctioned. */
  mortgageDurationRounds: number;
  /** Fraction of building cost refunded when selling (0.5, 0.75, or 1.0). */
  buildingSellBackRatio: 0.5 | 0.75 | 1;
  /** Enforce even building/selling across a color group. */
  buildEvenly: boolean;
  /** Limit building to at most one upgrade per color group per turn. */
  oneBuildPerGroupPerTurn: boolean;
  /** Enable the third Speed Die. */
  speedDieEnabled: boolean;
  /** Round number when the third Speed Die enters play (1-21). */
  speedDieJoinRound: number;
  /** Showdown rule: mortgaging your own property immediately auctions it. */
  auctionOwnMortgage: boolean;
  /** Showdown rule: include the 21st "Field Destruction" Chance card. */
  fieldDestructionCard: boolean;
  /** Deal out all 28 companies evenly before round 1 (Showdown, 3 players). */
  dealBoardAtStart: boolean;
  /** Team mode (2v2, 4 players, alternating teams). */
  teamMode: boolean;
  /** Fraction of listed price used as the opening auction bid (0.10 = 90% discount). */
  auctionOpeningPriceRatio: number;
  /** Allowed increment buttons during round-robin auctions. */
  auctionIncrements: readonly number[];
  /** Exclude the player who declined to buy from the resulting auction. */
  auctionExcludeDecliner: boolean;
  /** Allow custom bid amounts >= currentBid + min(auctionIncrements). */
  auctionAllowCustomBid: boolean;
  /** Seconds per round-robin auction bid. */
  auctionBidTimerSeconds: number;
  /** Seconds allowed to resolve debt before timeout. */
  debtTimerSeconds: number;
  /** Maximum trades a player can propose per turn. */
  maxTradesPerTurn: number;
  /** Consecutive missed turns triggering automatic bankruptcy. */
  maxConsecutiveTimeouts: number;
  /** Casino fixed bet amount. */
  casinoBetAmount: number;
  /** Bank-funded jackpot contribution per Casino bet placed. */
  casinoJackpotContribution: number;
  /** 1-in-N chance to win the Casino jackpot per bet. */
  casinoJackpotOdds: number;
  /** Pause vote duration in seconds. */
  pauseVoteTimerSeconds: number;
  /** Enforce classic full-set requirement to build. False = Gamermon Logic 1 (sector-scaled cap). */
  requireFullSetToBuild: boolean;
  /** Toggleable early/mid-game Reroll Charges (earned passing GO while salary active, kept after). */
  rerollChargesEnabled: boolean;
  /** Seconds allowed to accept or spend a Reroll Charge before auto-moving. */
  rerollDecisionSeconds: number;
  /** 3-way Rent Tax preset: "soft" (15%->50%), "off" (0%), "harsh" (50%->99%). */
  rentTaxMode: RentTaxMode;
  /** Cash awarded to drawer and chosen player on the Shared Cash Gift Mystery card. */
  sharedCashGiftAmount: number;
  /** Award a free one-time +1 level to all unmortgaged properties when a color set is first completed. */
  setCompletionBonusEnabled: boolean;
  /** Whether the match enforces standard trade fairness (diff <= 50% of larger side, ratio <= 2x). */
  enforceTradeBalance: boolean;
  /** Board topology ("classic40" default, "mobius64" for 3-ring nested Möbius spiral). */
  boardLayout?: BoardLayout;
  /** Escalate dice 2d6 -> 3d6 -> 4d6 automatically as rings unlock and players bust. */
  diceEscalationEnabled?: boolean;
  /** Bonus paid when completing the Inner Core diagonal escape back to Outer GO. */
  diagonalEscapeBonus?: number;
  /** Round when Era II (3d6) auto-activates if Inner Core hasn't been reached yet. */
  era2RoundTrigger?: number;
  /** Round when Era III (4d6) auto-activates if <= 50% players remain hasn't triggered yet. */
  era3RoundTrigger?: number;
  /** Include the Möbius ring-warping / shortcut Tarot cards in the Mystery deck. */
  mobiusMysteryCards?: boolean;
}

export interface PropertyState {
  position: number;
  ownerId: string | null;
  /** 0 = bare, 1-4 = branches, 5 = Corporation. */
  buildingLevel: 0 | 1 | 2 | 3 | 4 | 5;
  mortgaged: boolean;
  /** Remaining rounds before forced mortgage auction (null when not mortgaged). */
  mortgageRoundsLeft: number | null;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty: BotDifficulty | null;
  /** Team index (0 or 1) in 2v2 mode; null otherwise. */
  team: 0 | 1 | null;
  cash: number;
  position: number;
  inJail: boolean;
  /** Failed attempts to roll doubles while in Jail (0-3). */
  jailAttempts: number;
  getOutOfJailFreeCards: number;
  bankrupt: boolean;
  /** Round/order elimination index (1 = first eliminated, etc.). */
  eliminatedOrder: number | null;
  consecutiveDoubles: number;
  consecutiveTimeouts: number;
  tradesProposedThisTurn: number;
  /** Color groups upgraded during the current turn (for oneBuildPerGroupPerTurn). */
  builtGroupsThisTurn: PropertyGroupId[];
  /** Showdown rule: selling a building disables unlimited building for rest of turn. */
  soldBuildingThisTurn: boolean;
  /** Held Reroll Charges (0 or 1). Earned on passing GO while salary active; kept after salary ends. */
  rerollCharges: number;
}

export type ChanceCardId =
  | "advance_to_go"
  | "go_to_jail"
  | "income_tax"
  | "bank_dividend"
  | "pay_each_player"
  | "collect_from_each"
  | "nearest_finance"
  | "nearest_industry"
  | "go_back_3"
  | "building_repairs"
  | "get_out_of_jail_free"
  | "advance_to_tesla"
  | "bank_bonus"
  | "casino_trip"
  | "advance_to_amazon"
  | "bank_error"
  | "street_repairs"
  | "advance_to_mcdonalds"
  | "shared_cash_gift"
  | "self_level_up"
  | "opponent_level_up"
  | "self_demolition"
  | "opponent_demolition"
  | "surprise_auction"
  | "field_destruction"
  | "dimensional_ascent"
  | "cast_out_rim"
  | "nebula_swap"
  | "scenario_breach"
  | "dokkaebi_tribute"
  | "cataclysm"
  | "potlatch_pact";

export type InteractiveMysteryCardId =
  | "shared_cash_gift"
  | "self_level_up"
  | "opponent_level_up"
  | "self_demolition"
  | "opponent_demolition"
  | "cast_out_rim"
  | "nebula_swap"
  | "cataclysm";

export interface ChanceCardDef {
  id: ChanceCardId;
  title: string;
  description: string;
  showdownOnly?: boolean;
  mobiusOnly?: boolean;
}

export interface BuyDecisionState {
  kind: "buy_decision";
  playerId: string;
  position: number;
  price: number;
}

export type AuctionMood = "cold" | "cool" | "balanced" | "warm" | "hot";

export interface AuctionQuote {
  openingBid: number;
  /** Effective opening fraction of listed price after dynamic reserve/cap. */
  openingRatio: number;
  /** Intelligent max-decrease reserve floor computed from base-price tier + live economy. */
  floorBid: number;
  /** Effective dynamic reserve floor fraction of listed price. */
  floorRatio: number;
  /** Economy-scaled minimum bid increment. */
  minIncrement: number;
  /** Composite 0..1 economy heat score. */
  economyIndex: number;
  mood: AuctionMood;
  liquidityRatio: number;
  scarcityRatio: number;
  sectorHeat: number;
  affordabilityCapped: boolean;
}

export interface AuctionParticipantView {
  label: string;
  isSelf: boolean;
  isTeammate: boolean;
  isCurrent: boolean;
  isHighest: boolean;
  passed: boolean;
}

export interface PublicAuctionView {
  currentMask: string | null;
  highestMask: string | null;
  activeCount: number;
  isMyTurn: boolean;
  youAreHighest: boolean;
  youPassed: boolean;
  teammateCurrentName: string | null;
  teammateHighestName: string | null;
  participants: AuctionParticipantView[];
}

export interface PublicSealedAuctionView {
  isEligible: boolean;
  youSubmitted: boolean;
  yourBid: number | "pass" | null;
  submittedCount: number;
  totalCount: number;
  participants: Array<{
    label: string;
    isSelf: boolean;
    submitted: boolean;
  }>;
}

export interface SealedAuctionState {
  kind: "sealed_auction";
  position: number;
  openingBid: number;
  openingRatio: number;
  floorBid: number;
  floorRatio: number;
  economyIndex: number;
  economyMood: AuctionMood;
  eligiblePlayerIds: string[];
  /** Secret bids mapped by playerId: numeric bid or "pass". Redacted on outbound wire projections! */
  submissions: Record<string, number | "pass">;
  deadlineMs: number | null;
  resumePhase: "post_roll" | "pre_roll";
}

export interface AuctionState {
  kind: "auction";
  position: number;
  reason: "declined" | "mortgage_expired" | "own_mortgage";
  /** Former owner (for mortgage_expired / own_mortgage) or decliner (for declined). */
  originPlayerId: string | null;
  openingBid: number;
  /** Effective opening ratio of listed price chosen by the economy engine (0.15..1.00). */
  openingRatio: number;
  currentBid: number;
  highestBidderId: string | null;
  /** Ordered list of player IDs still active in the auction (haven't passed). */
  eligibleOrder: string[];
  /** Index into eligibleOrder whose turn it is to bid or pass. */
  currentBidderIndex: number;
  /** Players who have passed and left this auction. */
  passedPlayerIds: string[];
  /** Dynamic economy-scaled minimum increment required for the next bid. */
  minIncrement: number;
  /** Number of bids placed so far in this auction. */
  bidCount: number;
  /** Snapshotted composite 0..1 economy score when this auction opened. */
  economyIndex: number;
  /** Human-readable market mood derived from economyIndex. */
  economyMood: AuctionMood;
  /** Randomized mythological mask assigned to each bidder for this auction (redacted on wire). */
  masks: Record<string, string>;
  /** True once at least one bid has been placed. */
  hasBid: boolean;
  /** Deadline timestamp (ms) when current bidder auto-passes. */
  deadlineMs: number | null;
  /** Context to resume once the auction concludes. */
  resumePhase: "post_roll" | "pre_roll" | "after_mortgage_tick";
}

export interface CasinoState {
  kind: "casino";
  playerId: string;
  betAmount: number;
}

export interface BusChoiceState {
  kind: "speed_bus_choice";
  playerId: string;
  die1: number;
  die2: number;
}

export interface TripleChoiceState {
  kind: "speed_triple_choice";
  playerId: string;
}

export interface RerollDecisionState {
  kind: "reroll_decision";
  playerId: string;
  roll: DiceRoll;
  isJailRoll: boolean;
  deadlineMs: number;
}

export interface MysteryChoiceState {
  kind: "mystery_choice";
  playerId: string;
  cardId: InteractiveMysteryCardId;
  eligiblePlayerIds: string[];
  eligiblePositions: number[];
  diceTotal: number;
}

export interface DebtState {
  kind: "debt";
  debtorId: string;
  creditorId: string | null; // null = bank
  amountOwed: number;
  reason: string;
  /** True when this debt represents a rent payment (subject to progressive rent tax). */
  isRent: boolean;
  /** Deadline timestamp (ms) when debt resolution expires. */
  deadlineMs: number | null;
  /** Pending movement/turn resolution to resume after debt is cleared. */
  onResolved:
    | { type: "post_roll" }
    | {
        type: "auction_win";
        position: number;
        auctionOriginPlayerId: string | null;
        reason: AuctionState["reason"];
        resumePhase: AuctionState["resumePhase"];
        /** Queued auctions parked while the winner resolves this debt. */
        queuedAuctions?: AuctionState[];
      }
    | { type: "after_jail_mandatory_fine"; dice: DiceRoll }
    | {
        type: "pay_each_remaining";
        remainingTargets: string[];
        perTargetAmount: number;
        source: string;
        diceTotal: number;
      }
    | {
        type: "collect_remaining";
        remainingTargets: string[];
        perTargetAmount: number;
        source: string;
        collectorId: string;
        diceTotal: number;
      };
}

export interface TradeOfferSide {
  cash: number;
  properties: number[];
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offer: TradeOfferSide;
  request: TradeOfferSide;
  createdAtMs: number;
}

export interface PauseVoteState {
  requestedBy: string;
  approvals: string[];
  /** When the vote opened (informational; the turn clock is suspended via turnTimerSuspendedAtMs). */
  startedAtMs: number;
  deadlineMs: number;
}

export type TurnPhase =
  | { kind: "pre_roll" }
  | { kind: "jail_turn" }
  | RerollDecisionState
  | BuyDecisionState
  | AuctionState
  | SealedAuctionState
  | CasinoState
  | MysteryChoiceState
  | BusChoiceState
  | TripleChoiceState
  | DebtState
  | { kind: "post_roll" }
  | { kind: "game_over"; winnerIds: string[]; winningTeam: 0 | 1 | null };

export type GameEventType =
  | "game_started"
  | "turn_started"
  | "dice_rolled"
  | "player_moved"
  | "passed_go"
  | "landed_on_go"
  | "property_bought"
  | "property_declined"
  | "auction_started"
  | "auction_bid"
  | "auction_passed"
  | "auction_won"
  | "auction_unsold"
  | "sealed_auction_started"
  | "sealed_auction_submitted"
  | "rent_paid"
  | "rent_skipped_jail"
  | "rent_skipped_mortgaged"
  | "rent_skipped_teammate"
  | "tax_paid"
  | "chance_drawn"
  | "field_destruction"
  | "building_built"
  | "building_sold"
  | "property_mortgaged"
  | "property_unmortgaged"
  | "mortgage_expired"
  | "casino_result"
  | "casino_skipped"
  | "sent_to_jail"
  | "escaped_jail"
  | "jail_roll_failed"
  | "debt_opened"
  | "debt_cleared"
  | "trade_proposed"
  | "trade_accepted"
  | "trade_declined"
  | "trade_cancelled"
  | "player_bankrupt"
  | "player_timeout"
  | "pause_requested"
  | "game_paused"
  | "resume_confirmed"
  | "game_resumed"
  | "game_ended"
  | "reroll_charge_earned"
  | "reroll_used"
  | "reroll_skipped"
  | "mystery_choice_resolved"
  | "mystery_no_target"
  | "set_bonus_awarded"
  | "ring_unlocked"
  | "dice_era_changed"
  | "diagonal_escape"
  | "info";

export interface GameEvent {
  seq: number;
  timestampMs: number;
  round: number;
  type: GameEventType;
  message: string;
  playerId?: string;
  data?: Record<string, unknown>;
}

export interface GameState {
  id: string;
  rules: RulesConfig;
  players: PlayerState[];
  /** Board property state keyed by board position (only the 28 company spaces). */
  properties: Record<number, PropertyState>;
  currentPlayerIndex: number;
  round: number;
  phase: TurnPhase;
  /** Whether the current player earned an extra turn from rolling doubles. */
  extraTurnGranted: boolean;
  /** Last dice roll (used by Industry rent calculation and UI display). */
  lastRoll: DiceRoll | null;
  /** Progressive Casino jackpot pool (funded by bank $500 per bet). */
  casinoJackpot: number;
  /** Remaining Chance draw pile. */
  chanceDeck: ChanceCardId[];
  /** Discarded Chance cards (reshuffled when draw pile empties). */
  chanceDiscard: ChanceCardId[];
  /** Active pending trade offers (at most one active between a given pair or per turn). */
  pendingTrades: TradeOffer[];
  /** Active pause vote, if any. */
  pauseVote: PauseVoteState | null;
  /** True when the game is paused. */
  paused: boolean;
  /** Players who confirmed they are ready to resume while paused. */
  resumeConfirmations: string[];
  /** Elapsed active play time in milliseconds (excludes paused time). */
  elapsedActiveMs: number;
  /** Timestamp (ms) when active clock last started/resumed. */
  clockStartedAtMs: number;
  /** Timestamp (ms) when the current turn started. */
  turnStartedAtMs: number;
  /** Timestamp (ms) when the turn timer was suspended for an auction/debt, or null while running. */
  turnTimerSuspendedAtMs: number | null;
  /** Timestamp (ms) when the game was paused, or null when not paused. */
  pausedAtMs: number | null;
  /** Timestamp (ms) when game was created/started. */
  createdAtMs: number;
  /** Monotonically increasing trade ID counter. */
  nextTradeSeq: number;
  /** Monotonically increasing event sequence counter. */
  nextEventSeq: number;
  /** Saved pre-auction turn phase when an auction interrupts a mortgage tick. */
  auctionQueue: AuctionState[];
  /** Player who still owes a Mr. Monopoly (M1) bonus move for their current landing. */
  pendingM1PlayerId: string | null;
  /** True once the current turn has been charged its single missed-turn timeout strike. */
  turnTimeoutCharged: boolean;
  /** Legacy unused bag field retained for backwards compatibility with persisted rooms. */
  diceBag: Array<[number, number]>;
  /** True once the "GO salary ended" Reroll Charge cutoff event has been emitted. */
  salaryEndAnnounced: boolean;
  /** Color groups that have already received the one-time +1 level completion bonus this match. */
  setBonusAwardedGroups: PropertyGroupId[];
  /** Current Möbius dice escalation era: 1 = 2d6, 2 = 3d6, 3 = 4d6. */
  diceEra?: 1 | 2 | 3;
  /** Highest Möbius ring unlocked so far (1 = Outer only, 2 = Mid revealed, 3 = Inner Core revealed). */
  unlockedRings?: 1 | 2 | 3;
  /** Player ID -> remaining rounds of Potlatch Pact rent immunity. */
  potlatchImmunity?: Record<string, number>;
  /** Secret heavy telemetry log captured exclusively during `mobius` matches for /dev export. */
  mobiusTelemetry?: MobiusTelemetryEvent[];
}

export interface MobiusTelemetryEvent {
  seq: number;
  ts: number;
  round: number;
  elapsedMs: number;
  diceEra: 1 | 2 | 3;
  unlockedRings: 1 | 2 | 3;
  alivePlayers: number;
  type: GameEventType;
  playerId?: string;
  ring?: 0 | 1 | 2;
  position?: number;
  amount?: number;
  diceCount?: number;
  diceTotal?: number;
  auctionRatio?: number;
  auctionFloorRatio?: number;
  turnDurationMs?: number;
  note?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  events: GameEvent[];
}

export interface PlayerCreateInput {
  id: string;
  name: string;
  isBot?: boolean;
  botDifficulty?: BotDifficulty;
  /** Optional desired team (0 or 1) in 2v2 mode. */
  team?: 0 | 1;
}

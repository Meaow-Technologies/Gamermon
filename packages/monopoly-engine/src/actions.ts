import {
  advanceBy,
  advanceTo,
  calculateRent,
  createInitialProperties,
  findNextPosition,
  getBoardSizeFor,
  getCasinoPositionFor,
  getCompaniesFor,
  getCompany,
  getGroupsFor,
  getJailPositionFor,
  getRingFor,
  getSpace,
  getUnmortgageCost,
  groupHasBuildings,
  groupHasMortgage,
  ownsFullGroup,
  POSITION_GO,
} from "./board.js";
import {
  MAX_MOBIUS_TELEMETRY,
  MOBIUS_RINGS,
  getMobiusRing,
} from "./mobius.js";
import {
  assignAuctionMasks,
  computeAuctionOpeningQuote,
  formatAuctionMood,
  getMaskForPlayer,
} from "./auction.js";
import { CHANCE_CARDS, createChanceDeck, drawChanceCard, returnJailCardToDiscard } from "./chance.js";
import {
  applyRentTax,
  calculateRepairsCost,
  evaluateTradeBalance,
  getActiveElapsedMinutes,
  getActiveElapsedMs,
  getRentTaxRate,
  isSalaryActive,
} from "./economy.js";
import { emitEvent } from "./events.js";
import {
  areTeammates,
  arrangeTeamSeats,
  cancelAllTrades,
  chargePayment,
  checkVictory,
  executeBankruptcy,
  fail,
  getActivePlayers,
  getCurrentPlayer,
  getMaxBuildLevel,
  getMysteryCardTargets,
  getPlayer,
  isAuctionPropertyValid,
  ok,
  ownerGroupHasBuildings,
  pruneQueuedAuctionsForPlayer,
  unpauseGame,
} from "./helpers.js";
import { createRulesConfig, type CustomRulesOverrides } from "./modes.js";
import { defaultRng, randomIntUnbiased, shuffle, type Rng } from "./rng.js";
import type {
  ActionResult,
  AuctionState,
  BoardLayout,
  DebtState,
  DiceRoll,
  GameEvent,
  GameMode,
  GameState,
  InteractiveMysteryCardId,
  MobiusTelemetryEvent,
  PlayerCreateInput,
  PlayerState,
  PropertyGroupId,
  SealedAuctionState,
  SpeedDieFace,
  TradeOfferSide,
} from "./types.js";

const SPEED_DIE_FACES: readonly SpeedDieFace[] = ["1", "2", "3", "bus", "bus", "m1"];

/** Current time on the game's timer clock (frozen at pausedAtMs while paused). */
function timerNow(state: GameState, nowMs: number): number {
  return state.paused && state.pausedAtMs !== null ? Math.min(nowMs, state.pausedAtMs) : nowMs;
}

/**
 * True while the turn clock must not run: during an auction, during debt resolution,
 * or while a pause vote is open. Suspension is tracked as one interval so overlapping
 * reasons (for example a vote that starts during an auction) are never double-counted.
 */
function isTurnClockSuspended(state: GameState): boolean {
  return (
    state.phase.kind === "auction" ||
    state.phase.kind === "sealed_auction" ||
    state.phase.kind === "debt" ||
    state.phase.kind === "reroll_decision" ||
    state.pauseVote !== null
  );
}

/**
 * Suspends the turn timer while `isTurnClockSuspended` holds, and shifts `turnStartedAtMs`
 * by the suspended duration when the clock starts running again. When a new turn starts
 * mid-suspension, `advanceToNextTurn` resets the interval and calls this immediately so the
 * new turn is only credited for time from its own start.
 */
function updateTurnTimerSuspension(state: GameState, nowMs: number): void {
  if (state.phase.kind === "game_over") {
    state.turnTimerSuspendedAtMs = null;
    return;
  }
  if (isTurnClockSuspended(state)) {
    if (state.turnTimerSuspendedAtMs === null) {
      state.turnTimerSuspendedAtMs = timerNow(state, nowMs);
    }
    return;
  }
  if (state.turnTimerSuspendedAtMs !== null) {
    state.turnStartedAtMs += Math.max(0, timerNow(state, nowMs) - state.turnTimerSuspendedAtMs);
    state.turnTimerSuspendedAtMs = null;
  }
}

function layoutOf(state: GameState): BoardLayout {
  return state.rules.boardLayout ?? "classic40";
}

function recordMobiusTelemetry(
  state: GameState,
  events: readonly GameEvent[],
  nowMs: number,
  extra?: Partial<MobiusTelemetryEvent>,
): void {
  if (layoutOf(state) !== "mobius64") return;
  if (!state.mobiusTelemetry) state.mobiusTelemetry = [];
  const elapsedMs = getActiveElapsedMs(state, nowMs);
  const alivePlayers = getActivePlayers(state).length;
  const diceEra = state.diceEra ?? 1;
  const unlockedRings = state.unlockedRings ?? 1;
  if (events.length === 0 && extra) {
    state.mobiusTelemetry.push({
      seq: state.nextEventSeq,
      ts: nowMs,
      round: state.round,
      elapsedMs,
      diceEra,
      unlockedRings,
      alivePlayers,
      type: extra.type ?? "info",
      ...extra,
    });
  }
  for (const ev of events) {
    if (ev.type === "info") continue;
    const d = ev.data ?? {};
    const pos =
      typeof d.to === "number"
        ? d.to
        : typeof d.position === "number"
          ? d.position
          : ev.playerId
            ? getPlayer(state, ev.playerId)?.position
            : undefined;
    const roll = d.roll as DiceRoll | undefined;
    const entry: MobiusTelemetryEvent = {
      seq: ev.seq,
      ts: ev.timestampMs,
      round: ev.round,
      elapsedMs,
      diceEra,
      unlockedRings,
      alivePlayers,
      type: ev.type,
      ...(ev.playerId ? { playerId: ev.playerId } : {}),
      ...(pos !== undefined ? { position: pos, ring: getMobiusRing(pos) } : {}),
      ...(typeof d.grossRent === "number"
        ? { amount: d.grossRent }
        : typeof d.amount === "number"
          ? { amount: d.amount }
          : typeof d.salary === "number"
            ? { amount: d.salary }
            : {}),
      ...(roll ? { diceCount: roll.diceCount ?? 2, diceTotal: roll.total } : {}),
      ...(typeof d.openingRatio === "number" ? { auctionRatio: d.openingRatio } : {}),
      ...(typeof d.floorRatio === "number" ? { auctionFloorRatio: d.floorRatio } : {}),
      ...extra,
    };
    state.mobiusTelemetry.push(entry);
  }
  if (state.mobiusTelemetry.length > MAX_MOBIUS_TELEMETRY) {
    // Always retain key structural milestones so long 8p matches never lose unlock/era/elimination history.
    const MUST_KEEP = new Set(["ring_unlocked", "dice_era_changed", "player_bankrupt"]);
    let excess = state.mobiusTelemetry.length - MAX_MOBIUS_TELEMETRY;
    const kept: MobiusTelemetryEvent[] = [];
    for (const item of state.mobiusTelemetry) {
      if (excess > 0 && !MUST_KEEP.has(item.type)) {
        excess -= 1;
        continue;
      }
      kept.push(item);
    }
    state.mobiusTelemetry = kept;
  }
}

function checkMobiusRingUnlock(
  state: GameState,
  pos: number,
  player: PlayerState,
  nowMs: number,
  events: GameEvent[],
): void {
  if (layoutOf(state) !== "mobius64") return;
  const ring = getMobiusRing(pos);
  const targetUnlocked = (ring + 1) as 1 | 2 | 3;
  const current = state.unlockedRings ?? 1;
  if (targetUnlocked <= current) return;
  state.unlockedRings = targetUnlocked;
  const meta = MOBIUS_RINGS[ring]!;
  events.push(
    emitEvent(
      state,
      nowMs,
      "ring_unlocked",
      `${player.name} breached the ${meta.name} (${meta.subtitle})! The ring has awakened.`,
      player.id,
      { ring, unlockedRings: targetUnlocked },
    ),
  );
  maybeEscalateDiceEra(state, nowMs, events);
}

function maybeEscalateDiceEra(
  state: GameState,
  nowMs: number,
  events: GameEvent[],
): void {
  if (!state.rules.diceEscalationEnabled || state.phase.kind === "game_over") return;
  const cur = state.diceEra ?? 1;
  const alive = getActivePlayers(state).length;
  const total = state.players.length;
  const era2Round = state.rules.era2RoundTrigger ?? 8;
  const era3Round = state.rules.era3RoundTrigger ?? 16;

  if (cur < 3 && (alive <= Math.floor(total / 2) || state.round >= era3Round)) {
    state.diceEra = 3;
    events.push(
      emitEvent(
        state,
        nowMs,
        "dice_era_changed",
        "APOCALYPSE ERA BEGINS! Dice escalate to 4d6 (3-of-a-kind = extra turn, 4-of-a-kind = +$3,000 Quad Break!).",
        undefined,
        { diceEra: 3, diceCount: 4 },
      ),
    );
    return;
  }

  if (cur < 2 && ((state.unlockedRings ?? 1) >= 3 || state.round >= era2Round)) {
    state.diceEra = 2;
    events.push(
      emitEvent(
        state,
        nowMs,
        "dice_era_changed",
        "SCENARIO ESCALATION! Dice escalate to 3d6 (Triples = extra turn + bonus!).",
        undefined,
        { diceEra: 2, diceCount: 3 },
      ),
    );
  }
}

/** True for an integer board space position valid for the active layout. */
function isValidBoardPosition(value: unknown, layout: BoardLayout = "classic40"): value is number {
  const size = getBoardSizeFor(layout);
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < size;
}

export interface CreateGameOptions {
  id: string;
  mode: GameMode;
  players: readonly PlayerCreateInput[];
  customRules?: CustomRulesOverrides;
  nowMs?: number;
  rng?: Rng;
}

/**
 * Creates a brand-new Monopolymon game state for any supported mode.
 */
export function createGame(options: CreateGameOptions): GameState {
  const rng = options.rng ?? defaultRng;
  const nowMs = options.nowMs ?? Date.now();
  const rules = createRulesConfig(options.mode, options.customRules);

  if (options.players.length < rules.minPlayers || options.players.length > rules.maxPlayers) {
    throw new Error(
      `Mode "${rules.mode}" requires ${rules.minPlayers}-${rules.maxPlayers} players (got ${options.players.length}).`,
    );
  }

  const orderedInputs: Array<Omit<PlayerCreateInput, "team"> & { team: 0 | 1 | null }> = rules.teamMode
    ? arrangeTeamSeats(options.players)
    : options.players.map((p) => ({ ...p, team: null }));

  const ids = new Set<string>();
  const players: PlayerState[] = orderedInputs.map((input) => {
    if (ids.has(input.id)) {
      throw new Error(`Duplicate player id: ${input.id}`);
    }
    ids.add(input.id);
    return {
      id: input.id,
      name: input.name,
      isBot: input.isBot ?? false,
      botDifficulty: input.isBot ? (input.botDifficulty ?? "normal") : null,
      team: input.team,
      cash: rules.startingCash,
      position: POSITION_GO,
      inJail: false,
      jailAttempts: 0,
      getOutOfJailFreeCards: 0,
      bankrupt: false,
      eliminatedOrder: null,
      consecutiveDoubles: 0,
      consecutiveTimeouts: 0,
      tradesProposedThisTurn: 0,
      builtGroupsThisTurn: [],
      soldBuildingThisTurn: false,
      rerollCharges: 0,
    };
  });

  const layout = rules.boardLayout ?? "classic40";
  const properties = createInitialProperties(layout);

  // Showdown deals all companies evenly before round 1
  if (rules.dealBoardAtStart) {
    const shuffledCompanies = shuffle(
      getCompaniesFor(layout).map((c) => c.position),
      rng,
    );
    shuffledCompanies.forEach((pos, idx) => {
      const owner = players[idx % players.length]!;
      properties[pos]!.ownerId = owner.id;
    });
  }

  const state: GameState = {
    id: options.id,
    rules,
    players,
    properties,
    currentPlayerIndex: 0,
    round: 1,
    phase: { kind: "pre_roll" },
    extraTurnGranted: false,
    lastRoll: null,
    casinoJackpot: 0,
    chanceDeck: createChanceDeck(rules.fieldDestructionCard, rng, Boolean(rules.mobiusMysteryCards)),
    chanceDiscard: [],
    pendingTrades: [],
    pauseVote: null,
    paused: false,
    resumeConfirmations: [],
    elapsedActiveMs: 0,
    clockStartedAtMs: nowMs,
    turnStartedAtMs: nowMs,
    turnTimerSuspendedAtMs: null,
    pausedAtMs: null,
    createdAtMs: nowMs,
    nextTradeSeq: 1,
    nextEventSeq: 1,
    auctionQueue: [],
    pendingM1PlayerId: null,
    turnTimeoutCharged: false,
    diceBag: [],
    salaryEndAnnounced: false,
    setBonusAwardedGroups: [],
    ...(layout === "mobius64"
      ? {
          diceEra: 1 as const,
          unlockedRings: 1 as const,
          potlatchImmunity: {},
          mobiusTelemetry: [],
        }
      : {}),
  };

  emitEvent(
    state,
    nowMs,
    "game_started",
    `Game started (${rules.mode.toUpperCase()}) with ${players.map((p) => p.name).join(", ")}. Starting cash: $${rules.startingCash.toLocaleString()}.`,
  );
  if (rules.dealBoardAtStart) {
    emitEvent(state, nowMs, "info", "All 28 companies have been dealt out among the 3 players!");
  }
  emitEvent(state, nowMs, "turn_started", `${players[0]!.name}'s turn (Round 1).`, players[0]!.id);

  return state;
}

/** True if the Speed Die is active for the current round. */
export function isSpeedDieActive(state: GameState): boolean {
  return state.rules.speedDieEnabled && state.round >= state.rules.speedDieJoinRound;
}

/** Rolls 2d6 (uniform via rng) plus optional Speed Die. */
export function rollDiceValues(useSpeedDie: boolean, rng: Rng): DiceRoll {
  const die1 = randomIntUnbiased(rng, 1, 6);
  const die2 = randomIntUnbiased(rng, 1, 6);
  return buildDiceRoll(die1, die2, useSpeedDie, rng);
}

/**
 * Rolls 2d6 (plus optional Speed Die) using Gamermon's Unbiased Multi-Factor Dice:
 * exact rejection-sampled independent throws with zero bag cushion and zero guardrail.
 * Production servers supply a CSPRNG + SHA-256 live table-entropy RNG.
 */
function rollHybridDiceValues(state: GameState, useSpeedDie: boolean, rng: Rng): DiceRoll {
  const era = state.rules.diceEscalationEnabled ? (state.diceEra ?? 1) : 1;
  if (era === 1) {
    return rollDiceValues(useSpeedDie, rng);
  }
  const diceCount = era === 3 ? 4 : 3;
  const all = Array.from({ length: diceCount }, () => randomIntUnbiased(rng, 1, 6));
  const counts = new Map<number, number>();
  for (const v of all) counts.set(v, (counts.get(v) ?? 0) + 1);
  const maxFreq = Math.max(...counts.values());
  const total = all.reduce((a, b) => a + b, 0);

  // Exact probabilities:
  // - 3d6: Triples only = 2.8% (pairs are 41.7%, too frequent!)
  // - 4d6: 3-of-a-kind = 9.3% -> extra turn; 4-of-a-kind = 0.46% -> Scenario Break!
  const isQuad = diceCount === 4 && maxFreq >= 4;
  const isTriple = diceCount === 3 ? maxFreq >= 3 : maxFreq >= 3;
  const isDoubles = diceCount === 3 ? maxFreq >= 3 : maxFreq >= 3;

  return {
    die1: all[0]!,
    die2: all[1]!,
    extraDice: all.slice(2),
    diceCount,
    speedDie: null,
    isDoubles,
    isTriple,
    ...(isQuad ? { isQuad: true } : {}),
    total,
  };
}

function buildDiceRoll(die1: number, die2: number, useSpeedDie: boolean, rng: Rng): DiceRoll {
  const speedDie: SpeedDieFace | null = useSpeedDie
    ? SPEED_DIE_FACES[randomIntUnbiased(rng, 0, SPEED_DIE_FACES.length - 1)]!
    : null;

  const isSpeedNumeric = speedDie === "1" || speedDie === "2" || speedDie === "3";
  const speedNum = isSpeedNumeric ? Number(speedDie) : 0;
  const isTriple = isSpeedNumeric && die1 === die2 && die2 === speedNum;
  // monopoly-game.io rule: triples do NOT count as doubles
  const isDoubles = die1 === die2 && !isTriple;

  return {
    die1,
    die2,
    speedDie,
    isDoubles,
    isTriple,
    total: die1 + die2 + speedNum,
  };
}

function ensureNotPausedOrOver(state: GameState): string | null {
  if (state.phase.kind === "game_over") return "The game is already over.";
  if (state.paused) return "The game is currently paused.";
  return null;
}

function sendToJail(
  state: GameState,
  player: PlayerState,
  reason: string,
  nowMs: number,
  events: GameEvent[],
): void {
  player.position = getJailPositionFor(layoutOf(state));
  player.inJail = true;
  player.jailAttempts = 0;
  player.consecutiveDoubles = 0;
  state.extraTurnGranted = false;
  if (state.pendingM1PlayerId === player.id) state.pendingM1PlayerId = null;
  state.phase = { kind: "post_roll" };
  events.push(
    emitEvent(state, nowMs, "sent_to_jail", `${player.name} was sent to Jail (${reason}).`, player.id, {
      reason,
    }),
  );
}

function creditGoSalary(
  state: GameState,
  player: PlayerState,
  landedExactly: boolean,
  nowMs: number,
  events: GameEvent[],
): void {
  if (!isSalaryActive(state, nowMs)) {
    if (state.rules.rerollChargesEnabled && !state.salaryEndAnnounced) {
      state.salaryEndAnnounced = true;
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          "GO salary ended — no more Reroll Charges will be awarded! Any held charge may still be used.",
        ),
      );
    }
    return;
  }

  player.cash += state.rules.goSalary;
  if (landedExactly) {
    player.cash += state.rules.goLandingBonus;
    events.push(
      emitEvent(
        state,
        nowMs,
        "landed_on_go",
        `${player.name} landed on GO and collected $${state.rules.goSalary.toLocaleString()} salary + $${state.rules.goLandingBonus.toLocaleString()} bonus!`,
        player.id,
        { salary: state.rules.goSalary, bonus: state.rules.goLandingBonus },
      ),
    );
  } else {
    events.push(
      emitEvent(
        state,
        nowMs,
        "passed_go",
        `${player.name} passed GO and collected $${state.rules.goSalary.toLocaleString()} salary.`,
        player.id,
        { salary: state.rules.goSalary },
      ),
    );
  }

  // Grant +1 Reroll Charge (max 1 held) while GO salary is active.
  if (state.rules.rerollChargesEnabled && player.rerollCharges < 1) {
    player.rerollCharges = 1;
    events.push(
      emitEvent(
        state,
        nowMs,
        "reroll_charge_earned",
        `${player.name} earned a Reroll Charge (⚡ 1/1)!`,
        player.id,
        { rerollCharges: player.rerollCharges },
      ),
    );
  }
}

/** Moves player to a position, grants GO salary if applicable, and resolves landing effects. */
function moveAndResolve(
  state: GameState,
  player: PlayerState,
  newPos: number,
  passedGo: boolean,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth = 0,
): void {
  const layout = layoutOf(state);
  const size = getBoardSizeFor(layout);
  const fromPos = player.position;
  player.position = ((newPos % size) + size) % size;

  const landedOnGo = player.position === POSITION_GO;
  if (passedGo || (landedOnGo && fromPos !== POSITION_GO)) {
    creditGoSalary(state, player, landedOnGo, nowMs, events);
    // Completing the Inner Core diagonal escape seam grants the Möbius Re-Entry Bonus while GO salary is active.
    if (
      layout === "mobius64" &&
      getMobiusRing(fromPos) === 2 &&
      getMobiusRing(player.position) === 0 &&
      isSalaryActive(state, nowMs) &&
      (state.rules.diagonalEscapeBonus ?? 0) > 0
    ) {
      const bonus = state.rules.diagonalEscapeBonus!;
      player.cash += bonus;
      events.push(
        emitEvent(
          state,
          nowMs,
          "diagonal_escape",
          `${player.name} escaped the Inner Core along the Diagonal Seam for a +$${bonus.toLocaleString()} Re-Entry Bonus!`,
          player.id,
          { bonus, amount: bonus, from: fromPos, to: player.position },
        ),
      );
    }
  }

  // Unlock nested Möbius rings dynamically as players breach them
  checkMobiusRingUnlock(state, player.position, player, nowMs, events);

  const space = getSpace(player.position, layout);
  events.push(
    emitEvent(
      state,
      nowMs,
      "player_moved",
      `${player.name} moved to ${space.name} (#${space.position}).`,
      player.id,
      { from: fromPos, to: space.position },
    ),
  );

  resolveCurrentSpace(state, player, diceTotal, nowMs, rng, events, depth);
}

/** Resolves whatever happens on the square the player is currently standing on. */
function resolveCurrentSpace(
  state: GameState,
  player: PlayerState,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth = 0,
): void {
  if (depth > 8) {
    // Safety guard against hypothetical infinite Chance chains
    state.phase = { kind: "post_roll" };
    return;
  }

  const layout = layoutOf(state);
  const space = getSpace(player.position, layout);

  switch (space.kind) {
    case "go":
    case "jail":
    case "warp_gate":
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;

    case "go_to_jail":
      sendToJail(state, player, "landed on Go To Jail", nowMs, events);
      return;

    case "casino":
      if (state.pendingM1PlayerId === player.id) state.pendingM1PlayerId = null;
      state.phase = {
        kind: "casino",
        playerId: player.id,
        betAmount: state.rules.casinoBetAmount,
      };
      return;

    case "tax": {
      const paid = chargePayment(
        state,
        player,
        null,
        space.amount,
        space.name,
        false,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      }
      return;
    }

    case "chance": {
      const cardId = drawChanceCard(state, rng);
      const card = CHANCE_CARDS[cardId];
      events.push(
        emitEvent(
          state,
          nowMs,
          "chance_drawn",
          `${player.name} drew Mystery: ${card.title} — ${card.description}`,
          player.id,
          {
            cardId,
            title: card.title,
            description: card.description,
            position: space.position,
            reveal: true,
          },
        ),
      );
      resolveChanceCard(state, player, cardId, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "company": {
      const prop = state.properties[space.position]!;
      if (prop.ownerId === null) {
        state.phase = {
          kind: "buy_decision",
          playerId: player.id,
          position: space.position,
          price: space.price,
        };
        return;
      }

      if (prop.ownerId === player.id) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      const owner = getPlayer(state, prop.ownerId);
      if (!owner || owner.bankrupt) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      // 2v2 rule: teammates never pay each other rent
      if (areTeammates(state, player.id, owner.id)) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "rent_skipped_teammate",
            `${player.name} landed on teammate ${owner.name}'s ${space.name} — no rent charged.`,
            player.id,
            { position: space.position, ownerId: owner.id },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      // monopoly-game.io rule: mortgaged properties collect no rent
      if (prop.mortgaged) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "rent_skipped_mortgaged",
            `${space.name} is mortgaged — ${player.name} pays no rent to ${owner.name}.`,
            player.id,
            { position: space.position, ownerId: owner.id },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      // monopoly-game.io rule: jailed owners collect NO rent
      if (owner.inJail) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "rent_skipped_jail",
            `${owner.name} is in Jail — ${player.name} pays no rent for ${space.name}.`,
            player.id,
            { position: space.position, ownerId: owner.id },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      // Potlatch Pact rent immunity (Möbius mode)
      if ((state.potlatchImmunity?.[player.id] ?? 0) > 0) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "info",
            `${player.name}'s Potlatch Pact shields them from rent at ${space.name}!`,
            player.id,
            { position: space.position, ownerId: owner.id },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      const rent = calculateRent(space.position, state.properties, diceTotal, layoutOf(state));
      const paid = chargePayment(
        state,
        player,
        owner,
        rent,
        space.name,
        true,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      }
      return;
    }
  }
}

/** Handles Speed Die M1 (Mr. Monopoly) bonus move after the initial landing resolves. */
function finishLandingOrRunM1(
  state: GameState,
  player: PlayerState,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth: number,
): void {
  if (state.phase.kind === "game_over") {
    if (state.pendingM1PlayerId === player.id) state.pendingM1PlayerId = null;
    return;
  }
  if (player.bankrupt) {
    if (state.pendingM1PlayerId === player.id) state.pendingM1PlayerId = null;
    state.phase = { kind: "post_roll" };
    return;
  }

  if (state.pendingM1PlayerId === player.id) {
    state.pendingM1PlayerId = null;
    // Nearest unowned company first; otherwise nearest opponent-owned company
    const nextUnowned = findNextPosition(player.position, (pos) => {
      const sp = getSpace(pos, layoutOf(state));
      return sp.kind === "company" && state.properties[pos]?.ownerId === null;
    }, layoutOf(state));
    const hasUnowned =
      getSpace(nextUnowned.position, layoutOf(state)).kind === "company" &&
      state.properties[nextUnowned.position]?.ownerId === null;

    if (hasUnowned) {
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          `Speed Die (M1): ${player.name} advances to the nearest unowned company!`,
          player.id,
        ),
      );
      moveAndResolve(
        state,
        player,
        nextUnowned.position,
        nextUnowned.passedGo,
        diceTotal,
        nowMs,
        rng,
        events,
        depth + 1,
      );
      return;
    }

    const nextOpponent = findNextPosition(player.position, (pos) => {
      const sp = getSpace(pos, layoutOf(state));
      if (sp.kind !== "company") return false;
      const ownerId = state.properties[pos]?.ownerId;
      return ownerId !== null && ownerId !== undefined && ownerId !== player.id;
    }, layoutOf(state));
    const sp = getSpace(nextOpponent.position, layoutOf(state));
    const ownerId = state.properties[nextOpponent.position]?.ownerId;
    if (sp.kind === "company" && ownerId && ownerId !== player.id) {
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          `Speed Die (M1): ${player.name} advances to the nearest opponent-owned company!`,
          player.id,
        ),
      );
      moveAndResolve(
        state,
        player,
        nextOpponent.position,
        nextOpponent.passedGo,
        diceTotal,
        nowMs,
        rng,
        events,
        depth + 1,
      );
      return;
    }
  }

  state.phase = { kind: "post_roll" };
}

/** Pays a sequence of active opponents (e.g. Pay Each Player Chance card). */
function payEachOpponent(
  state: GameState,
  payer: PlayerState,
  targets: string[],
  perTargetAmount: number,
  source: string,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth: number,
): void {
  const queue = targets.slice();
  while (queue.length > 0) {
    const targetId = queue.shift()!;
    const target = getPlayer(state, targetId);
    if (!target || target.bankrupt || target.id === payer.id) continue;

    // monopoly-game.io: if payer cannot cover the entire bill, enter debt for the full remaining amount
    const remainingTargets = [
      targetId,
      ...queue.filter((id) => {
        const p = getPlayer(state, id);
        return p !== undefined && !p.bankrupt && p.id !== payer.id;
      }),
    ];
    const remainingTotal = perTargetAmount * remainingTargets.length;

    if (payer.cash < remainingTotal) {
      chargePayment(
        state,
        payer,
        null,
        remainingTotal,
        source,
        false,
        nowMs,
        events,
        {
          type: "pay_each_remaining",
          remainingTargets,
          perTargetAmount,
          source,
          diceTotal,
        },
      );
      return;
    }

    payer.cash -= perTargetAmount;
    target.cash += perTargetAmount;
    events.push(
      emitEvent(
        state,
        nowMs,
        "info",
        `${payer.name} paid $${perTargetAmount.toLocaleString()} to ${target.name} (${source}).`,
        payer.id,
        { targetId: target.id, amount: perTargetAmount },
      ),
    );
  }
  finishLandingOrRunM1(state, payer, diceTotal, nowMs, rng, events, depth);
}

/** Collects a fixed amount from every active opponent sequentially (collect_from_each / birthday). */
function collectFromOpponents(
  state: GameState,
  collector: PlayerState,
  targets: string[],
  perTargetAmount: number,
  source: string,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth: number,
): void {
  const queue = targets.slice();
  while (queue.length > 0) {
    const targetId = queue.shift()!;
    if (targetId === collector.id) continue;
    const target = getPlayer(state, targetId);
    if (!target || target.bankrupt) continue;

    const partial = Math.min(target.cash, perTargetAmount);
    if (partial > 0) {
      target.cash -= partial;
      collector.cash += partial;
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          `${target.name} paid $${partial.toLocaleString()} to ${collector.name} (${source}).`,
          target.id,
          { targetId: target.id, collectorId: collector.id, amount: partial },
        ),
      );
    }

    const shortfall = perTargetAmount - partial;
    if (shortfall > 0) {
      const remainingTargets = queue.filter((id) => {
        const p = getPlayer(state, id);
        return p !== undefined && !p.bankrupt && p.id !== collector.id;
      });
      const phaseBefore = state.phase;
      const paid = chargePayment(
        state,
        target,
        collector,
        shortfall,
        source,
        false,
        nowMs,
        events,
        {
          type: "collect_remaining",
          remainingTargets,
          perTargetAmount,
          source,
          collectorId: collector.id,
          diceTotal,
        },
      );
      // A newly opened debt pauses this queue; the outer debt phase staying active does not.
      if (state.phase !== phaseBefore && state.phase.kind === "debt") return;
      if (paid) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "info",
            `${target.name} paid $${shortfall.toLocaleString()} to ${collector.name} (${source}).`,
            target.id,
            { targetId: target.id, collectorId: collector.id, amount: shortfall },
          ),
        );
      }
    }
  }
  finishLandingOrRunM1(state, collector, diceTotal, nowMs, rng, events, depth);
}

function resolveChanceCard(
  state: GameState,
  player: PlayerState,
  cardId: ReturnType<typeof drawChanceCard>,
  diceTotal: number,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
  depth: number,
): void {
  switch (cardId) {
    case "advance_to_go":
      moveAndResolve(state, player, POSITION_GO, true, diceTotal, nowMs, rng, events, depth + 1);
      return;

    case "go_to_jail":
      sendToJail(state, player, "Chance card", nowMs, events);
      return;

    case "income_tax": {
      const paid = chargePayment(
        state,
        player,
        null,
        1000,
        "Chance: Income Tax",
        false,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "bank_dividend":
      player.cash += 1500;
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;

    case "bank_bonus":
      player.cash += 2000;
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;

    case "bank_error":
      player.cash += 1000;
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;

    case "pay_each_player": {
      const opponents = getActivePlayers(state)
        .filter((p) => p.id !== player.id && !areTeammates(state, player.id, p.id))
        .map((p) => p.id);
      payEachOpponent(
        state,
        player,
        opponents,
        500,
        "Chance: Pay Each Player",
        diceTotal,
        nowMs,
        rng,
        events,
        depth,
      );
      return;
    }

    case "collect_from_each": {
      const opponents = getActivePlayers(state)
        .filter((p) => p.id !== player.id && !areTeammates(state, player.id, p.id))
        .map((p) => p.id);
      collectFromOpponents(
        state,
        player,
        opponents,
        500,
        `Chance: ${CHANCE_CARDS[cardId].title}`,
        diceTotal,
        nowMs,
        rng,
        events,
        depth,
      );
      return;
    }

    case "nearest_finance": {
      const layout = layoutOf(state);
      const target = findNextPosition(
        player.position,
        (pos) => getSpace(pos, layout).kind === "company" && getCompany(pos, layout).group === "finance",
        layout,
      );
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "nearest_industry": {
      const layout = layoutOf(state);
      const target = findNextPosition(
        player.position,
        (pos) => getSpace(pos, layout).kind === "company" && getCompany(pos, layout).group === "industry",
        layout,
      );
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "go_back_3": {
      const size = getBoardSizeFor(layoutOf(state));
      const backPos = ((player.position - 3) % size + size) % size;
      // Moving backwards never collects GO salary
      moveAndResolve(state, player, backPos, false, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "building_repairs": {
      const cost = calculateRepairsCost(player.id, state.properties, 250, 1000);
      if (cost.total === 0) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      const paid = chargePayment(
        state,
        player,
        null,
        cost.total,
        `Chance: Building Repairs (${cost.branches} branches, ${cost.corporations} corps)`,
        false,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "street_repairs": {
      const cost = calculateRepairsCost(player.id, state.properties, 400, 1150);
      if (cost.total === 0) {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      const paid = chargePayment(
        state,
        player,
        null,
        cost.total,
        `Chance: Street Repairs (${cost.branches} branches, ${cost.corporations} corps)`,
        false,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "get_out_of_jail_free":
      player.getOutOfJailFreeCards += 1;
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;

    case "advance_to_tesla": {
      const layout = layoutOf(state);
      const target = advanceTo(player.position, layout === "mobius64" ? 29 : 31, layout);
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "casino_trip": {
      const layout = layoutOf(state);
      const target = advanceTo(player.position, getCasinoPositionFor(layout), layout);
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "advance_to_amazon": {
      const layout = layoutOf(state);
      const target = advanceTo(player.position, layout === "mobius64" ? 25 : 26, layout);
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "advance_to_mcdonalds": {
      const layout = layoutOf(state);
      const target = advanceTo(player.position, layout === "mobius64" ? 13 : 11, layout);
      moveAndResolve(state, player, target.position, target.passedGo, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "dimensional_ascent": {
      const layout = layoutOf(state);
      if (layout !== "mobius64") {
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      const curRing = getMobiusRing(player.position);
      const targetRing = curRing === 0 ? 1 : curRing === 1 ? 2 : 0;
      const ringCompanies = getCompaniesFor(layout).filter((c) => getMobiusRing(c.position) === targetRing);
      const unownedInRing = ringCompanies.filter((c) => state.properties[c.position]?.ownerId === null);
      const pool = unownedInRing.length > 0 ? unownedInRing : ringCompanies;
      const dest = pool[randomIntUnbiased(rng, 0, pool.length - 1)]!;
      events.push(
        emitEvent(
          state,
          nowMs,
          "mystery_choice_resolved",
          `${player.name} tore open a Dimensional Rift directly to ${dest.name} (#${dest.position})!`,
          player.id,
          { cardId, position: dest.position, targetRing },
        ),
      );
      moveAndResolve(state, player, dest.position, false, diceTotal, nowMs, rng, events, depth + 1);
      return;
    }

    case "dokkaebi_tribute": {
      const layout = layoutOf(state);
      const highTierOwned = Object.values(state.properties).filter(
        (p) => p.ownerId === player.id && getRingFor(layout, p.position) >= 1,
      ).length;
      if (highTierOwned === 0) {
        player.cash += 1500;
        events.push(
          emitEvent(
            state,
            nowMs,
            "mystery_choice_resolved",
            `Dokkaebi Bureau granted ${player.name} a $1,500 Outer Realm subsidy!`,
            player.id,
            { cardId, amount: 1500 },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      const fee = highTierOwned * 400;
      const paid = chargePayment(
        state,
        player,
        null,
        fee,
        `Dokkaebi Tribute (${highTierOwned} Mythic/Inner companies)`,
        false,
        nowMs,
        events,
        { type: "post_roll" },
      );
      if (paid) finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "potlatch_pact": {
      const rivals = getActivePlayers(state)
        .filter((p) => p.id !== player.id)
        .sort((a, b) => a.cash - b.cash)
        .slice(0, 2);
      const giftTotal = 1500;
      if (rivals.length > 0 && player.cash >= giftTotal) {
        const share = Math.floor(giftTotal / rivals.length);
        player.cash -= share * rivals.length;
        for (const r of rivals) r.cash += share;
        if (!state.potlatchImmunity) state.potlatchImmunity = {};
        const curImm = state.potlatchImmunity[player.id] ?? 0;
        state.potlatchImmunity[player.id] = curImm === 0 ? 3 : curImm + 2;
        events.push(
          emitEvent(
            state,
            nowMs,
            "mystery_choice_resolved",
            `${player.name} invoked Potlatch Pact — gifted $${share.toLocaleString()} each to ${rivals.map((r) => r.name).join(" & ")} for 2 turns of rent immunity!`,
            player.id,
            { cardId, amount: share * rivals.length },
          ),
        );
      } else {
        events.push(
          emitEvent(
            state,
            nowMs,
            "mystery_no_target",
            "Potlatch Pact fizzled — not enough cash or rivals to gift.",
            player.id,
            { cardId },
          ),
        );
      }
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }

    case "scenario_breach": {
      const layout = layoutOf(state);
      const highTierUnowned = getCompaniesFor(layout).filter(
        (c) => getRingFor(layout, c.position) >= 1 && state.properties[c.position]?.ownerId === null,
      );
      const pool =
        highTierUnowned.length > 0
          ? highTierUnowned
          : getCompaniesFor(layout).filter((c) => state.properties[c.position]?.ownerId === null);
      if (pool.length === 0) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "mystery_no_target",
            "Every organization across all rings is already claimed — Scenario Breach found no unowned target!",
            player.id,
            { cardId },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      const eligiblePlayerIds = getActivePlayers(state).map((p) => p.id);
      const picked = pool[randomIntUnbiased(rng, 0, pool.length - 1)]!;
      const quote = computeAuctionOpeningQuote(state, picked.position, eligiblePlayerIds, "declined", nowMs);
      if (!eligiblePlayerIds.some((id) => (getPlayer(state, id)?.cash ?? 0) >= quote.openingBid)) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "auction_unsold",
            `Scenario Breach for ${picked.name} went unsold: no player can afford $${quote.openingBid.toLocaleString()}.`,
            undefined,
            { position: picked.position, openingBid: quote.openingBid, surprise: true },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }
      state.phase = {
        kind: "sealed_auction",
        position: picked.position,
        openingBid: quote.openingBid,
        openingRatio: quote.openingRatio,
        floorBid: quote.floorBid,
        floorRatio: quote.floorRatio,
        economyIndex: quote.economyIndex,
        economyMood: quote.mood,
        eligiblePlayerIds,
        submissions: {},
        deadlineMs: timerNow(state, nowMs) + 25_000,
        resumePhase: "post_roll",
      };
      events.push(
        emitEvent(
          state,
          nowMs,
          "sealed_auction_started",
          `SCENARIO BREACH! ${picked.name} (listed $${picked.price.toLocaleString()}) enters a secret sealed-bid auction — Min bid $${quote.openingBid.toLocaleString()}!`,
          undefined,
          {
            position: picked.position,
            openingBid: quote.openingBid,
            openingRatio: quote.openingRatio,
            floorRatio: quote.floorRatio,
            economyMood: quote.mood,
            surprise: true,
          },
        ),
      );
      return;
    }

    case "shared_cash_gift":
    case "self_level_up":
    case "opponent_level_up":
    case "self_demolition":
    case "opponent_demolition":
    case "cast_out_rim":
    case "nebula_swap":
    case "cataclysm": {
      const targets = getMysteryCardTargets(state, player.id, cardId);
      const hasTargets =
        cardId === "shared_cash_gift" || cardId === "cast_out_rim" || cardId === "nebula_swap"
          ? targets.eligiblePlayerIds.length > 0
          : targets.eligiblePositions.length > 0;

      if (!hasTargets) {
        if (cardId === "shared_cash_gift") {
          const amount = state.rules.sharedCashGiftAmount;
          player.cash += amount;
          events.push(
            emitEvent(
              state,
              nowMs,
              "mystery_choice_resolved",
              `${player.name} received $${amount.toLocaleString()} from Shared Cash Gift.`,
              player.id,
              { cardId, amount },
            ),
          );
        } else {
          const msg = getNoTargetMessage(cardId);
          events.push(
            emitEvent(state, nowMs, "mystery_no_target", msg, player.id, { cardId }),
          );
        }
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      state.phase = {
        kind: "mystery_choice",
        playerId: player.id,
        cardId,
        eligiblePlayerIds: targets.eligiblePlayerIds,
        eligiblePositions: targets.eligiblePositions,
        diceTotal,
      };
      return;
    }

    case "surprise_auction": {
      const unowned = getCompaniesFor(layoutOf(state)).filter((c) => state.properties[c.position]?.ownerId === null);
      if (unowned.length === 0) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "mystery_no_target",
            "Blame your luck — every company is already owned, so no Surprise Auction could start!",
            player.id,
            { cardId },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      const eligiblePlayerIds = getActivePlayers(state).map((p) => p.id);
      const picked = unowned[randomIntUnbiased(rng, 0, unowned.length - 1)]!;
      const quote = computeAuctionOpeningQuote(
        state,
        picked.position,
        eligiblePlayerIds,
        "declined",
        nowMs,
      );
      const anyoneCanAfford = eligiblePlayerIds.some(
        (id) => (getPlayer(state, id)?.cash ?? 0) >= quote.openingBid,
      );
      if (!anyoneCanAfford || eligiblePlayerIds.length === 0) {
        events.push(
          emitEvent(
            state,
            nowMs,
            "auction_unsold",
            `Surprise Auction for ${picked.name} went unsold: no player can afford the minimum secret bid of $${quote.openingBid.toLocaleString()}.`,
            undefined,
            { position: picked.position, openingBid: quote.openingBid, surprise: true },
          ),
        );
        finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
        return;
      }

      state.phase = {
        kind: "sealed_auction",
        position: picked.position,
        openingBid: quote.openingBid,
        openingRatio: quote.openingRatio,
        floorBid: quote.floorBid,
        floorRatio: quote.floorRatio,
        economyIndex: quote.economyIndex,
        economyMood: quote.mood,
        eligiblePlayerIds,
        submissions: {},
        deadlineMs: timerNow(state, nowMs) + 25_000,
        resumePhase: "post_roll",
      };
      events.push(
        emitEvent(
          state,
          nowMs,
          "sealed_auction_started",
          `Surprise Auction! ${picked.name} (listed $${picked.price.toLocaleString()}) is up for secret bids — ${formatAuctionMood(quote.mood)} · Min bid $${quote.openingBid.toLocaleString()}. Submit one hidden bid; highest wins!`,
          undefined,
          {
            position: picked.position,
            openingBid: quote.openingBid,
            openingRatio: quote.openingRatio,
            floorRatio: quote.floorRatio,
            economyMood: quote.mood,
            surprise: true,
          },
        ),
      );
      return;
    }

    case "field_destruction": {
      const layout = layoutOf(state);
      const size = getBoardSizeFor(layout);
      const affected: string[] = [];
      for (let delta = -3; delta <= 3; delta++) {
        const pos = ((player.position + delta) % size + size) % size;
        const prop = state.properties[pos];
        if (!prop || !prop.ownerId) continue;
        const company = getCompany(pos, layout);
        if (prop.buildingLevel > 0) {
          prop.buildingLevel = (prop.buildingLevel - 1) as 0 | 1 | 2 | 3 | 4 | 5;
          affected.push(`${company.name} (-1 building)`);
        } else if (!prop.mortgaged) {
          prop.mortgaged = true;
          prop.mortgageRoundsLeft = state.rules.mortgageDurationRounds;
          affected.push(`${company.name} (mortgaged)`);
        }
      }
      events.push(
        emitEvent(
          state,
          nowMs,
          "field_destruction",
          affected.length > 0
            ? `Field Destruction hit: ${affected.join(", ")}.`
            : "Field Destruction hit no owned properties.",
          player.id,
          { affected },
        ),
      );
      finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, depth);
      return;
    }
  }
}

/**
 * Starts an economy-aware anonymous auction for `position`.
 * Opening price dynamically scales between 15% and 100% of listed price (floored at $150)
 * based on live liquidity, scarcity, sector contention, macro cycle, and rent-tax cooling.
 * Bidders wear freshly shuffled mythological masks until the gavel drops.
 */
function startAuction(
  state: GameState,
  position: number,
  reason: AuctionState["reason"],
  originPlayerId: string | null,
  resumePhase: AuctionState["resumePhase"],
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): boolean {
  const company = getCompany(position, layoutOf(state));

  // Build eligible bidder order starting right after current player (or origin player)
  const total = state.players.length;
  const startIdx =
    originPlayerId !== null
      ? Math.max(0, state.players.findIndex((p) => p.id === originPlayerId))
      : state.currentPlayerIndex;

  const eligibleOrder: string[] = [];
  for (let offset = 1; offset <= total; offset++) {
    const candidate = state.players[(startIdx + offset) % total]!;
    if (candidate.bankrupt) continue;
    if (reason === "declined" && state.rules.auctionExcludeDecliner && candidate.id === originPlayerId) {
      continue;
    }
    if (reason === "own_mortgage" && candidate.id === originPlayerId) {
      continue;
    }
    // mortgage_expired: everyone (including former owner) can bid!
    eligibleOrder.push(candidate.id);
  }

  if (eligibleOrder.length === 0) {
    events.push(
      emitEvent(
        state,
        nowMs,
        "auction_unsold",
        `Auction for ${company.name} had no eligible bidders; it remains unowned.`,
        undefined,
        { position },
      ),
    );
    if (reason === "mortgage_expired" || reason === "own_mortgage") {
      releaseMortgageAuctionProperty(state, position, originPlayerId);
    }
    return false;
  }

  const quote = computeAuctionOpeningQuote(state, position, eligibleOrder, reason, nowMs);
  const anyoneCanAfford = eligibleOrder.some((id) => (getPlayer(state, id)?.cash ?? 0) >= quote.openingBid);
  if (!anyoneCanAfford) {
    events.push(
      emitEvent(
        state,
        nowMs,
        "auction_unsold",
        `Auction for ${company.name} went unsold: no eligible bidder can afford the minimum opening price of $${quote.openingBid.toLocaleString()}.`,
        undefined,
        { position, openingBid: quote.openingBid, reason },
      ),
    );
    if (reason === "mortgage_expired" || reason === "own_mortgage") {
      releaseMortgageAuctionProperty(state, position, originPlayerId);
    }
    return false;
  }

  const masks = assignAuctionMasks(eligibleOrder, rng);

  const auction: AuctionState = {
    kind: "auction",
    position,
    reason,
    originPlayerId,
    openingBid: quote.openingBid,
    openingRatio: quote.openingRatio,
    currentBid: quote.openingBid,
    highestBidderId: null,
    eligibleOrder,
    currentBidderIndex: 0,
    passedPlayerIds: [],
    minIncrement: quote.minIncrement,
    bidCount: 0,
    economyIndex: quote.economyIndex,
    economyMood: quote.mood,
    masks,
    hasBid: false,
    deadlineMs: timerNow(state, nowMs) + state.rules.auctionBidTimerSeconds * 1000,
    resumePhase,
  };

  if (state.phase.kind === "auction") {
    state.auctionQueue.push(auction);
    return true;
  }

  state.phase = auction;
  const firstId = eligibleOrder[0]!;
  const firstPlayer = getPlayer(state, firstId);
  const firstMask = getMaskForPlayer(auction, firstId);
  const openPct = Math.round(quote.openingRatio * 100);
  events.push(
    emitEvent(
      state,
      nowMs,
      "auction_started",
      `Anonymous auction for ${company.name} (listed $${company.price.toLocaleString()})! ${formatAuctionMood(quote.mood)} · Opens at $${quote.openingBid.toLocaleString()} (${openPct}%). Min step +$${quote.minIncrement.toLocaleString()}. ${firstMask} bids first.`,
      undefined,
      {
        position,
        openingBid: quote.openingBid,
        openingRatio: quote.openingRatio,
        floorRatio: quote.floorRatio,
        minIncrement: quote.minIncrement,
        economyMood: quote.mood,
        reason,
        mask: firstMask,
        bidderName: firstPlayer?.name,
        bidderTeam: firstPlayer?.team ?? undefined,
      },
    ),
  );
  return true;
}

/**
 * An expired/own mortgage auction with no sale returns the property to the bank.
 * If the property was already transferred elsewhere (e.g. 2v2 teammate inheritance),
 * the new owner is left untouched.
 */
function releaseMortgageAuctionProperty(
  state: GameState,
  position: number,
  originPlayerId: string | null,
): void {
  const prop = state.properties[position];
  if (!prop) return;
  if (prop.ownerId !== null && prop.ownerId !== originPlayerId) return;
  prop.ownerId = null;
  prop.buildingLevel = 0;
  prop.mortgaged = false;
  prop.mortgageRoundsLeft = null;
}

/**
 * Activates the next still-valid queued auction, dropping entries whose property is
 * no longer eligible. Returns true when a new auction became the active phase.
 */
function drainAuctionQueue(
  state: GameState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): boolean {
  while (state.auctionQueue.length > 0) {
    const next = state.auctionQueue.shift()!;
    if (!isAuctionPropertyValid(state, next)) {
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          `Skipped stale queued auction for ${getCompany(next.position, layoutOf(state)).name}: the property is no longer eligible.`,
          undefined,
          { position: next.position, reason: next.reason, dropped: true },
        ),
      );
      continue;
    }

    const seen = new Set<string>();
    next.eligibleOrder = next.eligibleOrder.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      const p = getPlayer(state, id);
      if (!p || p.bankrupt) return false;
      if (next.reason === "declined" && state.rules.auctionExcludeDecliner && id === next.originPlayerId) {
        return false;
      }
      if (next.reason === "own_mortgage" && id === next.originPlayerId) return false;
      return true;
    });
    next.highestBidderId = null;
    next.hasBid = false;
    next.bidCount = 0;
    next.passedPlayerIds = [];
    next.currentBidderIndex = 0;

    if (next.eligibleOrder.length === 0) {
      if (next.reason !== "declined") {
        releaseMortgageAuctionProperty(state, next.position, next.originPlayerId);
      }
      events.push(
        emitEvent(
          state,
          nowMs,
          "auction_unsold",
          `Auction for ${getCompany(next.position, layoutOf(state)).name} had no eligible bidders; it remains unowned.`,
          undefined,
          { position: next.position },
        ),
      );
      continue;
    }

    // Re-evaluate live economy & freshly shuffle masks when queued lot opens
    const quote = computeAuctionOpeningQuote(state, next.position, next.eligibleOrder, next.reason, nowMs);
    const anyoneCanAfford = next.eligibleOrder.some(
      (id) => (getPlayer(state, id)?.cash ?? 0) >= quote.openingBid,
    );
    if (!anyoneCanAfford) {
      if (next.reason !== "declined") {
        releaseMortgageAuctionProperty(state, next.position, next.originPlayerId);
      }
      events.push(
        emitEvent(
          state,
          nowMs,
          "auction_unsold",
          `Auction for ${getCompany(next.position, layoutOf(state)).name} went unsold: no eligible bidder can afford the minimum opening price of $${quote.openingBid.toLocaleString()}.`,
          undefined,
          { position: next.position, openingBid: quote.openingBid, reason: next.reason },
        ),
      );
      continue;
    }

    next.openingBid = quote.openingBid;
    next.openingRatio = quote.openingRatio;
    next.currentBid = quote.openingBid;
    next.minIncrement = quote.minIncrement;
    next.economyIndex = quote.economyIndex;
    next.economyMood = quote.mood;
    next.masks = assignAuctionMasks(next.eligibleOrder, rng);
    next.deadlineMs = timerNow(state, nowMs) + state.rules.auctionBidTimerSeconds * 1000;
    state.phase = next;
    const nextCompany = getCompany(next.position, layoutOf(state));
    const firstId = next.eligibleOrder[0]!;
    const firstPlayer = getPlayer(state, firstId);
    const firstMask = getMaskForPlayer(next, firstId);
    const openPct = Math.round(quote.openingRatio * 100);
    events.push(
      emitEvent(
        state,
        nowMs,
        "auction_started",
        `Next anonymous auction: ${nextCompany.name} · ${formatAuctionMood(quote.mood)} · Opening at $${next.openingBid.toLocaleString()} (${openPct}%). ${firstMask} bids first.`,
        undefined,
        {
          position: next.position,
          openingBid: next.openingBid,
          openingRatio: next.openingRatio,
          floorRatio: quote.floorRatio,
          minIncrement: next.minIncrement,
          economyMood: quote.mood,
          reason: next.reason,
          mask: firstMask,
          bidderName: firstPlayer?.name,
          bidderTeam: firstPlayer?.team ?? undefined,
        },
      ),
    );
    return true;
  }
  return false;
}

/** Resumes the interrupted phase after an auction (and every queued auction) resolves. */
function resumeAfterAuction(
  state: GameState,
  resumePhase: AuctionState["resumePhase"],
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
): void {
  if (resumePhase === "post_roll") {
    // Leave the auction phase before resolving an M1 bonus move / landing decisions.
    state.phase = { kind: "post_roll" };
    const current = getCurrentPlayer(state);
    finishLandingOrRunM1(state, current, state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
    return;
  }
  state.pendingM1PlayerId = null;
  const current = getCurrentPlayer(state);
  state.phase = { kind: current.inJail ? "jail_turn" : "pre_roll" };
}

/**
 * Removes a player from the active auction and all queued auctions after bankruptcy/surrender.
 * Adjusts bidder order, voids an invalid highest bid, and finalizes when nobody can bid.
 */
function removePlayerFromAuctions(
  state: GameState,
  playerId: string,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
): void {
  pruneQueuedAuctionsForPlayer(state, playerId);
  if (state.phase.kind !== "auction") return;
  const auction = state.phase;

  // The property itself became ineligible (e.g. its owner went bankrupt during an expired-mortgage auction).
  if (!isAuctionPropertyValid(state, auction)) {
    auction.highestBidderId = null;
    auction.hasBid = false;
    auction.currentBid = auction.openingBid;
    finalizeAuction(state, auction, nowMs, events, rng);
    return;
  }

  const wasHighest = auction.highestBidderId === playerId;
  const idx = auction.eligibleOrder.indexOf(playerId);
  if (idx === -1 && !wasHighest) {
    // Not a participant (excluded decliner or already passed): leave the bid clock alone.
    return;
  }
  if (wasHighest) {
    auction.highestBidderId = null;
    auction.hasBid = false;
    auction.currentBid = auction.openingBid;
  }

  if (idx !== -1 || wasHighest) {
    events.push(
      emitEvent(
        state,
        nowMs,
        "info",
        `${getPlayer(state, playerId)?.name ?? playerId} is no longer active in the auction.`,
        playerId,
        { position: auction.position },
      ),
    );
  }
  if (idx !== -1) {
    auction.eligibleOrder.splice(idx, 1);
    if (idx < auction.currentBidderIndex) auction.currentBidderIndex -= 1;
  }

  if (auction.highestBidderId !== null && !auction.eligibleOrder.includes(auction.highestBidderId)) {
    auction.highestBidderId = null;
    auction.hasBid = false;
    auction.currentBid = auction.openingBid;
  }

  if (auction.eligibleOrder.length === 0) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return;
  }
  if (auction.eligibleOrder.length === 1 && auction.hasBid) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return;
  }

  if (auction.currentBidderIndex >= auction.eligibleOrder.length) auction.currentBidderIndex = 0;
  if (auction.currentBidderIndex < 0) auction.currentBidderIndex = 0;
  auction.deadlineMs = timerNow(state, nowMs) + state.rules.auctionBidTimerSeconds * 1000;
}

/** Self-heals an active auction that still lists missing/bankrupt bidders. */
function sanitizeActiveAuction(state: GameState, nowMs: number, rng: Rng, events: GameEvent[]): void {
  if (state.phase.kind !== "auction") return;
  const inactive = state.phase.eligibleOrder.filter((id) => {
    const p = getPlayer(state, id);
    return !p || p.bankrupt;
  });
  for (const id of inactive) {
    if (state.phase.kind !== "auction") return;
    removePlayerFromAuctions(state, id, nowMs, rng, events);
  }
  if (state.phase.kind !== "auction") return;
  const auction = state.phase;
  if (auction.eligibleOrder.length === 0) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return;
  }
  if (auction.currentBidderIndex < 0 || auction.currentBidderIndex >= auction.eligibleOrder.length) {
    auction.currentBidderIndex =
      ((auction.currentBidderIndex % auction.eligibleOrder.length) + auction.eligibleOrder.length) %
      auction.eligibleOrder.length;
  }
}

/**
 * Awards a free one-time +1 level bonus to every unmortgaged property in `group`
 * the FIRST time a player completes that buildable color set during a match.
 * Guarded by `state.setBonusAwardedGroups` to prevent sell/trade ping-pong exploits.
 */
function maybeAwardSetCompletionBonus(
  state: GameState,
  playerId: string,
  group: PropertyGroupId,
  nowMs: number,
  events: GameEvent[],
): void {
  if (!state.rules.setCompletionBonusEnabled) return;
  const info = getGroupsFor(layoutOf(state))[group];
  if (!info.buildable || info.buildCost === null) return;
  if (state.setBonusAwardedGroups.includes(group)) return;
  if (!ownsFullGroup(state.properties, playerId, group, layoutOf(state))) return;
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return;

  state.setBonusAwardedGroups.push(group);
  const upgraded: Array<{ position: number; name: string; buildingLevel: number }> = [];
  for (const pos of info.positions) {
    const prop = state.properties[pos]!;
    if (prop.mortgaged || prop.buildingLevel >= 5) continue;
    prop.buildingLevel = Math.min(5, prop.buildingLevel + 1) as 0 | 1 | 2 | 3 | 4 | 5;
    upgraded.push({ position: pos, name: getCompany(pos, layoutOf(state)).name, buildingLevel: prop.buildingLevel });
  }
  events.push(
    emitEvent(
      state,
      nowMs,
      "set_bonus_awarded",
      upgraded.length > 0
        ? `${player.name} completed ${info.name}! Free +1 level bonus awarded to ${upgraded.map((u) => `${u.name} (Lv ${u.buildingLevel})`).join(", ")}.`
        : `${player.name} completed ${info.name}! (No eligible unmortgaged properties below Corporation for the bonus.)`,
      player.id,
      { group, upgraded },
    ),
  );
}

function finalizeAuction(
  state: GameState,
  auction: AuctionState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng,
): void {
  const company = getCompany(auction.position, layoutOf(state));
  const prop = state.properties[auction.position]!;
  let sold = false;

  if (auction.highestBidderId) {
    const winner = getPlayer(state, auction.highestBidderId);
    const winnerMask = getMaskForPlayer(auction, auction.highestBidderId);
    if (winner && !winner.bankrupt) {
      if (winner.cash >= auction.currentBid) {
        winner.cash -= auction.currentBid;
        prop.ownerId = winner.id;
        prop.buildingLevel = 0;
        prop.mortgaged = false;
        prop.mortgageRoundsLeft = null;
        sold = true;
        events.push(
          emitEvent(
            state,
            nowMs,
            "auction_won",
            `${winnerMask} unmasked: ${winner.name} won ${company.name} for $${auction.currentBid.toLocaleString()}!`,
            winner.id,
            { position: auction.position, amount: auction.currentBid, mask: winnerMask },
          ),
        );
        maybeAwardSetCompletionBonus(state, winner.id, company.group, nowMs, events);
      } else {
        const paid = chargePayment(
          state,
          winner,
          null,
          auction.currentBid,
          `Auction win: ${company.name}`,
          false,
          nowMs,
          events,
          {
            type: "auction_win",
            position: auction.position,
            auctionOriginPlayerId: auction.originPlayerId,
            reason: auction.reason,
            resumePhase: auction.resumePhase,
          },
        );
        if (!paid && state.phase.kind === "debt") {
          // Park queued auctions with the debt so no queue sits outside an auction phase.
          if (state.auctionQueue.length > 0 && state.phase.onResolved.type === "auction_win") {
            state.phase.onResolved.queuedAuctions = state.auctionQueue;
            state.auctionQueue = [];
          }
          return;
        }
        if (paid) {
          prop.ownerId = winner.id;
          prop.buildingLevel = 0;
          prop.mortgaged = false;
          prop.mortgageRoundsLeft = null;
          sold = true;
          events.push(
            emitEvent(
              state,
              nowMs,
              "auction_won",
              `${winnerMask} unmasked: ${winner.name} won ${company.name} for $${auction.currentBid.toLocaleString()}!`,
              winner.id,
              { position: auction.position, amount: auction.currentBid, mask: winnerMask },
            ),
          );
          maybeAwardSetCompletionBonus(state, winner.id, company.group, nowMs, events);
        }
      }
    }
  }

  if (state.phase.kind === "game_over") {
    state.auctionQueue = [];
    return;
  }

  if (!sold) {
    if (auction.reason === "mortgage_expired" || auction.reason === "own_mortgage") {
      releaseMortgageAuctionProperty(state, auction.position, auction.originPlayerId);
    }
    events.push(
      emitEvent(
        state,
        nowMs,
        "auction_unsold",
        auction.highestBidderId
          ? `Auction for ${company.name} ended without a sale; the winner could not complete payment.`
          : `No bids placed for ${company.name}. It remains unowned.`,
        undefined,
        { position: auction.position },
      ),
    );
  }

  // Drain queued auctions (e.g. multiple expired mortgages on the same round tick)
  if (!drainAuctionQueue(state, nowMs, events, rng)) {
    resumeAfterAuction(state, auction.resumePhase, nowMs, rng, events);
  }
  settleIfCurrentBankrupt(state, nowMs, events);
  expireInvalidTrades(state, nowMs, events);
}

function getNoTargetMessage(cardId: InteractiveMysteryCardId): string {
  switch (cardId) {
    case "self_demolition":
    case "cataclysm":
      return "Saved by your luck! No built properties on this ring could be demolished.";
    case "self_level_up":
      return "Unlucky break! None of your properties can be upgraded right now.";
    case "opponent_demolition":
      return "Blame your luck! No other player has an upgraded property yet.";
    case "opponent_level_up":
      return "Blame your luck! No other player has a property that can be upgraded.";
    case "shared_cash_gift":
    case "nebula_swap":
    case "cast_out_rim":
      return "No other active player available for this card.";
  }
}

/** Resolves an interactive Gamermon Mystery card target choice. */
export function resolveMysteryChoice(
  state: GameState,
  playerId: string,
  target: { targetPlayerId?: string; position?: number },
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "mystery_choice") return fail("No Mystery card choice is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your Mystery card choice.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Invalid player.");

  const { cardId, eligiblePlayerIds, eligiblePositions, diceTotal } = state.phase;
  const events: GameEvent[] = [];

  if (cardId === "shared_cash_gift") {
    const recipientId = target.targetPlayerId;
    if (!recipientId || !eligiblePlayerIds.includes(recipientId)) {
      return fail("Choose a valid active player to share the gift with.");
    }
    const recipient = getPlayer(state, recipientId);
    if (!recipient || recipient.bankrupt) return fail("Selected player is no longer active.");
    const amount = state.rules.sharedCashGiftAmount;
    player.cash += amount;
    recipient.cash += amount;
    events.push(
      emitEvent(
        state,
        nowMs,
        "mystery_choice_resolved",
        `${player.name} shared a $${amount.toLocaleString()} gift with ${recipient.name}! Both received $${amount.toLocaleString()}.`,
        player.id,
        { cardId, recipientId, amount },
      ),
    );
  } else if (cardId === "cast_out_rim") {
    const victimId = target.targetPlayerId;
    if (!victimId || !eligiblePlayerIds.includes(victimId)) {
      return fail("Choose a valid active player to cast out.");
    }
    const victim = getPlayer(state, victimId);
    if (!victim || victim.bankrupt) return fail("Selected player is no longer active.");
    const fromPos = victim.position;
    victim.position = POSITION_GO;
    if (victim.inJail) {
      victim.inJail = false;
      victim.jailAttempts = 0;
    }
    events.push(
      emitEvent(
        state,
        nowMs,
        "player_moved",
        `${player.name} cast ${victim.name} out to Outer Ring GO (#0)!`,
        victim.id,
        { from: fromPos, to: POSITION_GO, cardId },
      ),
    );
  } else if (cardId === "nebula_swap") {
    const swapId = target.targetPlayerId;
    if (!swapId || !eligiblePlayerIds.includes(swapId)) {
      return fail("Choose a valid active rival to swap positions with.");
    }
    const rival = getPlayer(state, swapId);
    if (!rival || rival.bankrupt) return fail("Selected player is no longer active.");
    const myFrom = player.position;
    const rivalFrom = rival.position;
    player.position = rivalFrom;
    rival.position = myFrom;
    if (player.inJail) {
      player.inJail = false;
      player.jailAttempts = 0;
    }
    if (rival.inJail) {
      rival.inJail = false;
      rival.jailAttempts = 0;
    }
    checkMobiusRingUnlock(state, player.position, player, nowMs, events);
    checkMobiusRingUnlock(state, rival.position, rival, nowMs, events);
    events.push(
      emitEvent(
        state,
        nowMs,
        "mystery_choice_resolved",
        `${player.name} swapped positions with ${rival.name} across the spiral!`,
        player.id,
        { cardId, targetPlayerId: rival.id, from: myFrom, to: rivalFrom },
      ),
    );
    events.push(
      emitEvent(state, nowMs, "player_moved", `${player.name} warped to #${player.position}.`, player.id, {
        from: myFrom,
        to: player.position,
      }),
    );
    events.push(
      emitEvent(state, nowMs, "player_moved", `${rival.name} warped to #${rival.position}.`, rival.id, {
        from: rivalFrom,
        to: rival.position,
      }),
    );
  } else {
    const layout = layoutOf(state);
    const pos = target.position;
    if (pos === undefined || !isValidBoardPosition(pos, layout) || !eligiblePositions.includes(pos)) {
      return fail("Choose a valid highlighted property for this Mystery card.");
    }
    const prop = state.properties[pos]!;
    const company = getCompany(pos, layout);
    const owner = prop.ownerId ? getPlayer(state, prop.ownerId) : undefined;
    if (cardId === "self_level_up" || cardId === "opponent_level_up") {
      // Bypasses Logic 1 cap intentionally; capped strictly at Corporation (Lv 5).
      prop.buildingLevel = Math.min(5, prop.buildingLevel + 1) as 0 | 1 | 2 | 3 | 4 | 5;
      const tier = prop.buildingLevel === 5 ? "a Corporation" : `level ${prop.buildingLevel}`;
      events.push(
        emitEvent(
          state,
          nowMs,
          "mystery_choice_resolved",
          `${player.name} upgraded ${owner ? `${owner.name}'s ` : ""}${company.name} to ${tier} for free!`,
          player.id,
          { cardId, position: pos, ownerId: prop.ownerId, buildingLevel: prop.buildingLevel },
        ),
      );
    } else {
      prop.buildingLevel = Math.max(0, prop.buildingLevel - 1) as 0 | 1 | 2 | 3 | 4 | 5;
      events.push(
        emitEvent(
          state,
          nowMs,
          "mystery_choice_resolved",
          `${player.name} demolished 1 level on ${owner ? `${owner.name}'s ` : ""}${company.name} (now level ${prop.buildingLevel}).`,
          player.id,
          { cardId, position: pos, ownerId: prop.ownerId, buildingLevel: prop.buildingLevel },
        ),
      );
    }
  }

  state.phase = { kind: "post_roll" };
  finishLandingOrRunM1(state, player, diceTotal, nowMs, rng, events, 1);
  return settleAndOk(state, nowMs, events);
}

/** Rolls the dice for the current player (either normal pre_roll or attempting doubles in Jail). */
export function rollDice(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const player = getCurrentPlayer(state);
  if (player.id !== playerId) return fail("It is not your turn.");
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  if (state.phase.kind !== "pre_roll" && state.phase.kind !== "jail_turn") {
    return fail(`Cannot roll dice during phase "${state.phase.kind}".`);
  }

  const events: GameEvent[] = [];
  state.pendingM1PlayerId = null;
  player.consecutiveTimeouts = 0;

  const isJailRoll = state.phase.kind === "jail_turn";
  const roll = rollHybridDiceValues(state, isJailRoll ? false : isSpeedDieActive(state), rng);
  state.lastRoll = roll;
  const diceLabel = [roll.die1, roll.die2, ...(roll.extraDice ?? [])].join(" + ");
  const speedText = !isJailRoll && roll.speedDie ? ` + Speed Die [${roll.speedDie.toUpperCase()}]` : "";
  events.push(
    emitEvent(
      state,
      nowMs,
      "dice_rolled",
      `${player.name} rolled ${diceLabel}${speedText}${isJailRoll ? " in Jail" : ""}${roll.isQuad ? " (QUAD BREAK!)" : roll.isTriple ? " (TRIPLE!)" : roll.isDoubles ? " (DOUBLES!)" : ""}.`,
      player.id,
      { roll, isJailRoll },
    ),
  );

  // If Reroll Charges are enabled, player holds one, and this is NOT a timeout auto-roll, offer a snappy push-your-luck decision.
  if (state.rules.rerollChargesEnabled && player.rerollCharges > 0 && !state.turnTimeoutCharged) {
    state.phase = {
      kind: "reroll_decision",
      playerId: player.id,
      roll,
      isJailRoll,
      deadlineMs: nowMs + state.rules.rerollDecisionSeconds * 1000,
    };
    return settleAndOk(state, nowMs, events);
  }

  applyRolledMove(state, player, roll, isJailRoll, nowMs, rng, events);
  return settleAndOk(state, nowMs, events);
}

/** Keeps the current roll during a `reroll_decision` phase and executes the move. */
export function acceptRoll(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "reroll_decision") return fail("No reroll decision is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your reroll decision.");

  const player = getCurrentPlayer(state);
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");

  const { roll, isJailRoll } = state.phase;
  const events: GameEvent[] = [
    emitEvent(state, nowMs, "reroll_skipped", `${player.name} kept the roll (${roll.total}).`, player.id, {
      roll,
    }),
  ];
  state.phase = { kind: isJailRoll ? "jail_turn" : "pre_roll" };
  applyRolledMove(state, player, roll, isJailRoll, nowMs, rng, events);
  return settleAndOk(state, nowMs, events);
}

/** Spends 1 Reroll Charge to discard the pending roll and immediately apply a new roll. */
export function useRerollCharge(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "reroll_decision") return fail("No reroll decision is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your reroll decision.");

  const player = getCurrentPlayer(state);
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  if (player.rerollCharges <= 0) return fail("You have no Reroll Charges left.");

  const { roll: previousRoll, isJailRoll } = state.phase;
  player.rerollCharges -= 1;

  const newRoll = rollHybridDiceValues(state, isJailRoll ? false : isSpeedDieActive(state), rng);
  state.lastRoll = newRoll;
  const speedText = !isJailRoll && newRoll.speedDie ? ` + Speed Die [${newRoll.speedDie.toUpperCase()}]` : "";
  const events: GameEvent[] = [
    emitEvent(
      state,
      nowMs,
      "reroll_used",
      `${player.name} spent a Reroll Charge (⚡) to reroll ${previousRoll.total} → ${newRoll.die1} + ${newRoll.die2}${speedText}${newRoll.isTriple ? " (TRIPLE!)" : newRoll.isDoubles ? " (DOUBLES!)" : ""}!`,
      player.id,
      { previousRoll, roll: newRoll, isJailRoll },
    ),
  ];

  // Must accept the new roll.
  state.phase = { kind: isJailRoll ? "jail_turn" : "pre_roll" };
  applyRolledMove(state, player, newRoll, isJailRoll, nowMs, rng, events);
  return settleAndOk(state, nowMs, events);
}

function applyRolledMove(
  state: GameState,
  player: PlayerState,
  roll: DiceRoll,
  isJailRoll: boolean,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
): void {
  if (isJailRoll) {
    if (roll.isDoubles) {
      player.inJail = false;
      player.jailAttempts = 0;
      state.extraTurnGranted = false; // escaping Jail on doubles grants NO extra turn
      events.push(
        emitEvent(state, nowMs, "escaped_jail", `${player.name} rolled doubles and escaped Jail!`, player.id),
      );
      if (roll.isQuad) {
        player.cash += 3000;
        events.push(
          emitEvent(state, nowMs, "info", `QUAD BREAK! ${player.name} rolled 4-of-a-kind and earned a +$3,000 bonus!`, player.id, { bonus: 3000 }),
        );
      }
      const jailSteps = roll.diceCount && roll.diceCount >= 3 ? roll.total : roll.die1 + roll.die2;
      const move = advanceBy(player.position, jailSteps, layoutOf(state));
      moveAndResolve(state, player, move.position, move.passedGo, roll.total, nowMs, rng, events);
      return;
    }

    player.jailAttempts += 1;
    if (player.jailAttempts >= 3) {
      events.push(
        emitEvent(
          state,
          nowMs,
          "jail_roll_failed",
          `${player.name} failed 3 Jail roll attempts and must pay the $${state.rules.jailFine.toLocaleString()} fine.`,
          player.id,
        ),
      );
      const paid = chargePayment(
        state,
        player,
        null,
        state.rules.jailFine,
        "Mandatory Jail fine",
        false,
        nowMs,
        events,
        { type: "after_jail_mandatory_fine", dice: roll },
      );
      if (paid) {
        player.inJail = false;
        player.jailAttempts = 0;
        const jailSteps = roll.diceCount && roll.diceCount >= 3 ? roll.total : roll.die1 + roll.die2;
        const move = advanceBy(player.position, jailSteps, layoutOf(state));
        moveAndResolve(state, player, move.position, move.passedGo, roll.total, nowMs, rng, events);
      }
      return;
    }

    events.push(
      emitEvent(
        state,
        nowMs,
        "jail_roll_failed",
        `${player.name} stayed in Jail (attempt ${player.jailAttempts}/3).`,
        player.id,
      ),
    );
    state.phase = { kind: "post_roll" };
    return;
  }

  // Triple on Speed Die lets you jump anywhere on the board (does NOT count as doubles)
  if (roll.isTriple && roll.speedDie !== null) {
    player.consecutiveDoubles = 0;
    state.extraTurnGranted = false;
    state.phase = { kind: "speed_triple_choice", playerId: player.id };
    return;
  }

  // Möbius Era II/III (3d6 / 4d6) extra-turn rules (exact probabilities!)
  if (roll.diceCount && roll.diceCount >= 3) {
    if (roll.isDoubles && player.consecutiveDoubles < 1) {
      player.consecutiveDoubles += 1;
      state.extraTurnGranted = true;
    } else {
      player.consecutiveDoubles = 0;
      state.extraTurnGranted = false;
    }
    if (roll.isQuad) {
      player.cash += 3000;
      events.push(
        emitEvent(
          state,
          nowMs,
          "info",
          `${player.name} hit a QUAD BREAK (4-of-a-kind, 0.46%!) — Star Stream awards +$3,000 bonus!`,
          player.id,
          { amount: 3000, isQuad: true },
        ),
      );
    }
  } else if (roll.isDoubles) {
    player.consecutiveDoubles += 1;
    if (player.consecutiveDoubles >= 3) {
      sendToJail(state, player, "rolled doubles 3 times in a row", nowMs, events);
      return;
    }
    state.extraTurnGranted = true;
  } else {
    player.consecutiveDoubles = 0;
    state.extraTurnGranted = false;
  }

  if (roll.speedDie === "bus") {
    state.phase = {
      kind: "speed_bus_choice",
      playerId: player.id,
      die1: roll.die1,
      die2: roll.die2,
    };
    return;
  }

  if (roll.speedDie === "m1") {
    state.pendingM1PlayerId = player.id;
  }

  const move = advanceBy(player.position, roll.total, layoutOf(state));
  moveAndResolve(state, player, move.position, move.passedGo, roll.total, nowMs, rng, events);
}

/** Resolves Speed Die BUS choice: move die1, die2, or their sum. */
export function chooseSpeedBusMove(
  state: GameState,
  playerId: string,
  choice: "die1" | "die2" | "sum",
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "speed_bus_choice") return fail("No BUS choice is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your BUS choice.");

  const player = getCurrentPlayer(state);
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  const steps =
    choice === "die1"
      ? state.phase.die1
      : choice === "die2"
        ? state.phase.die2
        : state.phase.die1 + state.phase.die2;

  const events: GameEvent[] = [
    emitEvent(state, nowMs, "info", `${player.name} chose BUS move: ${steps} spaces.`, player.id, {
      choice,
      steps,
    }),
  ];
  const move = advanceBy(player.position, steps, layoutOf(state));
  moveAndResolve(state, player, move.position, move.passedGo, steps, nowMs, rng, events);
  return settleAndOk(state, nowMs, events);
}

/** Resolves Speed Die Triple choice: jump to any board space (0..39). */
export function chooseSpeedTripleTarget(
  state: GameState,
  playerId: string,
  targetPosition: number,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "speed_triple_choice") return fail("No Triple jump choice is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your Triple choice.");
  const bSize = getBoardSizeFor(layoutOf(state));
  if (!Number.isInteger(targetPosition) || targetPosition < 0 || targetPosition >= bSize) {
    return fail(`Target position must be an integer between 0 and ${bSize - 1}.`);
  }

  const player = getCurrentPlayer(state);
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  const events: GameEvent[] = [];
  const move = advanceTo(player.position, targetPosition, layoutOf(state));
  moveAndResolve(
    state,
    player,
    move.position,
    move.passedGo,
    state.lastRoll?.total ?? 0,
    nowMs,
    rng,
    events,
  );
  return settleAndOk(state, nowMs, events);
}

/** Purchases the unowned company the current player landed on. */
export function buyProperty(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "buy_decision") return fail("No property purchase decision is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your purchase decision.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this game.");
  const company = getCompany(state.phase.position, layoutOf(state));
  if (player.cash < state.phase.price) {
    return fail(`Insufficient cash ($${player.cash.toLocaleString()} < $${state.phase.price.toLocaleString()}).`);
  }

  player.cash -= state.phase.price;
  const prop = state.properties[company.position]!;
  prop.ownerId = player.id;
  prop.buildingLevel = 0;
  prop.mortgaged = false;
  prop.mortgageRoundsLeft = null;

  const events = [
    emitEvent(
      state,
      nowMs,
      "property_bought",
      `${player.name} bought ${company.name} for $${state.phase.price.toLocaleString()}.`,
      player.id,
      { position: company.position, price: state.phase.price },
    ),
  ];
  maybeAwardSetCompletionBonus(state, player.id, company.group, nowMs, events);

  // Resume the Mr. Monopoly bonus move for the same player, if this landing opened a decision.
  finishLandingOrRunM1(state, player, state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
  return settleAndOk(state, nowMs, events);
}

/** Declines buying the unowned company, starting a round-robin auction at 10% of listed price. */
export function declineProperty(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "buy_decision") return fail("No property purchase decision is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your purchase decision.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this game.");
  const position = state.phase.position;
  const company = getCompany(position, layoutOf(state));

  const events = [
    emitEvent(
      state,
      nowMs,
      "property_declined",
      `${player.name} declined to buy ${company.name}. Sending to auction!`,
      player.id,
      { position },
    ),
  ];

  const started = startAuction(state, position, "declined", player.id, "post_roll", nowMs, events, rng);
  if (!started) {
    finishLandingOrRunM1(state, player, state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
  }
  return settleAndOk(state, nowMs, events);
}

/**
 * Places a bid during an active anonymous economy-scaled auction.
 * Supports either an explicit amount (`{ amount }`) or the dynamic minimum step (`{ increment }`).
 * On the very first bid (`hasBid === false`), the player may bid `openingBid` or higher.
 */
export function placeAuctionBid(
  state: GameState,
  playerId: string,
  bid: { increment: number } | { amount: number },
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "auction") return fail("No auction is currently active.");

  const preEvents: GameEvent[] = [];
  sanitizeActiveAuction(state, nowMs, rng, preEvents);
  if (state.phase.kind !== "auction") {
    settleIfCurrentBankrupt(state, nowMs, preEvents);
    expireInvalidTrades(state, nowMs, preEvents);
    return ok(preEvents);
  }

  const auction = state.phase;
  const currentBidderId = auction.eligibleOrder[auction.currentBidderIndex];
  if (currentBidderId !== playerId) return fail("It is not your turn to bid.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this auction.");
  if (!auction.eligibleOrder.includes(playerId)) return fail("Player is not active in this auction.");

  let targetAmount: number;
  if ("increment" in bid) {
    if (!Number.isInteger(bid.increment) || bid.increment < auction.minIncrement) {
      return fail(`Minimum increment is +$${auction.minIncrement.toLocaleString()}.`);
    }
    targetAmount = auction.currentBid + bid.increment;
  } else {
    if (!Number.isInteger(bid.amount) || bid.amount <= 0) {
      return fail("Bid amount must be a positive integer.");
    }
    if (!state.rules.auctionAllowCustomBid) {
      return fail("Custom bid amounts are disabled; use the minimum increment bid.");
    }
    targetAmount = bid.amount;
  }

  const minAllowed = auction.hasBid ? auction.currentBid + auction.minIncrement : auction.openingBid;
  if (targetAmount < minAllowed) {
    return fail(`Bid must be at least $${minAllowed.toLocaleString()}.`);
  }

  if (player.cash < targetAmount) {
    return fail(`Insufficient cash to bid $${targetAmount.toLocaleString()} (you have $${player.cash.toLocaleString()}).`);
  }

  const company = getCompany(auction.position, layoutOf(state));
  auction.currentBid = targetAmount;
  auction.highestBidderId = player.id;
  auction.hasBid = true;
  auction.bidCount += 1;
  // minIncrement stays fixed at the friendly economy-picked step for the entire auction.

  const bidderMask = getMaskForPlayer(auction, player.id);
  const events: GameEvent[] = [
    ...preEvents,
    emitEvent(
      state,
      nowMs,
      "auction_bid",
      `${bidderMask} bid $${targetAmount.toLocaleString()} for ${company.name}.`,
      undefined,
      {
        position: auction.position,
        amount: targetAmount,
        nextMinIncrement: auction.minIncrement,
        mask: bidderMask,
        bidderName: player.name,
        bidderTeam: player.team ?? undefined,
      },
    ),
  ];

  // If only one eligible bidder remains, they win immediately
  if (auction.eligibleOrder.length === 1) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return settleAndOk(state, nowMs, events);
  }

  auction.currentBidderIndex = (auction.currentBidderIndex + 1) % auction.eligibleOrder.length;
  auction.deadlineMs = timerNow(state, nowMs) + state.rules.auctionBidTimerSeconds * 1000;
  return settleAndOk(state, nowMs, events);
}

/** Passes during an active round-robin auction, leaving the bidding for this property. */
export function passAuction(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "auction") return fail("No auction is currently active.");

  const preEvents: GameEvent[] = [];
  sanitizeActiveAuction(state, nowMs, rng, preEvents);
  if (state.phase.kind !== "auction") {
    settleIfCurrentBankrupt(state, nowMs, preEvents);
    expireInvalidTrades(state, nowMs, preEvents);
    return ok(preEvents);
  }

  const auction = state.phase;
  const currentBidderId = auction.eligibleOrder[auction.currentBidderIndex];
  if (currentBidderId !== playerId) {
    if (preEvents.length > 0) {
      settleIfCurrentBankrupt(state, nowMs, preEvents);
      expireInvalidTrades(state, nowMs, preEvents);
      return ok(preEvents);
    }
    return fail("It is not your turn to bid or pass.");
  }

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this auction.");
  if (!auction.eligibleOrder.includes(playerId)) return fail("Player is not active in this auction.");
  auction.passedPlayerIds.push(playerId);
  auction.eligibleOrder.splice(auction.currentBidderIndex, 1);

  const passerMask = getMaskForPlayer(auction, playerId);
  const events: GameEvent[] = [
    ...preEvents,
    emitEvent(state, nowMs, "auction_passed", `${passerMask} passed in the auction.`, undefined, {
      position: auction.position,
      mask: passerMask,
      bidderName: player.name,
      bidderTeam: player.team ?? undefined,
    }),
  ];

  if (auction.eligibleOrder.length === 0) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return settleAndOk(state, nowMs, events);
  }

  if (auction.eligibleOrder.length === 1 && auction.hasBid) {
    finalizeAuction(state, auction, nowMs, events, rng);
    return settleAndOk(state, nowMs, events);
  }

  auction.currentBidderIndex = auction.currentBidderIndex % auction.eligibleOrder.length;
  auction.deadlineMs = timerNow(state, nowMs) + state.rules.auctionBidTimerSeconds * 1000;
  return settleAndOk(state, nowMs, events);
}

/** Resolves a Surprise Auction sealed-bid round once all bids are in or timer expires. */
function finalizeSealedAuction(
  state: GameState,
  auction: SealedAuctionState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng,
): void {
  const company = getCompany(auction.position, layoutOf(state));
  const prop = state.properties[auction.position]!;

  // Gather active valid numeric bids & format reveal summary
  const validBids: Array<{ playerId: string; amount: number }> = [];
  const revealParts: string[] = [];
  for (const id of auction.eligiblePlayerIds) {
    const p = getPlayer(state, id);
    if (!p || p.bankrupt) continue;
    const sub = auction.submissions[id];
    if (typeof sub === "number" && sub >= auction.openingBid && p.cash >= sub) {
      validBids.push({ playerId: id, amount: sub });
      revealParts.push(`${p.name} $${sub.toLocaleString()}`);
    } else {
      revealParts.push(`${p.name} passed`);
    }
  }

  if (validBids.length === 0) {
    events.push(
      emitEvent(
        state,
        nowMs,
        "auction_unsold",
        `Surprise Auction for ${company.name} ended with no winning bid (${revealParts.join(" · ")}). It stays unowned.`,
        undefined,
        { position: auction.position, surprise: true },
      ),
    );
    if (auction.resumePhase === "post_roll" && state.phase.kind !== "game_over") {
      state.phase = { kind: "post_roll" };
      finishLandingOrRunM1(state, getCurrentPlayer(state), state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
    } else {
      state.phase = { kind: auction.resumePhase };
    }
    return;
  }

  const maxBid = Math.max(...validBids.map((b) => b.amount));
  const leaders = validBids.filter((b) => b.amount === maxBid);
  const winnerEntry =
    leaders.length === 1 ? leaders[0]! : leaders[randomIntUnbiased(rng, 0, leaders.length - 1)]!;
  const winner = getPlayer(state, winnerEntry.playerId)!;
  const tieNote = leaders.length > 1 ? " (won tie-break)" : "";

  winner.cash -= winnerEntry.amount;
  prop.ownerId = winner.id;
  prop.buildingLevel = 0;
  prop.mortgaged = false;
  prop.mortgageRoundsLeft = null;

  events.push(
    emitEvent(
      state,
      nowMs,
      "auction_won",
      `Surprise Auction revealed for ${company.name}! ${revealParts.join(" · ")} → ${winner.name} wins for $${winnerEntry.amount.toLocaleString()}${tieNote}!`,
      winner.id,
      { position: auction.position, amount: winnerEntry.amount, surprise: true },
    ),
  );
  maybeAwardSetCompletionBonus(state, winner.id, company.group, nowMs, events);
  if (auction.resumePhase === "post_roll" && state.phase.kind !== "game_over") {
    state.phase = { kind: "post_roll" };
    finishLandingOrRunM1(state, getCurrentPlayer(state), state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
  } else {
    state.phase = { kind: auction.resumePhase };
  }
}

/** Submits a single secret bid (or pass) during a Surprise Auction sealed-bid round. */
export function submitSealedBid(
  state: GameState,
  playerId: string,
  bid: { amount: number } | { pass: true },
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "sealed_auction") return fail("No Surprise Auction is active.");

  const auction = state.phase;
  if (!auction.eligiblePlayerIds.includes(playerId)) {
    return fail("You are not eligible for this Surprise Auction.");
  }
  if (auction.submissions[playerId] !== undefined) {
    return fail("You already submitted your secret bid.");
  }
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) {
    return fail("Player is not active.");
  }

  if ("pass" in bid) {
    auction.submissions[playerId] = "pass";
  } else {
    if (!Number.isInteger(bid.amount) || bid.amount < auction.openingBid) {
      return fail(`Secret bid must be at least $${auction.openingBid.toLocaleString()}.`);
    }
    if (bid.amount > player.cash) {
      return fail(`Insufficient cash to bid $${bid.amount.toLocaleString()} (you have $${player.cash.toLocaleString()}).`);
    }
    auction.submissions[playerId] = bid.amount;
  }

  const events: GameEvent[] = [
    emitEvent(
      state,
      nowMs,
      "sealed_auction_submitted",
      `A secret bid was locked in for ${getCompany(auction.position, layoutOf(state)).name}.`,
      undefined,
      { position: auction.position, surprise: true },
    ),
  ];

  // Prune eliminated players and check if everyone active has locked in!
  auction.eligiblePlayerIds = auction.eligiblePlayerIds.filter((id) => {
    const p = getPlayer(state, id);
    return p !== undefined && !p.bankrupt;
  });
  const allSubmitted = auction.eligiblePlayerIds.every(
    (id) => auction.submissions[id] !== undefined,
  );
  if (allSubmitted) {
    finalizeSealedAuction(state, auction, nowMs, events, rng);
  }
  return settleAndOk(state, nowMs, events);
}

/** Pays voluntary $500 fine to leave Jail before rolling. */
export function payJailFine(state: GameState, playerId: string, nowMs = Date.now()): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "jail_turn") return fail("You are not on a Jail turn.");

  const player = getCurrentPlayer(state);
  if (player.id !== playerId) return fail("It is not your turn.");
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  if (player.cash < state.rules.jailFine) {
    return fail(`Insufficient cash to pay the $${state.rules.jailFine.toLocaleString()} fine.`);
  }

  player.cash -= state.rules.jailFine;
  player.inJail = false;
  player.jailAttempts = 0;
  state.phase = { kind: "pre_roll" };

  return ok([
    emitEvent(
      state,
      nowMs,
      "escaped_jail",
      `${player.name} paid $${state.rules.jailFine.toLocaleString()} and left Jail.`,
      player.id,
    ),
  ]);
}

/** Uses a Get Out of Jail Free card before rolling. */
export function useJailFreeCard(state: GameState, playerId: string, nowMs = Date.now()): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "jail_turn") return fail("You are not on a Jail turn.");

  const player = getCurrentPlayer(state);
  if (player.id !== playerId) return fail("It is not your turn.");
  if (player.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  if (player.getOutOfJailFreeCards <= 0) {
    return fail("You do not hold a Get Out of Jail Free card.");
  }

  player.getOutOfJailFreeCards -= 1;
  returnJailCardToDiscard(state, 1);
  player.inJail = false;
  player.jailAttempts = 0;
  state.phase = { kind: "pre_roll" };

  return ok([
    emitEvent(
      state,
      nowMs,
      "escaped_jail",
      `${player.name} used a Get Out of Jail Free card and left Jail.`,
      player.id,
    ),
  ]);
}

/**
 * Plays the Casino mini-game on corner square #20.
 * Pick 1-3 distinct numbers from 1-6; bet $1,000; match pays $1,000 * (6 / K).
 * Independent 1-in-20 jackpot chance; bank adds $500 to jackpot pool per bet placed.
 */
export function playCasino(
  state: GameState,
  playerId: string,
  picks: readonly number[],
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "casino") return fail("No Casino mini-game is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your Casino turn.");

  const uniquePicks = [...new Set(picks)];
  if (uniquePicks.length < 1 || uniquePicks.length > 3) {
    return fail("Pick between 1 and 3 distinct numbers (1-6).");
  }
  if (uniquePicks.some((n) => !Number.isInteger(n) || n < 1 || n > 6)) {
    return fail("Casino picks must be integers from 1 to 6.");
  }

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this game.");
  const bet = state.phase.betAmount;
  if (player.cash < bet) {
    return fail(`Insufficient cash to place a $${bet.toLocaleString()} Casino bet.`);
  }

  player.cash -= bet;
  // Bank funds the jackpot pool increase
  state.casinoJackpot += state.rules.casinoJackpotContribution;

  const rolled = randomIntUnbiased(rng, 1, 6);
  const wonDie = uniquePicks.includes(rolled);
  const multiplier = 6 / uniquePicks.length;
  const diePayout = wonDie ? bet * multiplier : 0;

  // Independent 1-in-20 jackpot check
  const jackpotRoll = randomIntUnbiased(rng, 1, state.rules.casinoJackpotOdds);
  const wonJackpot = jackpotRoll === 1;
  const jackpotPayout = wonJackpot ? state.casinoJackpot : 0;
  if (wonJackpot) {
    state.casinoJackpot = 0;
  }

  const totalPayout = diePayout + jackpotPayout;
  player.cash += totalPayout;

  const parts: string[] = [
    `${player.name} bet $${bet.toLocaleString()} on [${uniquePicks.join(", ")}] — rolled ${rolled}!`,
  ];
  if (wonDie) {
    parts.push(`Won $${diePayout.toLocaleString()} (${multiplier}×)!`);
  } else {
    parts.push("No match.");
  }
  if (wonJackpot) {
    parts.push(`JACKPOT! Won $${jackpotPayout.toLocaleString()}!`);
  }

  state.phase = { kind: "post_roll" };
  return ok([
    emitEvent(state, nowMs, "casino_result", parts.join(" "), player.id, {
      betAmount: bet,
      picks: uniquePicks,
      rolled,
      wonDie,
      diePayout,
      wonJackpot,
      jackpotPayout,
      remainingJackpot: state.casinoJackpot,
    }),
  ]);
}

/** Declines playing the Casino mini-game and moves to post_roll. */
export function skipCasino(state: GameState, playerId: string, nowMs = Date.now()): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "casino") return fail("No Casino mini-game is active.");
  if (state.phase.playerId !== playerId) return fail("It is not your Casino turn.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is not active in this game.");
  state.phase = { kind: "post_roll" };
  return ok([
    emitEvent(state, nowMs, "casino_skipped", `${player.name} skipped the Casino.`, player.id),
  ]);
}

/** Builds one branch (levels 1-4) or upgrades to a Corporation (level 5) before rolling. */
export function buildUpgrade(
  state: GameState,
  playerId: string,
  position: number,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const current = getCurrentPlayer(state);
  if (current.id !== playerId) return fail("You can only build on your own turn.");
  if (state.phase.kind !== "pre_roll" && state.phase.kind !== "jail_turn") {
    return fail("Buildings can only be purchased before rolling the dice.");
  }
  if (current.bankrupt) return fail("You are bankrupt and can no longer take actions.");
  if (!isValidBoardPosition(position, layoutOf(state))) return fail("Invalid board position.");

  const space = getSpace(position, layoutOf(state));
  if (space.kind !== "company" || space.buildCost === null) {
    return fail("This space cannot be upgraded with buildings.");
  }

  const prop = state.properties[position]!;
  if (prop.ownerId !== playerId) return fail("You do not own this company.");
  if (prop.mortgaged) return fail(`Unmortgage ${space.name} before building.`);

  const maxLevel = getMaxBuildLevel(state.properties, playerId, space.group, state.rules);
  if (maxLevel === 0) {
    return fail(`You must own all companies in ${getGroupsFor(layoutOf(state))[space.group].name} to build.`);
  }
  const fullOwned = ownsFullGroup(state.properties, playerId, space.group, layoutOf(state));
  if (fullOwned && groupHasMortgage(state.properties, space.group, layoutOf(state))) {
    return fail("Cannot build while any company in this group is mortgaged.");
  }
  if (prop.buildingLevel >= 5) {
    return fail(`${space.name} already has a Corporation (max level).`);
  }
  if (prop.buildingLevel >= maxLevel) {
    return fail(
      `Own more companies in ${getGroupsFor(layoutOf(state))[space.group].name} to unlock beyond level ${maxLevel}.`,
    );
  }

  // Showdown rule: selling a building disables unlimited building for the rest of the turn
  const onePerTurn =
    state.rules.oneBuildPerGroupPerTurn || (state.rules.mode === "showdown" && current.soldBuildingThisTurn);
  if (onePerTurn && current.builtGroupsThisTurn.includes(space.group)) {
    return fail(`You have already upgraded ${getGroupsFor(layoutOf(state))[space.group].name} this turn.`);
  }

  if (state.rules.buildEvenly && (state.rules.requireFullSetToBuild || fullOwned)) {
    const groupLevels = getGroupsFor(layoutOf(state))[space.group].positions
      .filter((pos) => state.properties[pos]?.ownerId === playerId)
      .map((pos) => state.properties[pos]!.buildingLevel);
    const minLevel = Math.min(...groupLevels);
    if (prop.buildingLevel > minLevel) {
      return fail("Even building is enabled: upgrade the lowest-level company in the group first.");
    }
  }

  if (current.cash < space.buildCost) {
    return fail(`Insufficient cash ($${current.cash.toLocaleString()} < $${space.buildCost.toLocaleString()}).`);
  }

  current.cash -= space.buildCost;
  prop.buildingLevel = (prop.buildingLevel + 1) as 0 | 1 | 2 | 3 | 4 | 5;
  current.builtGroupsThisTurn.push(space.group);

  const label = prop.buildingLevel === 5 ? "a Corporation" : `branch #${prop.buildingLevel}`;
  return ok([
    emitEvent(
      state,
      nowMs,
      "building_built",
      `${current.name} built ${label} on ${space.name} for $${space.buildCost.toLocaleString()}.`,
      current.id,
      { position, buildingLevel: prop.buildingLevel, cost: space.buildCost },
    ),
  ]);
}

/** Sells one building level (branch or Corporation) back to the bank. */
export function sellBuilding(
  state: GameState,
  playerId: string,
  position: number,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Invalid player.");

  const allowedInDebt = state.phase.kind === "debt" && state.phase.debtorId === playerId;
  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedInDebt && !allowedOwnTurn) {
    return fail("You can only sell buildings on your turn or during your debt resolution.");
  }
  if (!isValidBoardPosition(position, layoutOf(state))) return fail("Invalid board position.");

  const space = getSpace(position, layoutOf(state));
  if (space.kind !== "company" || space.buildCost === null) {
    return fail("This space has no buildable upgrades.");
  }

  const prop = state.properties[position]!;
  if (prop.ownerId !== playerId) return fail("You do not own this company.");
  if (prop.buildingLevel === 0) return fail(`${space.name} has no buildings to sell.`);

  const fullOwned = ownsFullGroup(state.properties, playerId, space.group, layoutOf(state));
  if (state.rules.buildEvenly && (state.rules.requireFullSetToBuild || fullOwned)) {
    const groupLevels = getGroupsFor(layoutOf(state))[space.group].positions
      .filter((pos) => state.properties[pos]?.ownerId === playerId)
      .map((pos) => state.properties[pos]!.buildingLevel);
    const maxLevel = Math.max(...groupLevels);
    if (prop.buildingLevel < maxLevel) {
      return fail("Even building is enabled: sell from the highest-level company in the group first.");
    }
  }

  const refund = Math.floor(space.buildCost * state.rules.buildingSellBackRatio);
  const wasCorporation = prop.buildingLevel === 5;
  prop.buildingLevel = (prop.buildingLevel - 1) as 0 | 1 | 2 | 3 | 4 | 5;
  player.cash += refund;
  if (allowedOwnTurn) player.soldBuildingThisTurn = true;

  return ok([
    emitEvent(
      state,
      nowMs,
      "building_sold",
      `${player.name} sold ${wasCorporation ? "a Corporation" : "a branch"} on ${space.name} for $${refund.toLocaleString()}.`,
      player.id,
      { position, buildingLevel: prop.buildingLevel, refund },
    ),
  ]);
}

/** Mortgages a bare company for 50% of its listed price. */
export function mortgageProperty(
  state: GameState,
  playerId: string,
  position: number,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Invalid player.");

  const allowedInDebt = state.phase.kind === "debt" && state.phase.debtorId === playerId;
  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedInDebt && !allowedOwnTurn) {
    return fail("You can only mortgage properties on your turn or during your debt resolution.");
  }
  if (!isValidBoardPosition(position, layoutOf(state))) return fail("Invalid board position.");

  const space = getSpace(position, layoutOf(state));
  if (space.kind !== "company") return fail("This space cannot be mortgaged.");

  const prop = state.properties[position]!;
  if (prop.ownerId !== playerId) return fail("You do not own this company.");
  if (prop.mortgaged) return fail(`${space.name} is already mortgaged.`);
  if (space.buildCost !== null) {
    const hasBlocking = state.rules.requireFullSetToBuild
      ? groupHasBuildings(state.properties, space.group, layoutOf(state))
      : ownerGroupHasBuildings(state.properties, playerId, space.group, layoutOf(state));
    if (hasBlocking) {
      return fail("Sell your buildings in this color group before mortgaging.");
    }
  }

  prop.mortgaged = true;
  prop.mortgageRoundsLeft = state.rules.mortgageDurationRounds;
  player.cash += space.mortgageValue;

  const events: GameEvent[] = [
    emitEvent(
      state,
      nowMs,
      "property_mortgaged",
      `${player.name} mortgaged ${space.name} for $${space.mortgageValue.toLocaleString()} (${state.rules.mortgageDurationRounds} rounds to redeem).`,
      player.id,
      { position, mortgageValue: space.mortgageValue, roundsLeft: prop.mortgageRoundsLeft },
    ),
  ];

  // Showdown rule: mortgaging your own property immediately auctions it (outside debt resolution)
  if (state.rules.auctionOwnMortgage && !allowedInDebt) {
    const resumePhase = state.phase.kind === "post_roll" ? "post_roll" : "pre_roll";
    startAuction(state, position, "own_mortgage", player.id, resumePhase, nowMs, events, rng);
  }

  return settleAndOk(state, nowMs, events, rng);
}

/** Unmortgages a company by paying 60% of its listed price (50% + 10% fee). */
export function unmortgageProperty(
  state: GameState,
  playerId: string,
  position: number,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Invalid player.");

  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedOwnTurn) {
    return fail("You can only unmortgage properties on your own turn.");
  }
  if (!isValidBoardPosition(position, layoutOf(state))) return fail("Invalid board position.");

  const space = getSpace(position, layoutOf(state));
  if (space.kind !== "company") return fail("This space is not a company.");

  const prop = state.properties[position]!;
  if (prop.ownerId !== playerId) return fail("You do not own this company.");
  if (!prop.mortgaged) return fail(`${space.name} is not mortgaged.`);

  const cost = getUnmortgageCost(space);
  if (player.cash < cost) {
    return fail(`Insufficient cash ($${player.cash.toLocaleString()} < $${cost.toLocaleString()}).`);
  }

  player.cash -= cost;
  prop.mortgaged = false;
  prop.mortgageRoundsLeft = null;

  return ok([
    emitEvent(
      state,
      nowMs,
      "property_unmortgaged",
      `${player.name} unmortgaged ${space.name} for $${cost.toLocaleString()}.`,
      player.id,
      { position, cost },
    ),
  ]);
}

/**
 * Returns null when `proposerId` may currently propose or have a trade accepted, or an error message.
 * Trades are only valid on the proposer's own turn (pre-roll, jail turn, buy decision) or while the
 * proposer is the debtor resolving a debt.
 */
export function tradePhaseError(state: GameState, proposerId: string): string | null {
  if (state.phase.kind === "debt") {
    return state.phase.debtorId === proposerId
      ? null
      : "Trades can only be accepted or proposed during debt resolution by the debtor.";
  }
  if (
    state.phase.kind === "pre_roll" ||
    state.phase.kind === "jail_turn" ||
    state.phase.kind === "buy_decision"
  ) {
    const current = getCurrentPlayer(state);
    if (state.phase.kind === "buy_decision" && state.phase.playerId !== current.id) {
      return "Trades can only be proposed before rolling, while deciding to buy, or during debt resolution.";
    }
    return current.id === proposerId ? null : "You can only trade on your own turn (or while resolving debt).";
  }
  return "Trades can only be proposed or accepted before rolling, while deciding to buy, or during debt resolution.";
}

/** Cancels the pending trade at `idx` and records the cancellation event. */
function cancelPendingTradeAt(
  state: GameState,
  idx: number,
  nowMs: number,
  events: GameEvent[],
): void {
  const trade = state.pendingTrades[idx];
  if (!trade) return;
  state.pendingTrades.splice(idx, 1);
  events.push(
    emitEvent(state, nowMs, "trade_cancelled", `Trade ${trade.id} was cancelled.`, trade.fromPlayerId, {
      tradeId: trade.id,
    }),
  );
}

/** Cancels pending trades that are no longer valid in the current phase. */
function expireInvalidTrades(state: GameState, nowMs: number, events: GameEvent[]): void {
  for (let i = state.pendingTrades.length - 1; i >= 0; i -= 1) {
    const trade = state.pendingTrades[i]!;
    const from = getPlayer(state, trade.fromPlayerId);
    const to = getPlayer(state, trade.toPlayerId);
    if (!from || from.bankrupt || !to || to.bankrupt || tradePhaseError(state, trade.fromPlayerId) !== null) {
      cancelPendingTradeAt(state, i, nowMs, events);
    }
  }
}

/** Validates a trade proposal without mutating state. */
export function validateTrade(
  state: GameState,
  fromId: string,
  toId: string,
  offer: TradeOfferSide,
  request: TradeOfferSide,
): string | null {
  if (fromId === toId) return "You cannot trade with yourself.";
  const from = getPlayer(state, fromId);
  const to = getPlayer(state, toId);
  if (!from || from.bankrupt || !to || to.bankrupt) return "Both players must be active in the game.";

  const phaseErr = tradePhaseError(state, fromId);
  if (phaseErr) return phaseErr;

  if (from.tradesProposedThisTurn >= state.rules.maxTradesPerTurn) {
    return `Trade limit reached (${state.rules.maxTradesPerTurn} per turn).`;
  }

  if (offer.cash < 0 || request.cash < 0 || !Number.isInteger(offer.cash) || !Number.isInteger(request.cash)) {
    return "Trade cash amounts must be non-negative integers.";
  }
  if (from.cash < offer.cash) return `${from.name} does not have $${offer.cash.toLocaleString()}.`;
  if (to.cash < request.cash) return `${to.name} does not have $${request.cash.toLocaleString()}.`;

  const teammateTrade = areTeammates(state, fromId, toId);

  const checkSide = (side: TradeOfferSide, owner: PlayerState): string | null => {
    const unique = new Set(side.properties);
    if (unique.size !== side.properties.length) return "Duplicate property in trade offer.";
    for (const pos of side.properties) {
      if (!isValidBoardPosition(pos, layoutOf(state))) return `Position ${String(pos)} is not a tradeable company.`;
      const sp = getSpace(pos, layoutOf(state));
      if (sp.kind !== "company") return `Position ${pos} is not a tradeable company.`;
      const prop = state.properties[pos]!;
      if (prop.ownerId !== owner.id) return `${owner.name} does not own ${sp.name}.`;
      if (prop.mortgaged && !teammateTrade) {
        return `Mortgaged property ${sp.name} can only be traded between 2v2 teammates.`;
      }
    }
    return null;
  };

  const offerErr = checkSide(offer, from);
  if (offerErr) return offerErr;
  const reqErr = checkSide(request, to);
  if (reqErr) return reqErr;

  if (state.rules.enforceTradeBalance && !teammateTrade) {
    const balance = evaluateTradeBalance(offer, request, state.properties, layoutOf(state));
    if (!balance.valid) return balance.reason ?? "Trade is unbalanced.";
  }

  return null;
}

/** Proposes a trade between the active player (or debtor) and another active player. */
export function proposeTrade(
  state: GameState,
  fromId: string,
  toId: string,
  offer: TradeOfferSide,
  request: TradeOfferSide,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const err = validateTrade(state, fromId, toId, offer, request);
  if (err) return fail(err);

  const from = getPlayer(state, fromId)!;
  const to = getPlayer(state, toId)!;
  from.tradesProposedThisTurn += 1;

  const tradeId = `trade-${state.nextTradeSeq++}`;
  state.pendingTrades.push({
    id: tradeId,
    fromPlayerId: fromId,
    toPlayerId: toId,
    offer: { cash: offer.cash, properties: offer.properties.slice() },
    request: { cash: request.cash, properties: request.properties.slice() },
    createdAtMs: nowMs,
  });

  return ok([
    emitEvent(
      state,
      nowMs,
      "trade_proposed",
      `${from.name} proposed a trade to ${to.name} (${tradeId}).`,
      fromId,
      { tradeId, toPlayerId: toId, offer, request },
    ),
  ]);
}

/** Accepts a pending trade offer after re-validating ownership, buildings, mortgages, and balance. */
export function acceptTrade(
  state: GameState,
  playerId: string,
  tradeId: string,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);

  const idx = state.pendingTrades.findIndex((t) => t.id === tradeId);
  if (idx === -1) return fail("Trade offer not found or already closed.");
  const trade = state.pendingTrades[idx]!;
  if (trade.toPlayerId !== playerId) return fail("Only the trade recipient can accept it.");

  const from = getPlayer(state, trade.fromPlayerId);
  const to = getPlayer(state, trade.toPlayerId);
  const failEvents: GameEvent[] = [];
  if (!from || from.bankrupt || !to || to.bankrupt) {
    cancelPendingTradeAt(state, idx, nowMs, failEvents);
    return { ok: false, error: "One of the traders is no longer active.", events: failEvents };
  }

  const phaseErr = tradePhaseError(state, trade.fromPlayerId);
  if (phaseErr) {
    cancelPendingTradeAt(state, idx, nowMs, failEvents);
    return { ok: false, error: `Trade offer expired: ${phaseErr}`, events: failEvents };
  }

  if (
    !Number.isInteger(trade.offer.cash) ||
    !Number.isInteger(trade.request.cash) ||
    trade.offer.cash < 0 ||
    trade.request.cash < 0
  ) {
    cancelPendingTradeAt(state, idx, nowMs, failEvents);
    return {
      ok: false,
      error: "Trade cash amounts must be non-negative integers.",
      events: failEvents,
    };
  }

  // Re-validate cash, ownership, buildings, and mortgage constraints atomically
  const teammateTrade = areTeammates(state, from.id, to.id);
  if (from.cash < trade.offer.cash || to.cash < trade.request.cash) {
    cancelPendingTradeAt(state, idx, nowMs, failEvents);
    return { ok: false, error: "A player no longer has enough cash for this trade.", events: failEvents };
  }

  const verifySide = (side: TradeOfferSide, ownerId: string): string | null => {
    for (const pos of side.properties) {
      if (!isValidBoardPosition(pos, layoutOf(state))) return "Invalid trade property.";
      const sp = getSpace(pos, layoutOf(state));
      if (sp.kind !== "company") return "Invalid trade property.";
      const prop = state.properties[pos]!;
      if (prop.ownerId !== ownerId) return `${sp.name} is no longer owned by the trader.`;
      if (prop.mortgaged && !teammateTrade) {
        return `${sp.name} is now mortgaged and cannot be traded.`;
      }
    }
    return null;
  };
  const vErr = verifySide(trade.offer, from.id) ?? verifySide(trade.request, to.id);
  if (vErr) {
    cancelPendingTradeAt(state, idx, nowMs, failEvents);
    return { ok: false, error: vErr, events: failEvents };
  }

  // Execute swap: any buildings on traded properties are automatically sold & refunded to their original owner first.
  const events: GameEvent[] = [];
  const liquidateTradedBuildings = (seller: PlayerState, positions: number[]): void => {
    for (const pos of positions) {
      const sp = getCompany(pos, layoutOf(state));
      const prop = state.properties[pos]!;
      if (sp.buildCost !== null && prop.buildingLevel > 0) {
        const soldLevels = prop.buildingLevel;
        const refund = Math.floor(sp.buildCost * state.rules.buildingSellBackRatio) * soldLevels;
        prop.buildingLevel = 0;
        seller.cash += refund;
        events.push(
          emitEvent(
            state,
            nowMs,
            "building_sold",
            `${seller.name} sold ${soldLevels} building(s) on ${sp.name} for $${refund.toLocaleString()} (refunded for trade).`,
            seller.id,
            { position: pos, soldLevels, refund, viaTrade: true },
          ),
        );
      }
    }
  };
  liquidateTradedBuildings(from, trade.offer.properties);
  liquidateTradedBuildings(to, trade.request.properties);

  from.cash = from.cash - trade.offer.cash + trade.request.cash;
  to.cash = to.cash - trade.request.cash + trade.offer.cash;
  for (const pos of trade.offer.properties) {
    state.properties[pos]!.ownerId = to.id;
  }
  for (const pos of trade.request.properties) {
    state.properties[pos]!.ownerId = from.id;
  }

  state.pendingTrades.splice(idx, 1);
  events.push(
    emitEvent(
      state,
      nowMs,
      "trade_accepted",
      `${to.name} accepted ${from.name}'s trade (${tradeId})!`,
      to.id,
      { tradeId, fromPlayerId: from.id, offer: trade.offer, request: trade.request },
    ),
  );
  const toGroups = new Set(trade.offer.properties.map((pos) => getCompany(pos, layoutOf(state)).group));
  const fromGroups = new Set(trade.request.properties.map((pos) => getCompany(pos, layoutOf(state)).group));
  for (const g of toGroups) maybeAwardSetCompletionBonus(state, to.id, g, nowMs, events);
  for (const g of fromGroups) maybeAwardSetCompletionBonus(state, from.id, g, nowMs, events);
  return ok(events);
}

/** Declines a pending trade offer. */
export function declineTrade(
  state: GameState,
  playerId: string,
  tradeId: string,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  const idx = state.pendingTrades.findIndex((t) => t.id === tradeId);
  if (idx === -1) return fail("Trade offer not found.");
  const trade = state.pendingTrades[idx]!;
  if (trade.toPlayerId !== playerId) return fail("Only the trade recipient can decline it.");

  state.pendingTrades.splice(idx, 1);
  return ok([
    emitEvent(
      state,
      nowMs,
      "trade_declined",
      `${getPlayer(state, playerId)?.name ?? playerId} declined trade ${tradeId}.`,
      playerId,
      { tradeId },
    ),
  ]);
}

/** Cancels a trade offer created by the proposer. */
export function cancelTrade(
  state: GameState,
  playerId: string,
  tradeId: string,
  nowMs = Date.now(),
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  const idx = state.pendingTrades.findIndex((t) => t.id === tradeId);
  if (idx === -1) return fail("Trade offer not found.");
  const trade = state.pendingTrades[idx]!;
  if (trade.fromPlayerId !== playerId) return fail("Only the proposer can cancel this trade.");

  state.pendingTrades.splice(idx, 1);
  return ok([
    emitEvent(
      state,
      nowMs,
      "trade_cancelled",
      `${getPlayer(state, playerId)?.name ?? playerId} cancelled trade ${tradeId}.`,
      playerId,
      { tradeId },
    ),
  ]);
}

/** Pays off an open Debt Resolution once the debtor has raised enough cash. */
export function payDebt(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "debt") return fail("No debt resolution is active.");

  const debt: DebtState = state.phase;
  if (debt.debtorId !== playerId) return fail("This debt does not belong to you.");

  const debtor = getPlayer(state, debt.debtorId);
  if (!debtor || debtor.bankrupt) return fail("The debtor is no longer active in this game.");
  if (debtor.cash < debt.amountOwed) {
    return fail(
      `Still short $${(debt.amountOwed - debtor.cash).toLocaleString()} (cash: $${debtor.cash.toLocaleString()}, owed: $${debt.amountOwed.toLocaleString()}).`,
    );
  }

  const events: GameEvent[] = [];
  const creditor = debt.creditorId ? getPlayer(state, debt.creditorId) ?? null : null;

  debtor.cash -= debt.amountOwed;
  if (creditor && !creditor.bankrupt) {
    if (debt.isRent) {
      const elapsedMin = getActiveElapsedMinutes(state, nowMs);
      const taxRate = getRentTaxRate(state.rules, elapsedMin);
      const { taxAmount, netToOwner } = applyRentTax(debt.amountOwed, taxRate);
      creditor.cash += netToOwner;
      events.push(
        emitEvent(
          state,
          nowMs,
          "rent_paid",
          taxAmount > 0
            ? `${debtor.name} paid $${debt.amountOwed.toLocaleString()} rent to ${creditor.name} (${debt.reason}). Bank took $${taxAmount.toLocaleString()} tax (${Math.round(taxRate * 100)}%).`
            : `${debtor.name} paid $${debt.amountOwed.toLocaleString()} rent to ${creditor.name} (${debt.reason}).`,
          debtor.id,
          { creditorId: creditor.id, grossRent: debt.amountOwed, taxAmount, netToOwner, taxRate },
        ),
      );
    } else {
      creditor.cash += debt.amountOwed;
    }
  }

  events.push(
    emitEvent(
      state,
      nowMs,
      "debt_cleared",
      `${debtor.name} cleared their $${debt.amountOwed.toLocaleString()} debt (${debt.reason}).`,
      debtor.id,
      { amount: debt.amountOwed, creditorId: debt.creditorId },
    ),
  );

  cancelAllTrades(state, nowMs, events);
  resumeAfterDebt(state, debtor, debt.onResolved, nowMs, rng, events);
  return settleAndOk(state, nowMs, events);
}

function resumeAfterDebt(
  state: GameState,
  debtor: PlayerState,
  onResolved: DebtState["onResolved"],
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
): void {
  switch (onResolved.type) {
    case "post_roll": {
      if (getCurrentPlayer(state).id === debtor.id) {
        finishLandingOrRunM1(state, debtor, state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
      } else {
        state.phase = { kind: "post_roll" };
      }
      return;
    }
    case "auction_win": {
      const company = getCompany(onResolved.position, layoutOf(state));
      const prop = state.properties[onResolved.position]!;
      prop.ownerId = debtor.id;
      prop.buildingLevel = 0;
      prop.mortgaged = false;
      prop.mortgageRoundsLeft = null;
      events.push(
        emitEvent(
          state,
          nowMs,
          "auction_won",
          `${debtor.name} completed payment and acquired ${company.name}!`,
          debtor.id,
          { position: onResolved.position },
        ),
      );
      maybeAwardSetCompletionBonus(state, debtor.id, company.group, nowMs, events);
      if (onResolved.queuedAuctions && onResolved.queuedAuctions.length > 0) {
        state.auctionQueue = [...onResolved.queuedAuctions, ...state.auctionQueue];
      }
      if (!drainAuctionQueue(state, nowMs, events, rng)) {
        resumeAfterAuction(state, onResolved.resumePhase, nowMs, rng, events);
      }
      return;
    }
    case "after_jail_mandatory_fine": {
      debtor.inJail = false;
      debtor.jailAttempts = 0;
      const jailSteps =
        onResolved.dice.diceCount && onResolved.dice.diceCount >= 3
          ? onResolved.dice.total
          : onResolved.dice.die1 + onResolved.dice.die2;
      const move = advanceBy(debtor.position, jailSteps, layoutOf(state));
      moveAndResolve(
        state,
        debtor,
        move.position,
        move.passedGo,
        onResolved.dice.total,
        nowMs,
        rng,
        events,
      );
      return;
    }
    case "pay_each_remaining": {
      for (const tid of onResolved.remainingTargets) {
        const target = getPlayer(state, tid);
        if (target && !target.bankrupt && target.id !== debtor.id) {
          target.cash += onResolved.perTargetAmount;
          events.push(
            emitEvent(
              state,
              nowMs,
              "info",
              `${debtor.name} paid $${onResolved.perTargetAmount.toLocaleString()} to ${target.name} (${onResolved.source}).`,
              debtor.id,
              { targetId: target.id, amount: onResolved.perTargetAmount },
            ),
          );
        } else {
          // A target left the game while the debt was open: refund that share to the payer.
          debtor.cash += onResolved.perTargetAmount;
          events.push(
            emitEvent(
              state,
              nowMs,
              "info",
              `${debtor.name} was refunded $${onResolved.perTargetAmount.toLocaleString()} for an eliminated target (${onResolved.source}).`,
              debtor.id,
              { refund: onResolved.perTargetAmount },
            ),
          );
        }
      }
      finishLandingOrRunM1(
        state,
        debtor,
        onResolved.diceTotal ?? state.lastRoll?.total ?? 0,
        nowMs,
        rng,
        events,
        0,
      );
      return;
    }
    case "collect_remaining": {
      const collector = getPlayer(state, onResolved.collectorId);
      if (!collector || collector.bankrupt || collector.id === debtor.id) {
        state.phase = { kind: "post_roll" };
        return;
      }
      collectFromOpponents(
        state,
        collector,
        onResolved.remainingTargets,
        onResolved.perTargetAmount,
        onResolved.source,
        onResolved.diceTotal,
        nowMs,
        rng,
        events,
        0,
      );
      return;
    }
  }
}

/**
 * Resolves the continuation of a debt when its (non-current) debtor is eliminated
 * without paying. The current player's interrupted action/turn continues.
 */
function resumeFailedDebt(
  state: GameState,
  debt: DebtState,
  nowMs: number,
  rng: Rng,
  events: GameEvent[],
): void {
  const onResolved = debt.onResolved;
  switch (onResolved.type) {
    case "collect_remaining": {
      const collector = getPlayer(state, onResolved.collectorId);
      if (!collector || collector.bankrupt) {
        state.phase = { kind: "post_roll" };
        return;
      }
      collectFromOpponents(
        state,
        collector,
        onResolved.remainingTargets,
        onResolved.perTargetAmount,
        onResolved.source,
        onResolved.diceTotal,
        nowMs,
        rng,
        events,
        0,
      );
      return;
    }
    case "auction_win": {
      const company = getCompany(onResolved.position, layoutOf(state));
      if (onResolved.reason === "mortgage_expired" || onResolved.reason === "own_mortgage") {
        releaseMortgageAuctionProperty(state, onResolved.position, onResolved.auctionOriginPlayerId);
      }
      events.push(
        emitEvent(
          state,
          nowMs,
          "auction_unsold",
          `Auction for ${company.name} ended without a sale; the winner could not complete payment.`,
          undefined,
          { position: onResolved.position },
        ),
      );
      if (onResolved.queuedAuctions && onResolved.queuedAuctions.length > 0) {
        state.auctionQueue = [...onResolved.queuedAuctions, ...state.auctionQueue];
      }
      if (!drainAuctionQueue(state, nowMs, events, rng)) {
        resumeAfterAuction(state, onResolved.resumePhase, nowMs, rng, events);
      }
      return;
    }
    case "post_roll": {
      const current = getCurrentPlayer(state);
      if (!current.bankrupt) {
        finishLandingOrRunM1(state, current, state.lastRoll?.total ?? 0, nowMs, rng, events, 0);
      } else {
        state.phase = { kind: "post_roll" };
      }
      return;
    }
    case "pay_each_remaining":
    case "after_jail_mandatory_fine": {
      state.phase = { kind: "post_roll" };
      return;
    }
  }
}

function isGameOver(state: GameState): boolean {
  return state.phase.kind === "game_over";
}

/** Voluntarily surrenders (bankrupts) a player. */
export function surrender(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  if (state.phase.kind === "game_over") return fail("The game is already over.");
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Player is already eliminated.");

  const events: GameEvent[] = [];
  const openDebt = state.phase.kind === "debt" ? state.phase : null;
  const creditorId = openDebt && openDebt.debtorId === playerId ? openDebt.creditorId : null;

  executeBankruptcy(state, playerId, creditorId, "surrendered", nowMs, events);

  if (!isGameOver(state)) {
    // Remove the player from the live auction (possibly ending it) and every queued auction.
    removePlayerFromAuctions(state, playerId, nowMs, rng, events);
    if (state.phase.kind === "sealed_auction") {
      state.phase.eligiblePlayerIds = state.phase.eligiblePlayerIds.filter((id) => {
        const p = getPlayer(state, id);
        return Boolean(p && !p.bankrupt);
      });
      if (
        state.phase.eligiblePlayerIds.length === 0 ||
        state.phase.eligiblePlayerIds.every((id) => state.phase.kind === "sealed_auction" && state.phase.submissions[id] !== undefined)
      ) {
        finalizeSealedAuction(state, state.phase, nowMs, events, rng);
      }
    }
  }
  if (isGameOver(state)) {
    expireInvalidTrades(state, nowMs, events);
    return ok(events);
  }
  // If a non-current debtor surrendered, the current player's interrupted resolution continues.
  if (openDebt && openDebt.debtorId === playerId && state.phase.kind === "debt") {
    resumeFailedDebt(state, openDebt, nowMs, rng, events);
  }
  updateTurnTimerSuspension(state, nowMs);
  settleIfCurrentBankrupt(state, nowMs, events);
  expireInvalidTrades(state, nowMs, events);
  return ok(events);
}

/** Ticks down mortgaged properties owned by `ownerId`, queuing forced auctions when countdown hits 0. */
function tickMortgagesForPlayer(
  state: GameState,
  ownerId: string,
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): void {
  const expiredPositions: number[] = [];
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== ownerId || !prop.mortgaged || prop.mortgageRoundsLeft === null) continue;
    prop.mortgageRoundsLeft -= 1;
    if (prop.mortgageRoundsLeft <= 0) {
      expiredPositions.push(prop.position);
    }
  }

  for (const pos of expiredPositions) {
    const company = getCompany(pos, layoutOf(state));
    events.push(
      emitEvent(
        state,
        nowMs,
        "mortgage_expired",
        `Mortgage on ${company.name} expired! Sending to anonymous economy-scaled auction.`,
        ownerId,
        { position: pos },
      ),
    );
    // Park the countdown at max while the forced auction is active/queued so it is not stale.
    const expiredProp = state.properties[pos]!;
    expiredProp.mortgageRoundsLeft = state.rules.mortgageDurationRounds;
    startAuction(state, pos, "mortgage_expired", ownerId, "after_mortgage_tick", nowMs, events, rng);
  }
}

/** Resets per-turn allowances/flags for the player whose turn is starting. */
function resetTurnFlags(player: PlayerState): void {
  player.tradesProposedThisTurn = 0;
  player.builtGroupsThisTurn = [];
  player.soldBuildingThisTurn = false;
}

/** Advances the turn when the current player was eliminated mid-action (not during a live auction). */
function settleIfCurrentBankrupt(
  state: GameState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): void {
  if (state.phase.kind === "game_over") return;
  const current = getCurrentPlayer(state);
  if (!current.bankrupt) return;
  if (state.phase.kind === "auction" || state.phase.kind === "sealed_auction") return;
  advanceToNextTurn(state, nowMs, events, rng);
}

/** Settles after a resolution, expires invalid trades, and returns the action result. */
function settleAndOk(
  state: GameState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): ActionResult {
  updateTurnTimerSuspension(state, nowMs);
  settleIfCurrentBankrupt(state, nowMs, events, rng);
  maybeEscalateDiceEra(state, nowMs, events);
  expireInvalidTrades(state, nowMs, events);
  recordMobiusTelemetry(state, events, nowMs);
  return ok(events);
}

/** Advances play to the next active player (or grants extra turn on doubles). */
function advanceToNextTurn(
  state: GameState,
  nowMs: number,
  events: GameEvent[],
  rng: Rng = defaultRng,
): void {
  if (checkVictory(state, nowMs, events)) return;

  const current = getCurrentPlayer(state);
  resetTurnFlags(current);
  cancelAllTrades(state, nowMs, events);
  state.auctionQueue = [];
  state.pendingM1PlayerId = null;
  state.turnTimeoutCharged = false;
  state.turnTimerSuspendedAtMs = null;

  if (!current.bankrupt && state.extraTurnGranted && !current.inJail) {
    state.extraTurnGranted = false;
    state.phase = { kind: "pre_roll" };
    state.turnStartedAtMs = timerNow(state, nowMs);
    resetTurnFlags(current);
    events.push(
      emitEvent(state, nowMs, "turn_started", `${current.name} gets an extra turn for rolling doubles!`, current.id),
    );
    return;
  }

  const prevTurnStarted = state.turnStartedAtMs;
  if (layoutOf(state) === "mobius64" && prevTurnStarted > 0 && nowMs > prevTurnStarted) {
    recordMobiusTelemetry(state, [], nowMs, {
      type: "info",
      playerId: current.id,
      turnDurationMs: nowMs - prevTurnStarted,
    });
  }

  // Decrement Potlatch Pact rent immunity fairly for the departing player (zero seat-order bias)
  if (state.potlatchImmunity && state.potlatchImmunity[current.id] !== undefined) {
    const left = (state.potlatchImmunity[current.id] ?? 0) - 1;
    if (left <= 0) delete state.potlatchImmunity[current.id];
    else state.potlatchImmunity[current.id] = left;
  }

  state.extraTurnGranted = false;
  const n = state.players.length;
  let nextIdx = (state.currentPlayerIndex + 1) % n;
  let safety = 0;
  while (state.players[nextIdx]!.bankrupt && safety < n) {
    nextIdx = (nextIdx + 1) % n;
    safety += 1;
  }

  if (nextIdx <= state.currentPlayerIndex) {
    state.round += 1;
    maybeEscalateDiceEra(state, nowMs, events);
  }
  state.currentPlayerIndex = nextIdx;
  state.turnStartedAtMs = timerNow(state, nowMs);

  const nextPlayer = getCurrentPlayer(state);
  resetTurnFlags(nextPlayer);
  state.phase = { kind: nextPlayer.inJail ? "jail_turn" : "pre_roll" };
  events.push(
    emitEvent(
      state,
      nowMs,
      "turn_started",
      `${nextPlayer.name}'s turn (Round ${state.round}).`,
      nextPlayer.id,
      { round: state.round },
    ),
  );

  // Decrement mortgage countdowns for the player starting their turn
  tickMortgagesForPlayer(state, nextPlayer.id, nowMs, events, rng);
  updateTurnTimerSuspension(state, nowMs);
}

/** Ends the current player's turn after resolving their roll. */
export function endTurn(
  state: GameState,
  playerId: string,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  const blocked = ensureNotPausedOrOver(state);
  if (blocked) return fail(blocked);
  if (state.phase.kind !== "post_roll") {
    return fail(`Cannot end turn during phase "${state.phase.kind}".`);
  }

  const current = getCurrentPlayer(state);
  if (current.id !== playerId) return fail("It is not your turn.");
  if (current.bankrupt) return fail("You are bankrupt and can no longer take actions.");

  const events: GameEvent[] = [];
  advanceToNextTurn(state, nowMs, events, rng);
  return settleAndOk(state, nowMs, events, rng);
}

/** Requests a unanimous pause vote (30s timeout). */
export function requestPause(state: GameState, playerId: string, nowMs = Date.now()): ActionResult {
  if (state.phase.kind === "game_over") return fail("The game is already over.");
  if (state.paused) return fail("The game is already paused.");
  if (state.pauseVote) return fail("A pause vote is already in progress.");

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Only active players can request a pause.");

  const active = getActivePlayers(state).filter((p) => !p.isBot);
  if (active.length === 0) {
    return fail("No human players are available to pause the game.");
  }
  const events: GameEvent[] = [
    emitEvent(
      state,
      nowMs,
      "pause_requested",
      `${player.name} requested to pause the game (${state.rules.pauseVoteTimerSeconds}s to vote).`,
      player.id,
    ),
  ];

  state.pauseVote = {
    requestedBy: playerId,
    approvals: [playerId],
    startedAtMs: nowMs,
    deadlineMs: nowMs + state.rules.pauseVoteTimerSeconds * 1000,
  };

  if (active.every((p) => state.pauseVote!.approvals.includes(p.id))) {
    pauseGameNow(state, nowMs, events);
  } else {
    // Freeze the turn clock for as long as the vote is open.
    updateTurnTimerSuspension(state, nowMs);
  }
  return ok(events);
}

/** Votes yes/no on an active pause vote. */
export function votePause(
  state: GameState,
  playerId: string,
  approve: boolean,
  nowMs = Date.now(),
): ActionResult {
  if (!state.pauseVote) return fail("No pause vote is active.");

  // A vote that has passed its deadline is already declined, even if the tick that
  // settles it has not run yet. Close it at the deadline so a late approval cannot
  // turn a timed-out vote into a pause (and cannot credit time beyond the deadline).
  if (nowMs >= state.pauseVote.deadlineMs) {
    const deadlineMs = state.pauseVote.deadlineMs;
    state.pauseVote = null;
    updateTurnTimerSuspension(state, deadlineMs);
    return ok([emitEvent(state, nowMs, "info", "Pause vote timed out and was declined.")]);
  }

  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Only active players can vote.");

  const events: GameEvent[] = [];
  if (!approve) {
    state.pauseVote = null;
    updateTurnTimerSuspension(state, nowMs);
    events.push(emitEvent(state, nowMs, "info", `${player.name} declined the pause request.`, player.id));
    return ok(events);
  }

  if (!state.pauseVote.approvals.includes(playerId)) {
    state.pauseVote.approvals.push(playerId);
  }

  const activeHumans = getActivePlayers(state).filter((p) => !p.isBot);
  if (activeHumans.every((p) => state.pauseVote!.approvals.includes(p.id))) {
    pauseGameNow(state, nowMs, events);
  }
  return ok(events);
}

function pauseGameNow(state: GameState, nowMs: number, events: GameEvent[]): void {
  state.elapsedActiveMs = getActiveElapsedMs(state, nowMs);
  state.paused = true;
  state.pausedAtMs = nowMs;
  state.pauseVote = null;
  state.resumeConfirmations = [];
  // Closing the vote resumes the clock; the pause then freezes it again via pausedAtMs.
  updateTurnTimerSuspension(state, nowMs);
  events.push(emitEvent(state, nowMs, "game_paused", "Game paused! All players must confirm to resume."));
}

/** Confirms readiness to resume a paused game. */
export function confirmResume(state: GameState, playerId: string, nowMs = Date.now()): ActionResult {
  if (!state.paused) return fail("The game is not paused.");
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return fail("Only active players can resume.");

  const events: GameEvent[] = [];
  if (!state.resumeConfirmations.includes(playerId)) {
    state.resumeConfirmations.push(playerId);
    events.push(
      emitEvent(state, nowMs, "resume_confirmed", `${player.name} is ready to resume.`, player.id),
    );
  }

  const activeHumans = getActivePlayers(state).filter((p) => !p.isBot);
  if (activeHumans.every((p) => state.resumeConfirmations.includes(p.id))) {
    unpauseGame(state, nowMs);
    events.push(emitEvent(state, nowMs, "game_resumed", "All players confirmed — game resumed!"));
  }
  return ok(events);
}

/**
 * Handles timer expiration for pause votes, auctions, debt resolution, and turns.
 * Call this periodically from the Discord session manager.
 */
export function handleTimeout(
  state: GameState,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult {
  if (state.phase.kind === "game_over") return ok([]);
  const events: GameEvent[] = [];

  if (state.pauseVote && nowMs >= state.pauseVote.deadlineMs) {
    // The vote expires at its deadline; the turn clock is only frozen until then even if
    // this tick arrives late.
    const voteDeadlineMs = state.pauseVote.deadlineMs;
    state.pauseVote = null;
    updateTurnTimerSuspension(state, voteDeadlineMs);
    events.push(emitEvent(state, nowMs, "info", "Pause vote timed out and was declined."));
  }

  if (state.paused) return ok(events);
  // A pause vote freezes the turn clock; auction/debt/reroll_decision deadlines keep running during it.
  if (
    state.pauseVote &&
    state.phase.kind !== "auction" &&
    state.phase.kind !== "sealed_auction" &&
    state.phase.kind !== "debt" &&
    state.phase.kind !== "reroll_decision"
  ) {
    return ok(events);
  }

  if (
    state.phase.kind === "sealed_auction" &&
    state.phase.deadlineMs !== null &&
    nowMs >= state.phase.deadlineMs
  ) {
    finalizeSealedAuction(state, state.phase, nowMs, events, rng);
    return settleAndOk(state, nowMs, events);
  }

  // Auctions and debts have their own deadlines; the turn timer is not evaluated during them.
  if (state.phase.kind === "auction" && state.phase.deadlineMs !== null && nowMs >= state.phase.deadlineMs) {
    sanitizeActiveAuction(state, nowMs, rng, events);
    if (state.phase.kind === "auction") {
      const bidderId = state.phase.eligibleOrder[state.phase.currentBidderIndex];
      if (bidderId) {
        const res = passAuction(state, bidderId, nowMs, rng);
        events.push(...res.events);
      } else {
        finalizeAuction(state, state.phase, nowMs, events, rng);
      }
    }
    return settleAndOk(state, nowMs, events);
  }

  if (state.phase.kind === "debt" && state.phase.deadlineMs !== null && nowMs >= state.phase.deadlineMs) {
    const debt = state.phase;
    const debtor = getPlayer(state, debt.debtorId);
    if (!debtor) {
      state.phase = { kind: "post_roll" };
      return settleAndOk(state, nowMs, events);
    }
    if (debtor.cash >= debt.amountOwed) {
      const res = payDebt(state, debtor.id, nowMs, rng);
      events.push(...res.events);
      return settleAndOk(state, nowMs, events);
    }
    executeBankruptcy(state, debtor.id, debt.creditorId, `${debt.reason} (debt timer expired)`, nowMs, events);
    if (!isGameOver(state)) {
      // Non-current debtors (e.g. collect_from_each targets) leave the current player's resolution running.
      if (state.phase.kind === "debt") {
        resumeFailedDebt(state, debt, nowMs, rng, events);
      }
      settleIfCurrentBankrupt(state, nowMs, events);
    }
    return settleAndOk(state, nowMs, events);
  }

  const current = getCurrentPlayer(state);
  if (current.bankrupt) {
    return settleAndOk(state, nowMs, events);
  }

  // Reroll decision has its own snappy bonus timer (auto-accepts, never charges a timeout strike).
  if (state.phase.kind === "reroll_decision" && nowMs >= state.phase.deadlineMs) {
    const res = acceptRoll(state, state.phase.playerId, nowMs, rng);
    events.push(...res.events);
    return settleAndOk(state, nowMs, events);
  }

  const turnPhase =
    state.phase.kind === "pre_roll" ||
    state.phase.kind === "jail_turn" ||
    state.phase.kind === "buy_decision" ||
    state.phase.kind === "casino" ||
    state.phase.kind === "mystery_choice" ||
    state.phase.kind === "speed_bus_choice" ||
    state.phase.kind === "speed_triple_choice" ||
    state.phase.kind === "post_roll";
  if (!turnPhase) return settleAndOk(state, nowMs, events);

  const turnDeadline = state.turnStartedAtMs + state.rules.turnTimerSeconds * 1000;
  const timedOut = state.turnTimeoutCharged || nowMs >= turnDeadline;
  if (!timedOut) return ok(events);

  if (!state.turnTimeoutCharged) {
    state.turnTimeoutCharged = true;
    current.consecutiveTimeouts += 1;
    events.push(
      emitEvent(
        state,
        nowMs,
        "player_timeout",
        `${current.name} ran out of time (${current.consecutiveTimeouts}/${state.rules.maxConsecutiveTimeouts}).`,
        current.id,
      ),
    );

    if (current.consecutiveTimeouts >= state.rules.maxConsecutiveTimeouts) {
      // Defensive: open debt is not reachable from turn-active phases.
      const creditorId = state.phase.kind === "debt" ? state.phase.creditorId : null;
      executeBankruptcy(
        state,
        current.id,
        creditorId,
        `${state.rules.maxConsecutiveTimeouts} consecutive missed turns`,
        nowMs,
        events,
      );
      return settleAndOk(state, nowMs, events);
    }
  }

  // Auto-play the default action for the current phase (also on later ticks after a timeout).
  switch (state.phase.kind) {
    case "buy_decision": {
      const res = declineProperty(state, current.id, nowMs, rng);
      events.push(...res.events);
      break;
    }
    case "casino": {
      const res = skipCasino(state, current.id, nowMs);
      events.push(...res.events);
      break;
    }
    case "mystery_choice": {
      const mc = state.phase;
      const isPlayerTarget =
        mc.cardId === "shared_cash_gift" ||
        mc.cardId === "cast_out_rim" ||
        mc.cardId === "nebula_swap";
      const res = isPlayerTarget
        ? resolveMysteryChoice(state, current.id, { targetPlayerId: mc.eligiblePlayerIds[0] }, nowMs, rng)
        : resolveMysteryChoice(state, current.id, { position: mc.eligiblePositions[0] }, nowMs, rng);
      events.push(...res.events);
      break;
    }
    case "speed_bus_choice": {
      const res = chooseSpeedBusMove(state, current.id, "sum", nowMs, rng);
      events.push(...res.events);
      break;
    }
    case "speed_triple_choice": {
      const res = chooseSpeedTripleTarget(state, current.id, POSITION_GO, nowMs, rng);
      events.push(...res.events);
      break;
    }
    case "pre_roll":
    case "jail_turn": {
      const missedCount = current.consecutiveTimeouts;
      const rolled = rollDice(state, current.id, nowMs, rng);
      events.push(...rolled.events);
      if (!current.bankrupt) current.consecutiveTimeouts = missedCount;
      break;
    }
    case "post_roll": {
      const res = endTurn(state, current.id, nowMs);
      events.push(...res.events);
      break;
    }
  }
  return settleAndOk(state, nowMs, events);
}

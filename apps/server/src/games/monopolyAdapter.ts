import {
  acceptRoll,
  acceptTrade,
  buildPublicAuctionView,
  buildPublicSealedAuctionView,
  buildUpgrade,
  buyProperty,
  CHANCE_CARDS,
  chooseSpeedBusMove,
  chooseSpeedTripleTarget,
  confirmResume,
  createGame,
  declineProperty,
  declineTrade,
  endTurn,
  getActiveElapsedMs,
  getActivePlayers,
  getBoardSizeFor,
  getCompany,
  getCurrentPlayer,
  getGroupsFor,
  getMortgageableProperties,
  getNetWorth,
  getPlayer,
  getUnmortgageableProperties,
  getUpgradableProperties,
  handleTimeout,
  isSalaryActive,
  mortgageProperty,
  ownsFullGroup,
  passAuction,
  payDebt,
  payJailFine,
  placeAuctionBid,
  playCasino,
  proposeTrade,
  redactAuctionState,
  redactSealedAuctionState,
  requestPause,
  resolveMysteryChoice,
  rollDice,
  runBotStep,
  sellBuilding,
  skipCasino,
  submitSealedBid,
  surrender,
  unmortgageProperty,
  useJailFreeCard,
  useRerollCharge,
  votePause,
  cancelTrade,
  type ChanceCardId,
  type CustomRulesOverrides,
  type GameEvent,
  type GameMode,
  type GameState,
  type PublicAuctionView,
  type PublicSealedAuctionView,
  type Rng,
} from "@gamermon/monopoly-engine";
import type { MonopolyAction, SandboxCommand } from "@gamermon/shared";
import type { AdapterOutcome, GameAdapter, MatchSummary } from "./adapter.js";

export interface MonopolyRoomRules {
  mode: GameMode;
  rerollChargesEnabled: boolean;
  rentTaxMode: "soft" | "off" | "harsh";
  requireFullSetToBuild: boolean;
  setCompletionBonusEnabled: boolean;
  customRules?: CustomRulesOverrides;
}

export interface MonopolyProjectedView {
  state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard" | "mobiusTelemetry">;
  chanceDeckRemaining: number;
  chanceDiscardCount: number;
  currentPlayerId: string;
  salaryActive: boolean;
  elapsedActiveMs: number;
  turnDeadlineMs: number | null;
  lastRevealedCard: {
    cardId: ChanceCardId;
    title: string;
    description: string;
    drawnByPlayerId: string | null;
  } | null;
  auctionView: PublicAuctionView | null;
  sealedAuctionView: PublicSealedAuctionView | null;
  eligibility: {
    upgradablePositions: number[];
    mortgageablePositions: number[];
    unmortgageablePositions: number[];
    sellablePositions: number[];
  };
}

const BOT_STEP_DELAY_MS = 950;

function getSellablePositions(state: GameState, playerId: string): number[] {
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt || state.paused || state.phase.kind === "game_over") return [];
  const allowedInDebt = state.phase.kind === "debt" && state.phase.debtorId === playerId;
  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedInDebt && !allowedOwnTurn) return [];
  const layout = state.rules.boardLayout ?? "classic40";
  const groups = getGroupsFor(layout);
  return Object.values(state.properties)
    .filter((p) => {
      if (p.ownerId !== playerId || p.buildingLevel <= 0) return false;
      const space = getCompany(p.position, layout);
      if (space.buildCost === null) return false;
      const fullOwned = ownsFullGroup(state.properties, playerId, space.group, layout);
      if (state.rules.buildEvenly && (state.rules.requireFullSetToBuild || fullOwned)) {
        const groupLevels = groups[space.group].positions
          .filter((pos) => state.properties[pos]?.ownerId === playerId)
          .map((pos) => state.properties[pos]!.buildingLevel);
        const maxLevel = Math.max(...groupLevels);
        if (p.buildingLevel < maxLevel) return false;
      }
      return true;
    })
    .map((p) => p.position)
    .sort((a, b) => a - b);
}

function getActingBotId(state: GameState): string | null {
  if (state.phase.kind === "game_over" || state.paused) return null;
  const botTrade = state.pendingTrades.find((t) => getPlayer(state, t.toPlayerId)?.isBot);
  if (botTrade) return botTrade.toPlayerId;

  // Don't let bots advance turn phases while a human pause vote freezes turn timers.
  if (
    state.pauseVote !== null &&
    state.phase.kind !== "auction" &&
    state.phase.kind !== "sealed_auction" &&
    state.phase.kind !== "debt"
  ) {
    return null;
  }

  switch (state.phase.kind) {
    case "auction": {
      const id = state.phase.eligibleOrder[state.phase.currentBidderIndex];
      return id && getPlayer(state, id)?.isBot ? id : null;
    }
    case "sealed_auction": {
      const auction = state.phase;
      const pending = auction.eligiblePlayerIds.find((id) => {
        const p = getPlayer(state, id);
        return p && !p.bankrupt && p.isBot && auction.submissions[id] === undefined;
      });
      return pending ?? null;
    }
    case "debt":
      return getPlayer(state, state.phase.debtorId)?.isBot ? state.phase.debtorId : null;
    case "buy_decision":
    case "casino":
    case "mystery_choice":
    case "reroll_decision":
    case "speed_bus_choice":
    case "speed_triple_choice":
      return getPlayer(state, state.phase.playerId)?.isBot ? state.phase.playerId : null;
    case "pre_roll":
    case "jail_turn":
    case "post_roll": {
      const curr = getCurrentPlayer(state);
      return curr.isBot ? curr.id : null;
    }
  }
}

export const monopolyAdapter: GameAdapter<
  GameState,
  MonopolyAction,
  MonopolyProjectedView,
  MonopolyRoomRules
> = {
  gameId: "monopoly",

  createInitialState(roomId, players, rules, nowMs, rng) {
    // Preserve exact game mode (showdown deal/fieldDestruction, team2v2 seating, etc.)
    // while cleanly overlaying Gamermon toggles!
    return createGame({
      id: roomId,
      mode: rules.mode,
      players: players.map((p) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        botDifficulty: p.isBot ? (p.botDifficulty ?? "normal") : undefined,
      })),
      customRules: {
        ...rules.customRules,
        rerollChargesEnabled: rules.rerollChargesEnabled,
        rentTaxMode: rules.rentTaxMode,
        requireFullSetToBuild: rules.requireFullSetToBuild,
        setCompletionBonusEnabled: rules.setCompletionBonusEnabled,
      },
      nowMs,
      rng,
    });
  },

  applyAction(state, playerId, action, nowMs, rng): AdapterOutcome<GameState> {
    let res;
    switch (action.kind) {
      case "roll":
        res = rollDice(state, playerId, nowMs, rng);
        break;
      case "accept_roll":
        res = acceptRoll(state, playerId, nowMs, rng);
        break;
      case "use_reroll":
        res = useRerollCharge(state, playerId, nowMs, rng);
        break;
      case "buy":
        res = buyProperty(state, playerId, nowMs, rng);
        break;
      case "decline":
        res = declineProperty(state, playerId, nowMs, rng);
        break;
      case "auction_bid": {
        const defaultInc = state.phase.kind === "auction" ? state.phase.minIncrement : 50;
        res = placeAuctionBid(
          state,
          playerId,
          action.amount !== undefined
            ? { amount: action.amount }
            : { increment: action.increment ?? defaultInc },
          nowMs,
          rng,
        );
        break;
      }
      case "auction_pass":
        res = passAuction(state, playerId, nowMs, rng);
        break;
      case "sealed_bid":
        res = submitSealedBid(
          state,
          playerId,
          action.pass || action.amount === undefined
            ? { pass: true }
            : { amount: action.amount },
          nowMs,
          rng,
        );
        break;
      case "pay_jail_fine":
        res = payJailFine(state, playerId, nowMs);
        break;
      case "use_jail_card":
        res = useJailFreeCard(state, playerId, nowMs);
        break;
      case "casino_play":
        res = playCasino(state, playerId, action.picks, nowMs, rng);
        break;
      case "casino_skip":
        res = skipCasino(state, playerId, nowMs);
        break;
      case "mystery_choice":
        res = resolveMysteryChoice(
          state,
          playerId,
          { targetPlayerId: action.targetPlayerId, position: action.position },
          nowMs,
          rng,
        );
        break;
      case "bus_choice":
        res = chooseSpeedBusMove(state, playerId, action.choice, nowMs, rng);
        break;
      case "triple_choice":
        res = chooseSpeedTripleTarget(state, playerId, action.position, nowMs, rng);
        break;
      case "build":
        res = buildUpgrade(state, playerId, action.position, nowMs);
        break;
      case "sell":
        res = sellBuilding(state, playerId, action.position, nowMs);
        break;
      case "mortgage":
        res = mortgageProperty(state, playerId, action.position, nowMs, rng);
        break;
      case "unmortgage":
        res = unmortgageProperty(state, playerId, action.position, nowMs);
        break;
      case "propose_trade":
        res = proposeTrade(state, playerId, action.toPlayerId, action.offer, action.request, nowMs);
        break;
      case "accept_trade":
        res = acceptTrade(state, playerId, action.tradeId, nowMs);
        break;
      case "decline_trade":
        res = declineTrade(state, playerId, action.tradeId, nowMs);
        break;
      case "cancel_trade":
        res = cancelTrade(state, playerId, action.tradeId, nowMs);
        break;
      case "pay_debt":
        res = payDebt(state, playerId, nowMs, rng);
        break;
      case "surrender":
        res = surrender(state, playerId, nowMs, rng);
        break;
      case "end_turn":
        res = endTurn(state, playerId, nowMs, rng);
        break;
      case "request_pause":
        res = requestPause(state, playerId, nowMs);
        break;
      case "vote_pause":
        res = votePause(state, playerId, action.approve, nowMs);
        break;
      case "confirm_resume":
        res = confirmResume(state, playerId, nowMs);
        break;
    }

    return { ok: res.ok, error: res.error, state, events: res.events };
  },

  projectView(state, viewerId, nowMs = Date.now()) {
    // Strip internal shuffled decks, diceBag, and secret Möbius telemetry so clients can never inspect them.
    const { diceBag: _bag, chanceDeck, chanceDiscard, mobiusTelemetry: _telemetry, ...publicState } = state;
    const isTurnPhase =
      state.phase.kind === "pre_roll" ||
      state.phase.kind === "jail_turn" ||
      state.phase.kind === "buy_decision" ||
      state.phase.kind === "casino" ||
      state.phase.kind === "mystery_choice" ||
      state.phase.kind === "speed_bus_choice" ||
      state.phase.kind === "speed_triple_choice" ||
      state.phase.kind === "post_roll";

    const turnDeadlineMs =
      !state.paused && isTurnPhase && state.turnTimerSuspendedAtMs === null
        ? state.turnStartedAtMs + state.rules.turnTimerSeconds * 1000
        : null;

    const topDiscard = chanceDiscard.length > 0 ? chanceDiscard[chanceDiscard.length - 1] : undefined;
    const lastRevealedCard = topDiscard
      ? {
          cardId: topDiscard,
          title: CHANCE_CARDS[topDiscard].title,
          description: CHANCE_CARDS[topDiscard].description,
          drawnByPlayerId: null,
        }
      : null;

    const auctionView =
      state.phase.kind === "auction"
        ? buildPublicAuctionView(state, state.phase, viewerId)
        : null;
    const sealedAuctionView =
      state.phase.kind === "sealed_auction"
        ? buildPublicSealedAuctionView(state, state.phase, viewerId)
        : null;

    const safeState =
      state.phase.kind === "auction"
        ? { ...publicState, phase: redactAuctionState(state.phase) }
        : state.phase.kind === "sealed_auction"
          ? { ...publicState, phase: redactSealedAuctionState(state.phase) }
          : publicState;

    return {
      state: safeState,
      chanceDeckRemaining: chanceDeck.length,
      chanceDiscardCount: chanceDiscard.length,
      currentPlayerId: getCurrentPlayer(state).id,
      salaryActive: isSalaryActive(state, nowMs),
      elapsedActiveMs: getActiveElapsedMs(state, nowMs),
      turnDeadlineMs,
      lastRevealedCard,
      auctionView,
      sealedAuctionView,
      eligibility: {
        upgradablePositions: getUpgradableProperties(state, viewerId).map((p) => p.position),
        mortgageablePositions: getMortgageableProperties(state, viewerId).map((p) => p.position),
        unmortgageablePositions: getUnmortgageableProperties(state, viewerId).map((p) => p.position),
        sellablePositions: getSellablePositions(state, viewerId),
      },
    };
  },

  getNextAlarmMs(state, nowMs) {
    if (state.phase.kind === "game_over" || state.paused) return null;

    const candidates: number[] = [];
    if (state.pauseVote) candidates.push(state.pauseVote.deadlineMs);

    if (
      (state.phase.kind === "auction" || state.phase.kind === "sealed_auction") &&
      state.phase.deadlineMs !== null
    ) {
      candidates.push(state.phase.deadlineMs);
    } else if (state.phase.kind === "debt" && state.phase.deadlineMs !== null) {
      candidates.push(state.phase.deadlineMs);
    } else if (state.phase.kind === "reroll_decision") {
      candidates.push(state.phase.deadlineMs);
    } else if (!state.pauseVote) {
      candidates.push(state.turnStartedAtMs + state.rules.turnTimerSeconds * 1000);
    }

    if (getActingBotId(state) !== null) {
      candidates.push(nowMs + BOT_STEP_DELAY_MS);
    }

    return candidates.length > 0 ? Math.min(...candidates) : null;
  },

  onAlarm(state, nowMs, rng): AdapterOutcome<GameState> {
    const events: GameEvent[] = [];
    const timeoutRes = handleTimeout(state, nowMs, rng);
    events.push(...timeoutRes.events);

    // If a timeout just transitioned the table, let getNextAlarmMs schedule BOT_STEP_DELAY_MS
    // instead of firing an instant zero-delay bot turn in the same alarm tick.
    if (
      timeoutRes.events.length === 0 &&
      getActingBotId(state) !== null &&
      state.phase.kind !== "game_over" &&
      !state.paused
    ) {
      const botRes = runBotStep(state, nowMs, rng);
      if (botRes?.events?.length) events.push(...botRes.events);
    }
    return { ok: true, state, events };
  },

  isGameOver(state) {
    return state.phase.kind === "game_over";
  },

  summarizeMatch(state, nowMs): MatchSummary {
    const layout = state.rules.boardLayout ?? "classic40";
    const active = getActivePlayers(state);
    const ordered = [...state.players].sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      if (a.bankrupt && b.bankrupt) return (b.eliminatedOrder ?? 0) - (a.eliminatedOrder ?? 0);
      return getNetWorth(b, state.properties, layout) - getNetWorth(a, state.properties, layout);
    });

    return {
      gameId: "monopoly",
      mode: state.rules.mode,
      durationMs: getActiveElapsedMs(state, nowMs),
      participants: ordered.map((p, idx) => {
        const won =
          state.phase.kind === "game_over"
            ? state.phase.winnerIds.includes(p.id)
            : active.length === 1 && active[0]?.id === p.id;
        return {
          playerId: p.isBot ? null : p.id,
          displayName: p.name,
          isBot: p.isBot,
          placement: idx + 1,
          won,
          netWorth: getNetWorth(p, state.properties, layout),
          // Human-only XP; bots never receive XP
          xpEarned: p.isBot ? 0 : won ? 250 : Math.max(40, 140 - idx * 25),
        };
      }),
    };
  },
};

/** Dev-only sandbox helper (strictly gated by `room.isDevSandbox` + allowlist in GameRoomDO). */
export function applyMonopolySandboxCommand(
  state: GameState,
  command: SandboxCommand,
  nowMs: number,
  rng: Rng,
): AdapterOutcome<GameState> {
  switch (command.cmd) {
    case "force_mystery": {
      if (!(command.cardId in CHANCE_CARDS)) {
        return { ok: false, error: "Unknown Mystery card ID.", state, events: [] };
      }
      state.chanceDeck.push(command.cardId as ChanceCardId);
      return { ok: true, state, events: [] };
    }
    case "set_cash": {
      const target = getPlayer(state, command.playerId);
      if (!target) return { ok: false, error: "Player not found.", state, events: [] };
      target.cash = command.cash;
      return { ok: true, state, events: [] };
    }
    case "teleport": {
      const target = getPlayer(state, command.playerId);
      if (!target) return { ok: false, error: "Player not found.", state, events: [] };
      const maxPos = getBoardSizeFor(state.rules.boardLayout ?? "classic40") - 1;
      if (command.position < 0 || command.position > maxPos) {
        return { ok: false, error: `Position must be between 0 and ${maxPos}.`, state, events: [] };
      }
      target.position = command.position;
      return { ok: true, state, events: [] };
    }
    case "end_go_salary": {
      state.elapsedActiveMs = Math.max(state.elapsedActiveMs, state.rules.salaryStopMinutes * 60_000 + 1000);
      state.clockStartedAtMs = nowMs;
      return { ok: true, state, events: [] };
    }
    case "grant_reroll": {
      const target = getPlayer(state, command.playerId);
      if (!target) return { ok: false, error: "Player not found.", state, events: [] };
      target.rerollCharges = 1;
      return { ok: true, state, events: [] };
    }
    case "step_bot": {
      const res = runBotStep(state, nowMs, rng);
      return { ok: Boolean(res?.ok), error: res?.error, state, events: res?.events ?? [] };
    }
  }
}

const TARGET_REROLL_DECISION_SECONDS = 10.5;

/**
 * Idempotent live-state migrations applied when a Durable Object wakes up after a deploy.
 * Add any future backwards-compatible rule/shape updates here so ongoing games pick them
 * up seamlessly without resetting progress.
 */
export function migrateMonopolyLiveState(
  state: GameState,
  nowMs: number,
): { changed: boolean; notes: string[] } {
  const notes: string[] = [];
  let changed = false;

  // Bump old 5s/6s rerollDecisionSeconds to 10.5s (~7s visible after 3.4–3.5s dice reveal).
  if (state.rules.rerollDecisionSeconds < TARGET_REROLL_DECISION_SECONDS) {
    const prevSec = state.rules.rerollDecisionSeconds;
    const extraMs = Math.round((TARGET_REROLL_DECISION_SECONDS - prevSec) * 1000);
    state.rules.rerollDecisionSeconds = TARGET_REROLL_DECISION_SECONDS;
    if (state.phase.kind === "reroll_decision" && state.phase.deadlineMs > nowMs - 2000) {
      state.phase.deadlineMs += extraMs;
    }
    notes.push("reroll timer upgraded to ~7s");
    changed = true;
  }

  // Ensure Möbius fields exist cleanly on older persisted games without breaking classic40.
  if (!state.rules.boardLayout) {
    state.rules.boardLayout = "classic40";
    changed = true;
  }
  if (state.diceEra === undefined) {
    state.diceEra = 1;
    changed = true;
  }
  if (state.unlockedRings === undefined) {
    state.unlockedRings = 1;
    changed = true;
  }

  return { changed, notes };
}

/** Shifts active match clocks forward so nobody loses time during a brief live-update pause. */
export function shiftMonopolyTimers(state: GameState, deltaMs: number): void {
  if (deltaMs <= 0 || state.phase.kind === "game_over") return;
  if (state.paused) return;

  state.clockStartedAtMs += deltaMs;
  if (state.turnTimerSuspendedAtMs === null) {
    state.turnStartedAtMs += deltaMs;
  } else {
    state.turnTimerSuspendedAtMs += deltaMs;
  }

  if (state.pauseVote) {
    state.pauseVote.startedAtMs += deltaMs;
    state.pauseVote.deadlineMs += deltaMs;
  }

  if (
    state.phase.kind === "auction" ||
    state.phase.kind === "sealed_auction" ||
    state.phase.kind === "debt"
  ) {
    if (state.phase.deadlineMs !== null) state.phase.deadlineMs += deltaMs;
  } else if (state.phase.kind === "reroll_decision") {
    state.phase.deadlineMs += deltaMs;
  }
}

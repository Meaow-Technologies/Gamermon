import { getCompany, getGroupsFor, getRingFor, getSpace, getUnmortgageCost, groupHasBuildings, groupHasMortgage, ownsFullGroup } from "./board.js";
import { returnJailCardToDiscard } from "./chance.js";
import { applyRentTax, getActiveElapsedMinutes, getLiquidatableAssets, getRentTaxRate } from "./economy.js";
import { emitEvent } from "./events.js";
import type {
  ActionResult,
  AuctionState,
  BoardLayout,
  GameEvent,
  GameState,
  InteractiveMysteryCardId,
  PlayerCreateInput,
  PlayerState,
  PropertyGroupId,
  PropertyState,
  RulesConfig,
} from "./types.js";

/** Returns a player by ID, or undefined if missing. */
export function getPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

/** Returns the current turn's player. */
export function getCurrentPlayer(state: GameState): PlayerState {
  const player = state.players[state.currentPlayerIndex];
  if (!player) {
    throw new Error(`Invalid currentPlayerIndex: ${state.currentPlayerIndex}`);
  }
  return player;
}

/** Returns all non-bankrupt players in seat order. */
export function getActivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.bankrupt);
}

/** True if two players are on the same team in 2v2 mode. */
export function areTeammates(state: GameState, aId: string, bId: string): boolean {
  if (!state.rules.teamMode || aId === bId) return false;
  const a = getPlayer(state, aId);
  const b = getPlayer(state, bId);
  return a !== undefined && b !== undefined && a.team !== null && a.team === b.team;
}

/** Returns a player's active teammate in 2v2 mode, if any. */
export function getActiveTeammate(state: GameState, playerId: string): PlayerState | null {
  if (!state.rules.teamMode) return null;
  const player = getPlayer(state, playerId);
  if (!player || player.team === null) return null;
  return (
    state.players.find(
      (p) => p.id !== playerId && !p.bankrupt && p.team === player.team,
    ) ?? null
  );
}

/**
 * Arranges 4 players for 2v2 in strictly alternating seat order: Team 0, Team 1, Team 0, Team 1.
 * Per monopoly-game.io/en: teammates must not move back to back.
 */
export function arrangeTeamSeats(inputs: readonly PlayerCreateInput[]): Array<PlayerCreateInput & { team: 0 | 1 }> {
  const team0: Array<PlayerCreateInput & { team: 0 }> = [];
  const team1: Array<PlayerCreateInput & { team: 1 }> = [];
  const unassigned: PlayerCreateInput[] = [];

  for (const input of inputs) {
    if (input.team === 0 && team0.length < 2) {
      team0.push({ ...input, team: 0 });
    } else if (input.team === 1 && team1.length < 2) {
      team1.push({ ...input, team: 1 });
    } else {
      unassigned.push(input);
    }
  }

  for (const input of unassigned) {
    if (team0.length <= team1.length && team0.length < 2) {
      team0.push({ ...input, team: 0 });
    } else {
      team1.push({ ...input, team: 1 });
    }
  }

  return [team0[0]!, team1[0]!, team0[1]!, team1[1]!];
}

/** Creates an ActionResult failure object. */
export function fail(error: string): ActionResult {
  return { ok: false, error, events: [] };
}

/** Creates an ActionResult success object. */
export function ok(events: GameEvent[]): ActionResult {
  return { ok: true, events };
}

/**
 * Checks whether the game has ended (1 active player left, or 1 team left in 2v2).
 * Transitions state.phase to game_over when concluded.
 */
export function checkVictory(state: GameState, nowMs: number, events: GameEvent[]): boolean {
  if (state.phase.kind === "game_over") return true;

  const active = getActivePlayers(state);
  if (active.length === 0) {
    clearTerminalState(state);
    state.phase = { kind: "game_over", winnerIds: [], winningTeam: null };
    events.push(emitEvent(state, nowMs, "game_ended", "All players are bankrupt. Draw!"));
    return true;
  }

  if (state.rules.teamMode) {
    const aliveTeams = new Set(active.map((p) => p.team));
    if (aliveTeams.size === 1) {
      const winningTeam = active[0]!.team!;
      const winnerIds = state.players.filter((p) => p.team === winningTeam).map((p) => p.id);
      const winnerNames = state.players
        .filter((p) => p.team === winningTeam)
        .map((p) => p.name)
        .join(" & ");
      clearTerminalState(state);
      state.phase = { kind: "game_over", winnerIds, winningTeam };
      events.push(
        emitEvent(
          state,
          nowMs,
          "game_ended",
          `Team ${winningTeam + 1} (${winnerNames}) wins the game!`,
          undefined,
          { winnerIds, winningTeam },
        ),
      );
      return true;
    }
    return false;
  }

  if (active.length === 1) {
    const winner = active[0]!;
    clearTerminalState(state);
    state.phase = { kind: "game_over", winnerIds: [winner.id], winningTeam: null };
    events.push(
      emitEvent(
        state,
        nowMs,
        "game_ended",
        `${winner.name} wins the game!`,
        winner.id,
        { winnerIds: [winner.id] },
      ),
    );
    return true;
  }

  return false;
}

/** Clears transient scheduling/pause state when the game ends. */
function clearTerminalState(state: GameState): void {
  state.paused = false;
  state.pausedAtMs = null;
  state.pauseVote = null;
  state.resumeConfirmations = [];
  state.auctionQueue = [];
  state.pendingM1PlayerId = null;
  state.extraTurnGranted = false;
  state.turnTimeoutCharged = false;
  state.turnTimerSuspendedAtMs = null;
}

/**
 * Resumes a paused game while preserving outstanding timers. Timers created during
 * the pause are stored on the frozen (paused) clock, so shifting every timer by the
 * full paused duration gives them their full remaining window after resume.
 */
export function unpauseGame(state: GameState, nowMs: number): void {
  if (!state.paused) return;
  const pausedAt = state.pausedAtMs ?? nowMs;
  const pausedMs = Math.max(0, nowMs - pausedAt);
  state.paused = false;
  state.pausedAtMs = null;
  state.resumeConfirmations = [];
  state.clockStartedAtMs = nowMs;
  state.turnStartedAtMs += pausedMs;
  if (state.turnTimerSuspendedAtMs !== null) state.turnTimerSuspendedAtMs += pausedMs;
  if (state.phase.kind === "auction" && state.phase.deadlineMs !== null) {
    state.phase.deadlineMs += pausedMs;
  }
  if (state.phase.kind === "sealed_auction" && state.phase.deadlineMs !== null) {
    state.phase.deadlineMs += pausedMs;
  }
  if (state.phase.kind === "reroll_decision") {
    state.phase.deadlineMs += pausedMs;
  }
  if (state.phase.kind === "debt") {
    if (state.phase.deadlineMs !== null) state.phase.deadlineMs += pausedMs;
    const parked = state.phase.onResolved;
    if (parked.type === "auction_win" && parked.queuedAuctions) {
      for (const queued of parked.queuedAuctions) {
        if (queued.deadlineMs !== null) queued.deadlineMs += pausedMs;
      }
    }
  }
  for (const queued of state.auctionQueue) {
    if (queued.deadlineMs !== null) queued.deadlineMs += pausedMs;
  }
}

/**
 * Cancels all pending trades involving a player (e.g. upon bankruptcy).
 */
export function cancelTradesForPlayer(state: GameState, playerId: string, nowMs: number, events: GameEvent[]): void {
  const remaining = [];
  for (const trade of state.pendingTrades) {
    if (trade.fromPlayerId === playerId || trade.toPlayerId === playerId) {
      events.push(
        emitEvent(state, nowMs, "trade_cancelled", `Trade ${trade.id} was cancelled.`, playerId, {
          tradeId: trade.id,
        }),
      );
    } else {
      remaining.push(trade);
    }
  }
  state.pendingTrades = remaining;
}

/** Cancels every pending trade and emits a trade_cancelled event for each. */
export function cancelAllTrades(state: GameState, nowMs: number, events: GameEvent[]): void {
  const trades = state.pendingTrades;
  state.pendingTrades = [];
  for (const trade of trades) {
    events.push(
      emitEvent(state, nowMs, "trade_cancelled", `Trade ${trade.id} was cancelled.`, trade.fromPlayerId, {
        tradeId: trade.id,
      }),
    );
  }
}

/** True when an auction's property still satisfies the reason it was created for. */
export function isAuctionPropertyValid(state: GameState, auction: AuctionState): boolean {
  const prop = state.properties[auction.position];
  if (!prop) return false;
  if (auction.reason === "declined") return prop.ownerId === null && !prop.mortgaged;
  return prop.ownerId === auction.originPlayerId && prop.mortgaged;
}

/**
 * Removes a player from every queued auction, dropping entries whose property is
 * no longer eligible. Queued auctions are only activated later if still valid.
 */
export function pruneQueuedAuctionsForPlayer(state: GameState, playerId: string): void {
  const remaining: AuctionState[] = [];
  for (const queued of state.auctionQueue) {
    if (
      queued.originPlayerId === playerId &&
      (queued.reason === "mortgage_expired" || queued.reason === "own_mortgage")
    ) {
      continue;
    }
    queued.eligibleOrder = queued.eligibleOrder.filter((id) => {
      if (id === playerId) return false;
      const p = getPlayer(state, id);
      return p !== undefined && !p.bankrupt;
    });
    queued.passedPlayerIds = queued.passedPlayerIds.filter((id) => id !== playerId);
    if (queued.highestBidderId === playerId) {
      queued.highestBidderId = null;
      queued.hasBid = false;
      queued.currentBid = queued.openingBid;
    }
    if (queued.eligibleOrder.length === 0) continue;
    if (queued.currentBidderIndex >= queued.eligibleOrder.length) queued.currentBidderIndex = 0;
    if (!isAuctionPropertyValid(state, queued)) continue;
    remaining.push(queued);
  }
  state.auctionQueue = remaining;
}

/**
 * Executes bankruptcy for `debtorId`.
 * Rules from monopoly-game.io/en:
 * - If owing an opponent (creditorId !== null): cash and properties transfer to creditor,
 *   with all buildings removed and mortgages cleared.
 * - If owing the bank (creditorId === null):
 *   - In 2v2 with an active teammate: cash and properties transfer to teammate (buildings removed, mortgages cleared).
 *   - Otherwise: properties return unowned to the bank (buildings removed, mortgages cleared).
 */
export function executeBankruptcy(
  state: GameState,
  debtorId: string,
  creditorId: string | null,
  reason: string,
  nowMs: number,
  events: GameEvent[],
): void {
  const debtor = getPlayer(state, debtorId);
  if (!debtor || debtor.bankrupt) return;

  const eliminatedCount = state.players.filter((p) => p.bankrupt).length;
  debtor.bankrupt = true;
  debtor.eliminatedOrder = eliminatedCount + 1;
  debtor.inJail = false;
  debtor.jailAttempts = 0;

  if (debtor.getOutOfJailFreeCards > 0) {
    returnJailCardToDiscard(state, debtor.getOutOfJailFreeCards);
    debtor.getOutOfJailFreeCards = 0;
  }

  cancelTradesForPlayer(state, debtorId, nowMs, events);
  pruneQueuedAuctionsForPlayer(state, debtorId);

  // If the bankrupt player was the creditor of the open debt, that debt now belongs to the bank.
  if (state.phase.kind === "debt" && state.phase.creditorId === debtorId) {
    state.phase.creditorId = null;
  }

  // Determine recipient: explicit creditor, else 2v2 active teammate on bank debt, else bank (null)
  let recipient: PlayerState | null = null;
  if (creditorId !== null) {
    const c = getPlayer(state, creditorId);
    if (c && !c.bankrupt) recipient = c;
  } else if (state.rules.teamMode) {
    recipient = getActiveTeammate(state, debtorId);
  }

  const remainingCash = Math.max(0, debtor.cash);
  debtor.cash = 0;

  const transferredPositions: number[] = [];
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== debtorId) continue;
    prop.buildingLevel = 0;
    prop.mortgaged = false;
    prop.mortgageRoundsLeft = null;
    prop.ownerId = recipient ? recipient.id : null;
    transferredPositions.push(prop.position);
  }

  if (recipient) {
    recipient.cash += remainingCash;
    const isInherited = creditorId === null;
    events.push(
      emitEvent(
        state,
        nowMs,
        "player_bankrupt",
        isInherited
          ? `${debtor.name} went bankrupt (${reason}). Teammate ${recipient.name} inherited $${remainingCash.toLocaleString()} and ${transferredPositions.length} properties.`
          : `${debtor.name} went bankrupt to ${recipient.name} (${reason}), transferring $${remainingCash.toLocaleString()} and ${transferredPositions.length} properties (mortgages cleared).`,
        debtor.id,
        {
          creditorId: recipient.id,
          inherited: isInherited,
          cashTransferred: remainingCash,
          propertiesTransferred: transferredPositions,
        },
      ),
    );
  } else {
    events.push(
      emitEvent(
        state,
        nowMs,
        "player_bankrupt",
        `${debtor.name} went bankrupt to the bank (${reason}). ${transferredPositions.length} properties returned unowned.`,
        debtor.id,
        {
          creditorId: null,
          propertiesReturned: transferredPositions,
        },
      ),
    );
  }

  // If the bankrupt player was the one holding the active turn, ensure turn advances cleanly
  state.extraTurnGranted = false;
  if (state.pendingM1PlayerId === debtorId) state.pendingM1PlayerId = null;
  if (!checkVictory(state, nowMs, events) && debtor.id === getCurrentPlayer(state).id) {
    const ph = state.phase;
    const ownsPhase =
      ph.kind === "pre_roll" ||
      ph.kind === "jail_turn" ||
      (ph.kind === "debt" && ph.debtorId === debtor.id) ||
      ((ph.kind === "buy_decision" ||
        ph.kind === "casino" ||
        ph.kind === "speed_bus_choice" ||
        ph.kind === "speed_triple_choice") &&
        ph.playerId === debtor.id);
    if (ownsPhase) {
      state.phase = { kind: "post_roll" };
    }
  }

  // If the last human player was eliminated while paused, nobody could confirm a resume.
  if (state.phase.kind !== "game_over" && getActivePlayers(state).every((p) => p.isBot)) {
    state.pauseVote = null;
    if (state.paused) {
      unpauseGame(state, nowMs);
      events.push(
        emitEvent(state, nowMs, "game_resumed", "No human players remain — game resumed automatically."),
      );
    }
  }
}

/**
 * Transfers `grossAmount` from `payer` to `creditor` (or bank if null), applying
 * progressive rent tax when `isRent` is true.
 * Returns true if paid immediately; false if debt resolution or bankruptcy was triggered.
 */
export function chargePayment(
  state: GameState,
  payer: PlayerState,
  creditor: PlayerState | null,
  grossAmount: number,
  reason: string,
  isRent: boolean,
  nowMs: number,
  events: GameEvent[],
  onResolved: Extract<GameState["phase"], { kind: "debt" }>["onResolved"],
): boolean {
  if (grossAmount <= 0) return true;

  if (payer.cash >= grossAmount) {
    payer.cash -= grossAmount;
    if (creditor) {
      if (isRent) {
        const elapsedMin = getActiveElapsedMinutes(state, nowMs);
        const taxRate = getRentTaxRate(state.rules, elapsedMin);
        const { taxAmount, netToOwner } = applyRentTax(grossAmount, taxRate);
        creditor.cash += netToOwner;
        events.push(
          emitEvent(
            state,
            nowMs,
            "rent_paid",
            taxAmount > 0
              ? `${payer.name} paid $${grossAmount.toLocaleString()} rent to ${creditor.name} (${reason}). Bank took $${taxAmount.toLocaleString()} tax (${Math.round(taxRate * 100)}%).`
              : `${payer.name} paid $${grossAmount.toLocaleString()} rent to ${creditor.name} (${reason}).`,
            payer.id,
            { creditorId: creditor.id, grossRent: grossAmount, taxAmount, netToOwner, taxRate },
          ),
        );
      } else {
        creditor.cash += grossAmount;
      }
    } else {
      events.push(
        emitEvent(
          state,
          nowMs,
          "tax_paid",
          `${payer.name} paid $${grossAmount.toLocaleString()} (${reason}).`,
          payer.id,
          { amount: grossAmount, reason },
        ),
      );
    }
    return true;
  }

  // Not enough cash on hand: check if liquidatable net worth covers the debt
  const maxLiquid = getLiquidatableAssets(payer, state.properties, state.rules);
  if (maxLiquid < grossAmount) {
    executeBankruptcy(state, payer.id, creditor ? creditor.id : null, reason, nowMs, events);
    return false;
  }

  // Open 60-second Debt Resolution window
  const timerNow = state.paused && state.pausedAtMs !== null ? Math.min(nowMs, state.pausedAtMs) : nowMs;
  state.phase = {
    kind: "debt",
    debtorId: payer.id,
    creditorId: creditor ? creditor.id : null,
    amountOwed: grossAmount,
    reason,
    isRent,
    deadlineMs: timerNow + state.rules.debtTimerSeconds * 1000,
    onResolved,
  };
  events.push(
    emitEvent(
      state,
      nowMs,
      "debt_opened",
      `${payer.name} owes $${grossAmount.toLocaleString()} (${reason}) and must raise $${(grossAmount - payer.cash).toLocaleString()} within ${state.rules.debtTimerSeconds}s.`,
      payer.id,
      { amountOwed: grossAmount, shortfall: grossAmount - payer.cash, creditorId: creditor?.id ?? null },
    ),
  );
  return false;
}
export interface UpgradablePropertyInfo {
  position: number;
  name: string;
  group: PropertyGroupId;
  currentLevel: 0 | 1 | 2 | 3 | 4;
  nextLevel: 1 | 2 | 3 | 4 | 5;
  cost: number;
}

/**
 * Returns the maximum building level `playerId` may build to in `group`.
 * - Classic (`requireFullSetToBuild: true`): 5 if full group owned, else 0.
 * - Gamermon Logic 1 (`requireFullSetToBuild: false`):
 *   1 owned -> Lv 2 · 2 of 3 owned -> Lv 3 · Full set -> Lv 5 (Corporation).
 */
export function getMaxBuildLevel(
  properties: Record<number, PropertyState>,
  playerId: string,
  group: PropertyGroupId,
  rules: Pick<RulesConfig, "requireFullSetToBuild" | "boardLayout">,
): number {
  const layout: BoardLayout = rules.boardLayout ?? "classic40";
  const info = getGroupsFor(layout)[group];
  if (!info || info.positions.length === 0 || !info.buildable || info.buildCost === null) return 0;
  if (rules.requireFullSetToBuild) {
    return ownsFullGroup(properties, playerId, group, layout) ? 5 : 0;
  }
  const total = info.positions.length;
  const owned = info.positions.filter(
    (pos) => properties[pos]?.ownerId === playerId && !properties[pos]?.mortgaged,
  ).length;
  if (owned === 0) return 0;
  if (owned >= total) return 5;
  if (owned === 2 && total === 3) return 3;
  return 2;
}

/** True if `playerId` owns any property with buildings in `group`. */
export function ownerGroupHasBuildings(
  properties: Record<number, PropertyState>,
  playerId: string,
  group: PropertyGroupId,
  layout: BoardLayout = "classic40",
): boolean {
  const info = getGroupsFor(layout)[group];
  return info.positions.some(
    (pos) => properties[pos]?.ownerId === playerId && (properties[pos]?.buildingLevel ?? 0) > 0,
  );
}

/**
 * Returns legal targets for Gamermon's interactive Mystery cards (classic + Möbius).
 * Reused by the engine, AI bots, and UI tile-highlighting so client and server never drift.
 */
export function getMysteryCardTargets(
  state: GameState,
  playerId: string,
  cardId: InteractiveMysteryCardId,
): { eligiblePlayerIds: string[]; eligiblePositions: number[] } {
  const layout: BoardLayout = state.rules.boardLayout ?? "classic40";
  if (cardId === "shared_cash_gift" || cardId === "nebula_swap") {
    return {
      eligiblePlayerIds: getActivePlayers(state)
        .filter((p) => p.id !== playerId)
        .map((p) => p.id),
      eligiblePositions: [],
    };
  }
  if (cardId === "cast_out_rim") {
    return {
      eligiblePlayerIds: getActivePlayers(state).map((p) => p.id),
      eligiblePositions: [],
    };
  }
  if (cardId === "cataclysm") {
    const drawer = getPlayer(state, playerId);
    const currentRing = drawer ? getRingFor(layout, drawer.position) : 0;
    const eligiblePositions: number[] = [];
    for (const prop of Object.values(state.properties)) {
      if (!prop.ownerId || prop.buildingLevel <= 0) continue;
      if (getRingFor(layout, prop.position) !== currentRing) continue;
      const owner = getPlayer(state, prop.ownerId);
      if (!owner || owner.bankrupt) continue;
      eligiblePositions.push(prop.position);
    }
    return {
      eligiblePlayerIds: [],
      eligiblePositions: eligiblePositions.sort((a, b) => a - b),
    };
  }

  const isSelf = cardId === "self_level_up" || cardId === "self_demolition";
  const isLevelUp = cardId === "self_level_up" || cardId === "opponent_level_up";
  const eligiblePositions: number[] = [];

  for (const prop of Object.values(state.properties)) {
    if (!prop.ownerId) continue;
    const owner = getPlayer(state, prop.ownerId);
    if (!owner || owner.bankrupt) continue;
    if (isSelf && prop.ownerId !== playerId) continue;
    if (!isSelf && prop.ownerId === playerId) continue;

    const space = getSpace(prop.position, layout);
    if (space.kind !== "company" || space.buildCost === null) continue;

    if (isLevelUp) {
      // Level Up Mystery cards bypass Logic 1's cap (capped only at Lv 5 Corporation).
      if (prop.mortgaged || prop.buildingLevel >= 5) continue;
    } else {
      if (prop.buildingLevel <= 0) continue;
    }
    eligiblePositions.push(prop.position);
  }

  return {
    eligiblePlayerIds: [],
    eligiblePositions: eligiblePositions.sort((a, b) => a - b),
  };
}

/**
 * Returns every property owned by `playerId` that can legally be upgraded right now.
 * Respects `requireFullSetToBuild` (Logic 1 sector-scaled cap by default), mortgages,
 * even-building (when owning the full set or classic rule), one-build-per-group-per-turn,
 * Showdown sell limit, and cash.
 */
export function getUpgradableProperties(
  state: GameState,
  playerId: string,
): UpgradablePropertyInfo[] {
  if (state.paused || state.phase.kind === "game_over") return [];
  const current = getCurrentPlayer(state);
  if (current.id !== playerId) return [];
  if (state.phase.kind !== "pre_roll" && state.phase.kind !== "jail_turn") return [];

  const result: UpgradablePropertyInfo[] = [];
  const onePerTurn =
    state.rules.oneBuildPerGroupPerTurn ||
    (state.rules.mode === "showdown" && current.soldBuildingThisTurn);

  const layout: BoardLayout = state.rules.boardLayout ?? "classic40";
  const groups = getGroupsFor(layout);
  for (const [groupIdStr, group] of Object.entries(groups)) {
    const groupId = groupIdStr as PropertyGroupId;
    if (!group.buildable || group.buildCost === null || group.positions.length === 0) continue;
    const maxLevel = getMaxBuildLevel(state.properties, playerId, groupId, state.rules);
    if (maxLevel === 0) continue;

    const fullOwned = ownsFullGroup(state.properties, playerId, groupId, layout);
    if (fullOwned && groupHasMortgage(state.properties, groupId, layout)) continue;
    if (onePerTurn && current.builtGroupsThisTurn.includes(groupId)) continue;
    if (current.cash < group.buildCost) continue;

    const ownedPositions = group.positions.filter(
      (pos) => state.properties[pos]?.ownerId === playerId && !state.properties[pos]?.mortgaged,
    );
    if (ownedPositions.length === 0) continue;
    const levels = ownedPositions.map((pos) => state.properties[pos]!.buildingLevel);
    const minLevel = Math.min(...levels);

    for (const pos of ownedPositions) {
      const prop = state.properties[pos]!;
      if (prop.mortgaged) continue;
      if (prop.buildingLevel >= maxLevel) continue;
      if (
        state.rules.buildEvenly &&
        (state.rules.requireFullSetToBuild || fullOwned) &&
        prop.buildingLevel > minLevel
      ) {
        continue;
      }
      const company = getCompany(pos, layout);
      result.push({
        position: pos,
        name: company.name,
        group: groupId,
        currentLevel: prop.buildingLevel as 0 | 1 | 2 | 3 | 4,
        nextLevel: (prop.buildingLevel + 1) as 1 | 2 | 3 | 4 | 5,
        cost: group.buildCost,
      });
    }
  }

  return result.sort((a, b) => a.position - b.position);
}

export interface SetCompletionTip {
  groupId: PropertyGroupId;
  groupName: string;
  ownedCount: number;
  totalCount: number;
  missingPosition: number;
  missingName: string;
  missingOwnerId: string | null;
  missingOwnerName: string | null;
  message: string;
}

/**
 * Returns helpful tips whenever `playerId` is exactly 1 company away from completing
 * a color group, Finance set, or Industry set.
 */
export function getSetCompletionTips(
  state: GameState,
  playerId: string,
): SetCompletionTip[] {
  const tips: SetCompletionTip[] = [];

  const layout: BoardLayout = state.rules.boardLayout ?? "classic40";
  for (const [groupIdStr, group] of Object.entries(getGroupsFor(layout))) {
    const groupId = groupIdStr as PropertyGroupId;
    if (group.positions.length === 0) continue;
    const missing = group.positions.filter((pos) => state.properties[pos]?.ownerId !== playerId);
    if (missing.length !== 1) continue;

    const missingPos = missing[0]!;
    const missingCompany = getCompany(missingPos, layout);
    const missingOwnerId = state.properties[missingPos]?.ownerId ?? null;
    const missingOwner = missingOwnerId ? getPlayer(state, missingOwnerId) : undefined;
    const ownedCount = group.positions.length - 1;

    const actionHint =
      missingOwner && !missingOwner.bankrupt
        ? `owned by **${missingOwner.name}** — try proposing a trade!`
        : `still **unowned** ($${missingCompany.price.toLocaleString()}) — watch for it!`;

    tips.push({
      groupId,
      groupName: group.name,
      ownedCount,
      totalCount: group.positions.length,
      missingPosition: missingPos,
      missingName: missingCompany.name,
      missingOwnerId,
      missingOwnerName: missingOwner?.name ?? null,
      message: `**${group.name}** (${ownedCount}/${group.positions.length}): need **${missingCompany.name} (#${missingPos})**, ${actionHint}`,
    });
  }

  return tips;
}

/** Formats a building level (0-5) as crisp star symbols. */
export function formatLevelStars(level: number): string {
  const clamped = Math.max(0, Math.min(5, Math.floor(level)));
  return "★".repeat(clamped) + "☆".repeat(5 - clamped);
}

export interface MortgageablePropertyInfo {
  position: number;
  name: string;
  group: PropertyGroupId;
  mortgageValue: number;
  price: number;
}

/**
 * Returns every property owned by `playerId` that can legally be mortgaged right now.
 * Mirrors the exact checks enforced by `mortgageProperty`.
 */
export function getMortgageableProperties(
  state: GameState,
  playerId: string,
): MortgageablePropertyInfo[] {
  if (state.paused || state.phase.kind === "game_over") return [];
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return [];

  const allowedInDebt = state.phase.kind === "debt" && state.phase.debtorId === playerId;
  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedInDebt && !allowedOwnTurn) return [];

  const layout: BoardLayout = state.rules.boardLayout ?? "classic40";
  const result: MortgageablePropertyInfo[] = [];
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId || prop.mortgaged) continue;
    const company = getCompany(prop.position, layout);
    if (company.buildCost !== null) {
      const hasBlockingBuildings = state.rules.requireFullSetToBuild
        ? groupHasBuildings(state.properties, company.group, layout)
        : ownerGroupHasBuildings(state.properties, playerId, company.group, layout);
      if (hasBlockingBuildings) continue;
    }
    result.push({
      position: prop.position,
      name: company.name,
      group: company.group,
      mortgageValue: company.mortgageValue,
      price: company.price,
    });
  }
  return result.sort((a, b) => a.position - b.position);
}

export interface UnmortgageablePropertyInfo {
  position: number;
  name: string;
  group: PropertyGroupId;
  cost: number;
  roundsLeft: number;
  affordable: boolean;
}

/**
 * Returns every mortgaged property owned by `playerId` that can be unmortgaged on their turn.
 * Mirrors the exact checks enforced by `unmortgageProperty`, tagging whether cash covers the cost.
 */
export function getUnmortgageableProperties(
  state: GameState,
  playerId: string,
): UnmortgageablePropertyInfo[] {
  if (state.paused || state.phase.kind === "game_over") return [];
  const player = getPlayer(state, playerId);
  if (!player || player.bankrupt) return [];

  const allowedOwnTurn =
    getCurrentPlayer(state).id === playerId &&
    (state.phase.kind === "pre_roll" || state.phase.kind === "jail_turn" || state.phase.kind === "post_roll");
  if (!allowedOwnTurn) return [];

  const layout: BoardLayout = state.rules.boardLayout ?? "classic40";
  const result: UnmortgageablePropertyInfo[] = [];
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId || !prop.mortgaged) continue;
    const company = getCompany(prop.position, layout);
    const cost = getUnmortgageCost(company);
    result.push({
      position: prop.position,
      name: company.name,
      group: company.group,
      cost,
      roundsLeft: prop.mortgageRoundsLeft ?? 0,
      affordable: player.cash >= cost,
    });
  }
  return result.sort((a, b) => a.position - b.position);
}

import {
  advanceBy,
  calculateRent,
  getCompany,
  getGroupsFor,
  getUnmortgageCost,
  groupHasBuildings,
  groupHasMortgage,
  ownsFullGroup,
} from "./board.js";
import {
  acceptRoll,
  acceptTrade,
  buildUpgrade,
  buyProperty,
  chooseSpeedBusMove,
  chooseSpeedTripleTarget,
  declineProperty,
  declineTrade,
  endTurn,
  mortgageProperty,
  passAuction,
  payDebt,
  payJailFine,
  placeAuctionBid,
  playCasino,
  resolveMysteryChoice,
  rollDice,
  sellBuilding,
  skipCasino,
  submitSealedBid,
  surrender,
  tradePhaseError,
  unmortgageProperty,
  useJailFreeCard,
  useRerollCharge,
} from "./actions.js";
import { calculateTradeSideValue } from "./economy.js";
import {
  areTeammates,
  getActivePlayers,
  getCurrentPlayer,
  getMaxBuildLevel,
  getPlayer,
  ownerGroupHasBuildings,
} from "./helpers.js";
import { defaultRng, type Rng } from "./rng.js";
import type { ActionResult, BotDifficulty, GameState, PlayerState, PropertyGroupId } from "./types.js";

/**
 * Evaluates a company's strategic ceiling & cash cushion scaled to the game's starting cash
 * (matches monopoly-game.io/en bot design: reserve scales linearly with starting money).
 */
function getCashReserve(state: GameState, difficulty: BotDifficulty): number {
  const scale = state.rules.startingCash / 15000;
  const base = difficulty === "hard" ? 2500 : difficulty === "normal" ? 3000 : 3500;
  return Math.round(base * scale);
}

/** True if buying/winning `position` completes a monopoly for `playerId`. */
function completesGroup(state: GameState, playerId: string, position: number): boolean {
  const layout = state.rules.boardLayout ?? "classic40";
  const company = getCompany(position, layout);
  const info = getGroupsFor(layout)[company.group];
  return info.positions.length > 0 && info.positions.every(
    (pos) => pos === position || state.properties[pos]?.ownerId === playerId,
  );
}

/** True if `position` would complete a monopoly for any non-teammate opponent. */
function blocksOpponentGroup(state: GameState, playerId: string, position: number): boolean {
  return getActivePlayers(state).some(
    (p) => p.id !== playerId && !areTeammates(state, playerId, p.id) && completesGroup(state, p.id, position),
  );
}

/** Returns max building level this AI difficulty targets per monopoly. */
function getTargetBuildLevel(difficulty: BotDifficulty): number {
  switch (difficulty) {
    case "easy":
      return 2;
    case "normal":
      return 3;
    case "hard":
      return 5;
  }
}

/** Picks the best Casino numbers (null to skip) based on cash cushion. */
function decideCasino(state: GameState, player: PlayerState, rng: Rng): number[] | null {
  const reserve = getCashReserve(state, player.botDifficulty ?? "normal");
  if (player.cash < state.rules.casinoBetAmount + reserve) {
    return null;
  }
  const pickCount = player.botDifficulty === "hard" ? 3 : 2;
  const pool = [1, 2, 3, 4, 5, 6];
  const picks: number[] = [];
  for (let i = 0; i < pickCount; i++) {
    const idx = Math.floor(rng.next() * pool.length);
    picks.push(pool.splice(idx, 1)[0]!);
  }
  return picks;
}

/** Executes the next build/unmortgage step for a bot before rolling. */
function tryPreRollManagement(
  state: GameState,
  player: PlayerState,
  nowMs: number,
): ActionResult | null {
  const difficulty = player.botDifficulty ?? "normal";
  const reserve = getCashReserve(state, difficulty);

  const layout = state.rules.boardLayout ?? "classic40";
  const groups = getGroupsFor(layout);

  // 1. Unmortgage endangered properties first (especially if mortgage timer <= 2)
  const mortgaged = Object.values(state.properties)
    .filter((p) => p.ownerId === player.id && p.mortgaged)
    .sort((a, b) => (a.mortgageRoundsLeft ?? 99) - (b.mortgageRoundsLeft ?? 99));

  for (const prop of mortgaged) {
    const cost = getUnmortgageCost(getCompany(prop.position, layout));
    const urgent = (prop.mortgageRoundsLeft ?? 99) <= 2;
    if (player.cash >= cost + (urgent ? 0 : reserve)) {
      const res = unmortgageProperty(state, player.id, prop.position, nowMs);
      if (res.ok) return res;
    }
  }

  // 2. Build on eligible sectors (respects Logic 1 sector-scaled cap or classic full-set rule)
  const maxTarget = getTargetBuildLevel(difficulty);
  const ownedGroups = (Object.keys(groups) as PropertyGroupId[]).filter((gid) => {
    const g = groups[gid];
    if (!g.buildable || g.positions.length === 0) return false;
    const cap = getMaxBuildLevel(state.properties, player.id, gid, state.rules);
    if (cap === 0) return false;
    if (ownsFullGroup(state.properties, player.id, gid, layout) && groupHasMortgage(state.properties, gid, layout)) {
      return false;
    }
    return true;
  });

  // Prioritize high-ROI Mid/Inner rings on Möbius, plus classic orange/pink/red
  const priorityOrder: PropertyGroupId[] = [
    "absolute_sovereigns",
    "constellation_nebulas",
    "primordial_thrones",
    "arcane_orders",
    "pantheons",
    "martial_guilds",
    "immortal_sects",
    "social",
    "cafes",
    "airlines",
    "marketplaces",
    "technology",
    "automotive",
    "apparel",
    "supermarkets",
  ];
  ownedGroups.sort((a, b) => priorityOrder.indexOf(a) - priorityOrder.indexOf(b));

  for (const gid of ownedGroups) {
    const info = groups[gid];
    if (!info.buildCost || player.cash < info.buildCost + reserve * 0.5) continue;
    const cap = Math.min(maxTarget, getMaxBuildLevel(state.properties, player.id, gid, state.rules));

    const candidates = info.positions
      .map((pos) => state.properties[pos]!)
      .filter((p) => p.ownerId === player.id && !p.mortgaged && p.buildingLevel < cap)
      .sort((a, b) => a.buildingLevel - b.buildingLevel);

    for (const candidate of candidates) {
      const res = buildUpgrade(state, player.id, candidate.position, nowMs);
      if (res.ok) return res;
    }
  }

  return null;
}

/** Handles liquidating assets for a bot facing debt resolution. */
function handleBotDebt(
  state: GameState,
  player: PlayerState,
  amountOwed: number,
  nowMs: number,
  rng: Rng,
): ActionResult {
  if (player.cash >= amountOwed) {
    return payDebt(state, player.id, nowMs, rng);
  }

  const layout = state.rules.boardLayout ?? "classic40";
  // 1. Mortgage bare unmortgaged properties without buildings first, protecting complete color sets!
  const mortgageCandidates = Object.values(state.properties)
    .filter((p) => {
      if (p.ownerId !== player.id || p.mortgaged) return false;
      const c = getCompany(p.position, layout);
      if (c.buildCost === null) return true;
      return state.rules.requireFullSetToBuild
        ? !groupHasBuildings(state.properties, c.group, layout)
        : !ownerGroupHasBuildings(state.properties, player.id, c.group, layout);
    })
    .sort((a, b) => {
      const ca = getCompany(a.position, layout);
      const cb = getCompany(b.position, layout);
      const aSet = ownsFullGroup(state.properties, player.id, ca.group, layout) ? 1 : 0;
      const bSet = ownsFullGroup(state.properties, player.id, cb.group, layout) ? 1 : 0;
      if (aSet !== bSet) return aSet - bSet; // sacrifice non-monopoly tiles before breaking a full set
      return ca.price - cb.price;
    });

  if (mortgageCandidates.length > 0) {
    const res = mortgageProperty(state, player.id, mortgageCandidates[0]!.position, nowMs);
    if (res.ok) return res;
  }

  // 2. Otherwise sell highest-level buildings first (respecting even building)
  const buildCandidates = Object.values(state.properties)
    .filter((p) => p.ownerId === player.id && p.buildingLevel > 0)
    .sort((a, b) => b.buildingLevel - a.buildingLevel);

  for (const cand of buildCandidates) {
    const res = sellBuilding(state, player.id, cand.position, nowMs);
    if (res.ok) return res;
  }

  return surrender(state, player.id, nowMs, rng);
}

/**
 * Computes and executes a single step for whichever bot currently needs to act.
 * Returns null if no bot is required to act right now.
 */
export function runBotStep(
  state: GameState,
  nowMs = Date.now(),
  rng: Rng = defaultRng,
): ActionResult | null {
  if (state.phase.kind === "game_over" || state.paused) return null;

  // Answer pending trades addressed to bots first
  const botTrade = state.pendingTrades.find((t) => getPlayer(state, t.toPlayerId)?.isBot);
  if (botTrade) {
    const bot = getPlayer(state, botTrade.toPlayerId)!;
    if (tradePhaseError(state, botTrade.fromPlayerId) !== null) {
      return declineTrade(state, bot.id, botTrade.id, nowMs);
    }
    const difficulty = bot.botDifficulty ?? "normal";
    // Accept trades that offer fair total value (incl. properties), or complete bot's set without handing over a monopoly.
    const completesBot = botTrade.offer.properties.some((p) => completesGroup(state, bot.id, p));
    const givesOppMonopoly = botTrade.request.properties.some((p) =>
      completesGroup(state, botTrade.fromPlayerId, p),
    );
    const layout = state.rules.boardLayout ?? "classic40";
    const offerValue = calculateTradeSideValue(botTrade.offer, state.properties, layout);
    const requestValue = calculateTradeSideValue(botTrade.request, state.properties, layout);
    const teammateGift = areTeammates(state, bot.id, botTrade.fromPlayerId);
    const fairOrBetter = offerValue >= requestValue * (difficulty === "easy" ? 0.85 : 1.0);
    if (teammateGift || (completesBot && !givesOppMonopoly) || (!givesOppMonopoly && fairOrBetter)) {
      const accepted = acceptTrade(state, bot.id, botTrade.id, nowMs);
      if (accepted.ok) return accepted;
      // The offer may have expired while re-validating; make sure the bot still makes progress.
      const declined = declineTrade(state, bot.id, botTrade.id, nowMs);
      if (declined.ok) return declined;
      return { ok: true, events: accepted.events };
    }
    return declineTrade(state, bot.id, botTrade.id, nowMs);
  }

  switch (state.phase.kind) {
    case "auction": {
      const bidderId = state.phase.eligibleOrder[state.phase.currentBidderIndex];
      const bidder = bidderId ? getPlayer(state, bidderId) : undefined;
      if (!bidder || !bidder.isBot) return null;

      // Never bid up an auction against your own winning teammate in 2v2!
      if (state.phase.highestBidderId && areTeammates(state, bidder.id, state.phase.highestBidderId)) {
        return passAuction(state, bidder.id, nowMs, rng);
      }

      const layout = state.rules.boardLayout ?? "classic40";
      const difficulty = bidder.botDifficulty ?? "normal";
      const company = getCompany(state.phase.position, layout);
      const completesMine = completesGroup(state, bidder.id, state.phase.position);
      const blocksOpp = blocksOpponentGroup(state, bidder.id, state.phase.position);

      let maxWilling = company.price * (difficulty === "easy" ? 0.85 : difficulty === "normal" ? 1.05 : 1.15);
      if (completesMine) maxWilling = company.price * 1.45;
      if (blocksOpp && difficulty === "hard") maxWilling = Math.max(maxWilling, company.price * 1.35);

      const reserve = getCashReserve(state, difficulty);
      const available = bidder.cash - (completesMine ? 0 : reserve * 0.4);
      const ceiling = Math.min(Math.floor(maxWilling), Math.floor(available));

      if (!state.phase.hasBid && state.phase.openingBid <= ceiling) {
        return placeAuctionBid(state, bidder.id, { amount: state.phase.openingBid }, nowMs, rng);
      }

      const nextBid = state.phase.currentBid + state.phase.minIncrement;
      if (nextBid <= ceiling) {
        return placeAuctionBid(state, bidder.id, { amount: nextBid }, nowMs, rng);
      }
      return passAuction(state, bidder.id, nowMs, rng);
    }

    case "sealed_auction": {
      const auction = state.phase;
      const pendingId = auction.eligiblePlayerIds.find((id) => {
        const p = getPlayer(state, id);
        return p && !p.bankrupt && p.isBot && auction.submissions[id] === undefined;
      });
      if (!pendingId) return null;
      const bidder = getPlayer(state, pendingId)!;
      const layout = state.rules.boardLayout ?? "classic40";
      const difficulty = bidder.botDifficulty ?? "normal";
      const company = getCompany(auction.position, layout);
      const completesMine = completesGroup(state, bidder.id, auction.position);
      const blocksOpp = blocksOpponentGroup(state, bidder.id, auction.position);

      let target = company.price * (difficulty === "easy" ? 0.65 : difficulty === "normal" ? 0.85 : 1.0);
      if (completesMine) target = company.price * 1.25;
      if (blocksOpp && difficulty === "hard") target = Math.max(target, company.price * 1.1);

      const reserve = getCashReserve(state, difficulty);
      const maxSpend = bidder.cash - (completesMine ? 0 : reserve * 0.45);
      const bidAmount = Math.floor(Math.min(target, maxSpend) / 50) * 50;

      if (bidAmount >= auction.openingBid && bidAmount <= bidder.cash) {
        return submitSealedBid(state, bidder.id, { amount: bidAmount }, nowMs, rng);
      }
      return submitSealedBid(state, bidder.id, { pass: true }, nowMs, rng);
    }

    case "debt": {
      const debtor = getPlayer(state, state.phase.debtorId);
      if (!debtor || !debtor.isBot) return null;
      return handleBotDebt(state, debtor, state.phase.amountOwed, nowMs, rng);
    }

    case "buy_decision": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      const difficulty = player.botDifficulty ?? "normal";
      const cashAfter = player.cash - state.phase.price;
      const scale = state.rules.startingCash / 15000;
      const buyComfort = 8000 * scale;

      if (
        cashAfter >= 0 &&
        (cashAfter >= buyComfort ||
          completesGroup(state, player.id, state.phase.position) ||
          (difficulty === "hard" && blocksOpponentGroup(state, player.id, state.phase.position)) ||
          cashAfter >= getCashReserve(state, difficulty) * 0.5)
      ) {
        return buyProperty(state, player.id, nowMs, rng);
      }
      return declineProperty(state, player.id, nowMs, rng);
    }

    case "reroll_decision": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      const { roll, isJailRoll } = state.phase;
      if (isJailRoll && !roll.isDoubles && player.jailAttempts >= 1) {
        return useRerollCharge(state, player.id, nowMs, rng);
      }
      if (!isJailRoll && (player.botDifficulty ?? "normal") !== "easy") {
        const layout = state.rules.boardLayout ?? "classic40";
        const dest = advanceBy(player.position, roll.total, layout).position;
        const prop = state.properties[dest];
        if (prop?.ownerId && prop.ownerId !== player.id && !areTeammates(state, player.id, prop.ownerId)) {
          const owner = getPlayer(state, prop.ownerId);
          const rent = owner && !owner.inJail ? calculateRent(dest, state.properties, roll.total, layout) : 0;
          if (rent >= player.cash * 0.35 && rent >= 1500) {
            return useRerollCharge(state, player.id, nowMs, rng);
          }
        }
      }
      return acceptRoll(state, player.id, nowMs, rng);
    }

    case "mystery_choice": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      const { cardId, eligiblePlayerIds, eligiblePositions } = state.phase;
      const layout = state.rules.boardLayout ?? "classic40";
      if (cardId === "shared_cash_gift") {
        const teammate = eligiblePlayerIds.find((id) => areTeammates(state, player.id, id));
        const lowestCash = eligiblePlayerIds
          .map((id) => getPlayer(state, id))
          .filter((p): p is PlayerState => p !== undefined)
          .sort((a, b) => a.cash - b.cash)[0]?.id;
        return resolveMysteryChoice(state, player.id, { targetPlayerId: teammate ?? lowestCash }, nowMs, rng);
      }
      if (cardId === "cast_out_rim") {
        const richestRival = eligiblePlayerIds
          .filter((id) => id !== player.id && !areTeammates(state, player.id, id))
          .map((id) => getPlayer(state, id))
          .filter((p): p is PlayerState => p !== undefined)
          .sort((a, b) => b.position - a.position)[0]?.id;
        return resolveMysteryChoice(state, player.id, { targetPlayerId: richestRival ?? eligiblePlayerIds[0] }, nowMs, rng);
      }
      if (cardId === "nebula_swap") {
        const bestSwap = eligiblePlayerIds
          .map((id) => getPlayer(state, id))
          .filter((p): p is PlayerState => p !== undefined)
          .sort((a, b) => b.position - a.position)[0]?.id;
        return resolveMysteryChoice(state, player.id, { targetPlayerId: bestSwap }, nowMs, rng);
      }
      if (cardId === "self_level_up") {
        const best = [...eligiblePositions].sort(
          (a, b) => getCompany(b, layout).price - getCompany(a, layout).price,
        )[0];
        return resolveMysteryChoice(state, player.id, { position: best }, nowMs, rng);
      }
      if (cardId === "opponent_level_up") {
        const teammatePos = eligiblePositions.find((pos) => {
          const o = state.properties[pos]?.ownerId;
          return o ? areTeammates(state, player.id, o) : false;
        });
        const safest = [...eligiblePositions].sort(
          (a, b) => getCompany(a, layout).price - getCompany(b, layout).price,
        )[0];
        return resolveMysteryChoice(state, player.id, { position: teammatePos ?? safest }, nowMs, rng);
      }
      if (cardId === "self_demolition") {
        const cheapest = [...eligiblePositions].sort(
          (a, b) => getCompany(a, layout).price - getCompany(b, layout).price,
        )[0];
        return resolveMysteryChoice(state, player.id, { position: cheapest }, nowMs, rng);
      }
      // opponent_demolition / cataclysm: hit highest-level non-teammate property
      const nonTeam = eligiblePositions.filter((pos) => {
        const o = state.properties[pos]?.ownerId;
        return o ? !areTeammates(state, player.id, o) : false;
      });
      const pool = nonTeam.length > 0 ? nonTeam : eligiblePositions;
      const target = [...pool].sort((a, b) => {
        const propDiff = (state.properties[b]?.buildingLevel ?? 0) - (state.properties[a]?.buildingLevel ?? 0);
        return propDiff !== 0 ? propDiff : getCompany(b, layout).price - getCompany(a, layout).price;
      })[0];
      return resolveMysteryChoice(state, player.id, { position: target }, nowMs, rng);
    }

    case "casino": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      const picks = decideCasino(state, player, rng);
      if (picks) return playCasino(state, player.id, picks, nowMs, rng);
      return skipCasino(state, player.id, nowMs);
    }

    case "speed_bus_choice": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      return chooseSpeedBusMove(state, player.id, "sum", nowMs, rng);
    }

    case "speed_triple_choice": {
      const player = getPlayer(state, state.phase.playerId);
      if (!player || !player.isBot) return null;
      // Pick first unowned company, else GO
      const unowned = Object.values(state.properties).find((p) => p.ownerId === null);
      return chooseSpeedTripleTarget(state, player.id, unowned?.position ?? 0, nowMs, rng);
    }

    case "jail_turn": {
      const player = getCurrentPlayer(state);
      if (!player.isBot) return null;
      const earlyGame = state.round <= 15;
      if (earlyGame && player.getOutOfJailFreeCards > 0) {
        return useJailFreeCard(state, player.id, nowMs);
      }
      if (earlyGame && player.cash >= state.rules.jailFine + 2000) {
        return payJailFine(state, player.id, nowMs);
      }
      return rollDice(state, player.id, nowMs, rng);
    }

    case "pre_roll": {
      const player = getCurrentPlayer(state);
      if (!player.isBot) return null;
      const managed = tryPreRollManagement(state, player, nowMs);
      if (managed) return managed;
      return rollDice(state, player.id, nowMs, rng);
    }

    case "post_roll": {
      const player = getCurrentPlayer(state);
      if (!player.isBot) return null;
      return endTurn(state, player.id, nowMs);
    }
  }
}

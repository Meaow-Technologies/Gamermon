import { getCompaniesFor, getCompany, getGroupsFor, getMaxCompanyPriceFor } from "./board.js";
import { getActiveElapsedMinutes, getRentTaxRate, isSalaryActive } from "./economy.js";
import { areTeammates, getPlayer } from "./helpers.js";
import { defaultRng, randomIntUnbiased, type Rng } from "./rng.js";
import type {
  AuctionMood,
  AuctionParticipantView,
  AuctionQuote,
  AuctionState,
  GameEvent,
  GameState,
  PublicAuctionView,
  PublicSealedAuctionView,
  SealedAuctionState,
} from "./types.js";

/** Hard absolute dollar floor so no auction can ever drop to single- or two-digit bids. */
export const AUCTION_HARD_FLOOR = 150;

/** Lower/upper bounds for dynamic opening price curve. */
export const AUCTION_MIN_OPENING_RATIO = 0.2;
export const AUCTION_MAX_OPENING_RATIO = 1.0;

/** Lowest/highest possible reserve ratio produced by the intelligent floor engine. */
const DYNAMIC_FLOOR_ABS_MIN = 0.2;
const DYNAMIC_FLOOR_ABS_MAX = 0.85;

/** Mythological & fictional character masks assigned randomly during every auction. */
export const AUCTION_MASKS: readonly string[] = [
  "Great Sage Heaven's Equal",
  "Demon-like Judge of Fire",
  "Abyssal Black Flame Dragon",
  "Secretive Plotter",
  "Queen of the Darkest Springs",
  "Dao Ancestor Hongjun",
  "Goddess Nüwa",
  "The Six Paths of Reincarnation Houtu",
  "Golden Spirit Holy Mother",
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo50(value: number): number {
  return Math.round(value / 50) * 50;
}

function median(sortedAsc: readonly number[]): number {
  if (sortedAsc.length === 0) return 0;
  const mid = Math.floor(sortedAsc.length / 2);
  if (sortedAsc.length % 2 === 1) return sortedAsc[mid]!;
  return (sortedAsc[mid - 1]! + sortedAsc[mid]!) / 2;
}

export function getAuctionMood(economyIndex: number): AuctionMood {
  if (economyIndex < 0.25) return "cold";
  if (economyIndex < 0.45) return "cool";
  if (economyIndex < 0.65) return "balanced";
  if (economyIndex < 0.82) return "warm";
  return "hot";
}

export function formatAuctionMood(mood: AuctionMood): string {
  switch (mood) {
    case "cold":
      return "Cold Market";
    case "cool":
      return "Cool Market";
    case "balanced":
      return "Balanced Market";
    case "warm":
      return "Warm Market";
    case "hot":
      return "Hot Market";
  }
}

/**
 * Randomly assigns distinct mythological masks to each eligible bidder for a single auction.
 * Shuffled fresh every auction using unbiased rejection sampling so masks never correlate
 * with seat order or turn index.
 */
export function assignAuctionMasks(
  playerIds: readonly string[],
  rng: Rng = defaultRng,
): Record<string, string> {
  const pool = [...AUCTION_MASKS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomIntUnbiased(rng, 0, i);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const assigned: Record<string, string> = {};
  for (let i = 0; i < playerIds.length; i++) {
    assigned[playerIds[i]!] =
      i < pool.length ? pool[i]! : `Masked Bidder ${i - pool.length + 1}`;
  }
  return assigned;
}

/** Returns the anonymous mask label worn by `playerId` during this auction. */
export function getMaskForPlayer(auction: AuctionState, playerId: string): string {
  return auction.masks[playerId] ?? "Anonymous Bidder";
}

/**
 * Clean human-friendly minimum bid step ladder chosen once when an auction opens
 * and kept constant for the entire duration of that auction.
 */
const FRIENDLY_BID_STEPS: readonly number[] = [50, 100, 150, 200, 250, 300, 400, 500];

/**
 * Picks an easy, clean, persistent minimum raise increment from the property's
 * base price and live economy index (chosen once per auction; never escalates mid-bidding).
 */
export function computeAuctionMinIncrement(
  listedPrice: number,
  _openingBid: number,
  economyIndex: number,
  _bidCount = 0,
): number {
  const rate = 0.04 + clamp(economyIndex, 0, 1) * 0.04; // 4% cold -> 8% hot
  const raw = Math.max(50, listedPrice * rate);
  const capped = Math.min(raw, 500);
  let best = FRIENDLY_BID_STEPS[0]!;
  let bestDiff = Math.abs(capped - best);
  for (const step of FRIENDLY_BID_STEPS) {
    const diff = Math.abs(capped - step);
    if (diff < bestDiff) {
      best = step;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Economy-aware auction valuation engine (applies ONLY to auctions — never to direct buys,
 * rents, taxes, or other events).
 * Evaluates BOTH the dynamic opening bid AND the intelligent maximum-decrease floor
 * (`dynamicFloor`) from the property's original base price tier, live liquidity, scarcity,
 * sector contention / set-completion heat, development density, and rent-tax cooling.
 * Absolute safety floor is $150 (never single/two digits). If no bidder can afford the
 * intelligent floor, the lot goes cleanly unsold.
 */
export function computeAuctionOpeningQuote(
  state: GameState,
  position: number,
  eligibleIds: readonly string[],
  reason: AuctionState["reason"],
  nowMs: number,
): AuctionQuote {
  const layout = state.rules.boardLayout ?? "classic40";
  const company = getCompany(position, layout);
  const groupInfo = getGroupsFor(layout)[company.group];
  const totalCompanies = getCompaniesFor(layout).length;
  const maxPrice = getMaxCompanyPriceFor(layout);

  // 1. Eligible bidder liquidity (median protects fair prices from a single whale)
  const eligibleCashAsc = eligibleIds
    .map((id) => getPlayer(state, id)?.cash ?? 0)
    .sort((a, b) => a - b);
  const medianCash = median(eligibleCashAsc);
  const liquidityRatio = state.rules.startingCash > 0 ? medianCash / state.rules.startingCash : 0;
  const liquidityNorm = clamp(liquidityRatio / 1.4, 0, 1);

  // 2. Board scarcity: owned lots / 28
  let ownedCount = 0;
  let totalBuildingLevels = 0;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== null) ownedCount += 1;
    totalBuildingLevels += prop.buildingLevel;
  }
  const scarcityRatio = clamp(ownedCount / totalCompanies, 0, 1);

  // 3. Sector demand & set-completion heat among eligible bidders
  let interestedBidders = 0;
  let hasSetCompleter = false;
  for (const id of eligibleIds) {
    let ownedInGroup = 0;
    for (const pos of groupInfo.positions) {
      if (pos !== position && state.properties[pos]?.ownerId === id) {
        ownedInGroup += 1;
      }
    }
    if (ownedInGroup > 0) {
      interestedBidders += 1;
      if (ownedInGroup === groupInfo.positions.length - 1) {
        hasSetCompleter = true;
      }
    }
  }

  let sectorHeat = 0;
  if (interestedBidders === 1) sectorHeat = 0.32;
  else if (interestedBidders >= 2) sectorHeat = 0.62;
  if (hasSetCompleter) sectorHeat = Math.min(1, sectorHeat + 0.38);
  if (!groupInfo.buildable && interestedBidders >= 1) {
    // Finance/Industry synergy lifts sharply when another hub is held
    sectorHeat = Math.min(1, sectorHeat + 0.1);
  }
  if (reason !== "declined" && (state.properties[position]?.buildingLevel ?? 0) > 0) {
    sectorHeat = Math.min(1, sectorHeat + 0.12);
  }

  // 4. Macro velocity & rent-tax deflation cooling
  const devDensity = clamp(totalBuildingLevels / totalCompanies, 0, 1);
  const salaryFactor = isSalaryActive(state, nowMs) ? 0.2 : 0;
  const macroNorm = clamp(devDensity * 0.8 + salaryFactor, 0, 1);
  const elapsedMin = getActiveElapsedMinutes(state, nowMs);
  const rentTaxRate = getRentTaxRate(state.rules, elapsedMin);
  const rentTaxCooling = rentTaxRate * 0.38;

  const economyIndex = clamp(
    0.32 * liquidityNorm +
      0.28 * scarcityRatio +
      0.26 * sectorHeat +
      0.14 * macroNorm -
      rentTaxCooling,
    0,
    1,
  );

  // 5. Intelligent max-decrease floor (no flat hardcoded percentage!).
  //    Anchored to the property's original base-price tier (blue-chips resist fire-sales
  //    more strongly than starter lots) and continuously adjusted by live market conditions.
  const priceTier = clamp((company.price - 600) / Math.max(1, maxPrice - 600), 0, 1);
  const intrinsicReserve = 0.22 + 0.16 * priceTier + (!groupInfo.buildable ? 0.04 : 0);
  const dynamicFloorRatio = clamp(
    intrinsicReserve +
      0.14 * scarcityRatio +
      0.14 * sectorHeat +
      0.1 * liquidityNorm +
      0.08 * devDensity -
      0.14 * rentTaxRate,
    DYNAMIC_FLOOR_ABS_MIN,
    DYNAMIC_FLOOR_ABS_MAX,
  );
  const dynamicFloor = Math.min(
    company.price,
    Math.max(AUCTION_HARD_FLOOR, roundTo50(company.price * dynamicFloorRatio)),
  );

  // Opening bid scales smoothly between the dynamic reserve floor and 100% of listed price
  // (cold markets open near the floor; balanced/warm/hot markets open progressively above it).
  const rawRatio =
    dynamicFloorRatio + (AUCTION_MAX_OPENING_RATIO - dynamicFloorRatio) * economyIndex;
  let openingBid = Math.max(dynamicFloor, roundTo50(company.price * rawRatio));

  // 6. Competitive affordability guard: can cool opening down toward dynamicFloor,
  //    but NEVER breaches the intelligent max-decrease reserve floor.
  let affordabilityCapped = false;
  if (eligibleCashAsc.length > 0) {
    const highestCash = eligibleCashAsc[eligibleCashAsc.length - 1]!;
    const referenceCash =
      eligibleCashAsc.length >= 2 ? eligibleCashAsc[eligibleCashAsc.length - 2]! : highestCash;
    const fairCap = Math.floor((referenceCash * 0.65) / 50) * 50;

    if (openingBid > fairCap && openingBid > dynamicFloor) {
      openingBid = Math.max(dynamicFloor, fairCap);
      affordabilityCapped = true;
    }
  }

  // Clamp upper bound to listed price (100%)
  openingBid = Math.min(company.price, openingBid);
  const openingRatio =
    company.price > 0 ? Number((openingBid / company.price).toFixed(2)) : AUCTION_MIN_OPENING_RATIO;
  const floorRatio =
    company.price > 0 ? Number((dynamicFloor / company.price).toFixed(2)) : DYNAMIC_FLOOR_ABS_MIN;
  const mood = getAuctionMood(economyIndex);
  const minIncrement = computeAuctionMinIncrement(company.price, openingBid, economyIndex, 0);

  return {
    openingBid,
    openingRatio,
    floorBid: dynamicFloor,
    floorRatio,
    minIncrement,
    economyIndex: Number(economyIndex.toFixed(3)),
    mood,
    liquidityRatio: Number(liquidityRatio.toFixed(2)),
    scarcityRatio: Number(scarcityRatio.toFixed(2)),
    sectorHeat: Number(sectorHeat.toFixed(2)),
    affordabilityCapped,
  };
}

/**
 * Builds the viewer-scoped anonymous auction projection sent over WebSockets.
 * Strips all opponent identities while keeping self and `team2v2` teammates visible.
 */
export function buildPublicAuctionView(
  state: GameState,
  auction: AuctionState,
  viewerId: string,
): PublicAuctionView {
  const currentId = auction.eligibleOrder[auction.currentBidderIndex] ?? null;
  const highestId = auction.highestBidderId;

  const isVisibleToViewer = (playerId: string | null): boolean => {
    if (!playerId) return false;
    return playerId === viewerId || areTeammates(state, viewerId, playerId);
  };

  const labelFor = (playerId: string): { label: string; isSelf: boolean; isTeammate: boolean } => {
    const mask = getMaskForPlayer(auction, playerId);
    const isSelf = playerId === viewerId;
    const isTeammate = !isSelf && areTeammates(state, viewerId, playerId);
    const name = getPlayer(state, playerId)?.name ?? mask;
    if (isSelf) return { label: `You (${mask})`, isSelf: true, isTeammate: false };
    if (isTeammate) return { label: `${name} (${mask})`, isSelf: false, isTeammate: true };
    return { label: mask, isSelf: false, isTeammate: false };
  };

  const activeParticipants: AuctionParticipantView[] = auction.eligibleOrder.map((id) => {
    const info = labelFor(id);
    return {
      ...info,
      isCurrent: id === currentId,
      isHighest: id === highestId,
      passed: false,
    };
  });

  const passedParticipants: AuctionParticipantView[] = auction.passedPlayerIds.map((id) => {
    const info = labelFor(id);
    return {
      ...info,
      isCurrent: false,
      isHighest: false,
      passed: true,
    };
  });

  const teammateCurrentName =
    currentId && currentId !== viewerId && isVisibleToViewer(currentId)
      ? (getPlayer(state, currentId)?.name ?? null)
      : null;
  const teammateHighestName =
    highestId && highestId !== viewerId && isVisibleToViewer(highestId)
      ? (getPlayer(state, highestId)?.name ?? null)
      : null;

  return {
    currentMask: currentId ? getMaskForPlayer(auction, currentId) : null,
    highestMask: highestId ? getMaskForPlayer(auction, highestId) : null,
    activeCount: auction.eligibleOrder.length,
    isMyTurn: currentId === viewerId,
    youAreHighest: highestId === viewerId,
    youPassed: auction.passedPlayerIds.includes(viewerId),
    teammateCurrentName,
    teammateHighestName,
    participants: [...activeParticipants, ...passedParticipants],
  };
}

/**
 * Redacts `AuctionState` before sending it to any client socket so DevTools
 * inspection can never reveal who wears each mythological mask.
 */
export function redactAuctionState(auction: AuctionState): AuctionState {
  return {
    ...auction,
    originPlayerId: null,
    highestBidderId: null,
    eligibleOrder: [],
    currentBidderIndex: 0,
    passedPlayerIds: [],
    masks: {},
  };
}

/**
 * Redacts live auction events per viewer socket so non-teammate identities never leak
 * while `team2v2` teammates can still recognize each other's bids/passes.
 */
export function redactAuctionEventForViewer(
  event: GameEvent,
  state: GameState,
  viewerId: string,
): GameEvent {
  if (
    event.type !== "auction_started" &&
    event.type !== "auction_bid" &&
    event.type !== "auction_passed"
  ) {
    return event;
  }

  const data = event.data ?? {};
  const bidderTeam = typeof data.bidderTeam === "number" ? data.bidderTeam : null;
  const bidderName = typeof data.bidderName === "string" ? data.bidderName : null;
  const viewer = getPlayer(state, viewerId);
  const canRevealTeammate =
    state.rules.teamMode &&
    viewer !== undefined &&
    viewer.team !== null &&
    bidderTeam !== null &&
    viewer.team === bidderTeam &&
    bidderName !== null;

  const mask = typeof data.mask === "string" ? data.mask : null;
  let message = event.message;
  if (canRevealTeammate && mask && message.includes(mask)) {
    message = message.replace(mask, `${bidderName} [${mask}]`);
  }

  const { bidderName: _dropName, bidderTeam: _dropTeam, ...safeData } = data;
  return {
    seq: event.seq,
    timestampMs: event.timestampMs,
    round: event.round,
    type: event.type,
    message,
    ...(Object.keys(safeData).length > 0 ? { data: safeData } : {}),
  };
}

/**
 * Builds the viewer-scoped projection for a Surprise Auction sealed-bid round.
 * Guarantees NO player ever sees another player's secret bid before simultaneous reveal.
 */
export function buildPublicSealedAuctionView(
  state: GameState,
  auction: SealedAuctionState,
  viewerId: string,
): PublicSealedAuctionView {
  const isEligible = auction.eligiblePlayerIds.includes(viewerId);
  const yourSubmission = isEligible ? (auction.submissions[viewerId] ?? null) : null;
  const submittedCount = auction.eligiblePlayerIds.filter(
    (id) => auction.submissions[id] !== undefined,
  ).length;

  return {
    isEligible,
    youSubmitted: yourSubmission !== null,
    yourBid: yourSubmission,
    submittedCount,
    totalCount: auction.eligiblePlayerIds.length,
    participants: auction.eligiblePlayerIds.map((id) => ({
      label: id === viewerId ? "You" : (getPlayer(state, id)?.name ?? "Player"),
      isSelf: id === viewerId,
      submitted: auction.submissions[id] !== undefined,
    })),
  };
}

/** Strips every secret bid from `SealedAuctionState` before sending over WebSockets. */
export function redactSealedAuctionState(auction: SealedAuctionState): SealedAuctionState {
  return {
    ...auction,
    submissions: {},
  };
}

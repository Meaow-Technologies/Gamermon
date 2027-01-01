import { describe, expect, it } from "vitest";
import {
  AUCTION_HARD_FLOOR,
  AUCTION_MASKS,
  buildPublicAuctionView,
  buildUpgrade,
  computeAuctionOpeningQuote,
  createGame,
  createSeededRng,
  declineProperty,
  endTurn,
  getAuctionOpeningBid,
  mortgageProperty,
  passAuction,
  placeAuctionBid,
  redactAuctionEventForViewer,
  redactAuctionState,
  rollDice,
} from "../src/index.js";

function setupBuyDecision(position: number, declinerCash = 15000) {
  const state = createGame({
    id: "g-auction",
    mode: "classic",
    nowMs: 1000,
    players: [
      { id: "p1", name: "Alice" },
      { id: "p2", name: "Bob" },
      { id: "p3", name: "Carol" },
    ],
  });
  state.players[0]!.position = position;
  state.players[0]!.cash = declinerCash;
  state.phase = {
    kind: "buy_decision",
    playerId: "p1",
    position,
    price: getAuctionOpeningBid(1, { ...state.rules, auctionOpeningPriceRatio: 1 }),
  };
  return state;
}

describe("economy-aware anonymous auctions", () => {
  it("scales opening price and max-decrease floor intelligently from base-price tier + live economy", () => {
    const state = setupBuyDecision(1); // Lidl = $600 starter lot
    const res = declineProperty(state, "p1", 1000, createSeededRng(42));
    expect(res.ok).toBe(true);
    expect(state.phase.kind).toBe("auction");
    if (state.phase.kind !== "auction") return;

    expect(state.phase.openingBid).toBeGreaterThanOrEqual(AUCTION_HARD_FLOOR);
    expect(state.phase.openingBid).toBeLessThanOrEqual(600);
    expect(state.phase.currentBid).toBe(state.phase.openingBid);
    expect(state.phase.minIncrement).toBeGreaterThanOrEqual(50);
    // Decliner excluded by default; round-robin order starts with p2 then p3
    expect(state.phase.eligibleOrder).toEqual(["p2", "p3"]);
    // Every bidder gets a distinct requested mythological mask
    expect(AUCTION_MASKS).toContain(state.phase.masks.p2);
    expect(AUCTION_MASKS).toContain(state.phase.masks.p3);
    expect(state.phase.masks.p2).not.toBe(state.phase.masks.p3);
    // Opening event hides real names and omits playerId
    const startEv = res.events.find((e) => e.type === "auction_started")!;
    expect(startEv.playerId).toBeUndefined();
    expect(startEv.message).not.toContain("Bob");
    expect(startEv.message).not.toContain("Carol");
  });

  it("protects higher base-price properties with a stronger intelligent reserve floor and marks unaffordable lots unsold", () => {
    const state = setupBuyDecision(39); // Flagship = $4,000
    state.players[1]!.cash = 400;
    state.players[2]!.cash = 250;

    const cheapQuote = computeAuctionOpeningQuote(state, 1, ["p2", "p3"], "declined", 90 * 60_000);
    const flagshipQuote = computeAuctionOpeningQuote(state, 39, ["p2", "p3"], "declined", 90 * 60_000);
    // No flat hardcoded %: flagship retains a higher reserve ratio than a $600 starter lot
    expect(flagshipQuote.floorRatio).toBeGreaterThan(cheapQuote.floorRatio);
    expect(flagshipQuote.openingBid).toBe(flagshipQuote.floorBid);
    expect(flagshipQuote.openingBid).toBeGreaterThan(1000); // never drops to 1-2 digits or bargain trash

    const res = declineProperty(state, "p1", 90 * 60_000, createSeededRng(5));
    expect(res.ok).toBe(true);
    expect(state.properties[39]!.ownerId).toBeNull();
    expect(state.phase.kind).toBe("post_roll");
    const unsold = res.events.find((e) => e.type === "auction_unsold");
    expect(unsold).toBeDefined();
    expect(unsold!.message).toContain(`$${flagshipQuote.openingBid.toLocaleString()}`);
  });

  it("scales opening price higher in hot contested late-game economies and cools during rent tax crunches", () => {
    const early = createGame({
      id: "g-econ-early",
      mode: "classic",
      nowMs: 1000,
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
        { id: "p3", name: "Carol" },
      ],
    });
    const earlyQuote = computeAuctionOpeningQuote(early, 39, ["p2", "p3"], "declined", 1000);

    // Late hot table: most lots owned, high cash, high buildings, p2 one away from completing blue set (#37 owned)
    const late = createGame({
      id: "g-econ-late",
      mode: "classic",
      nowMs: 1000,
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
        { id: "p3", name: "Carol" },
      ],
    });
    late.players[1]!.cash = 24000;
    late.players[2]!.cash = 22000;
    for (const prop of Object.values(late.properties)) {
      if (prop.position !== 39) {
        prop.ownerId = prop.position % 2 === 0 ? "p2" : "p3";
        prop.buildingLevel = prop.position === 37 ? 2 : 1;
      }
    }
    late.properties[37]!.ownerId = "p2";
    const hotQuote = computeAuctionOpeningQuote(late, 39, ["p2", "p3"], "declined", 1000);

    expect(hotQuote.economyIndex).toBeGreaterThan(earlyQuote.economyIndex);
    expect(hotQuote.openingBid).toBeGreaterThan(earlyQuote.openingBid);

    // Cash crunch with rent tax active (90 min elapsed) cools both opening bid and reserve floor naturally
    late.players[1]!.cash = 1400;
    late.players[2]!.cash = 1100;
    const crunchQuote = computeAuctionOpeningQuote(late, 39, ["p2", "p3"], "declined", 90 * 60_000);
    expect(crunchQuote.openingBid).toBeLessThan(hotQuote.openingBid);
    expect(crunchQuote.floorBid).toBeLessThan(hotQuote.floorBid);
    expect(crunchQuote.openingBid).toBeGreaterThanOrEqual(crunchQuote.floorBid);
    expect(crunchQuote.floorBid).toBeGreaterThanOrEqual(AUCTION_HARD_FLOOR);
  });

  it("enforces round-robin bidding, dynamic minIncrement, custom bids, and winner unmasking", () => {
    const state = setupBuyDecision(39); // Flagship = $4,000
    declineProperty(state, "p1", 1000, createSeededRng(7));
    if (state.phase.kind !== "auction") return;

    const open = state.phase.openingBid;
    const firstInc = state.phase.minIncrement;
    const p2Mask = state.phase.masks.p2!;

    // Out-of-turn bidder rejected
    expect(placeAuctionBid(state, "p3", { amount: open }, 1100).ok).toBe(false);
    // Below minimum increment rejected
    expect(placeAuctionBid(state, "p2", { increment: Math.max(1, firstInc - 10) }, 1100).ok).toBe(false);

    // p2 opens at exact economy opening bid (minIncrement stays persistent)
    const b1 = placeAuctionBid(state, "p2", { amount: open }, 1100);
    expect(b1.ok).toBe(true);
    expect(b1.events[0]!.message).toContain(p2Mask);
    expect(b1.events[0]!.message).not.toContain("Bob");
    expect(state.phase.minIncrement).toBe(firstInc);

    // p3 raises by custom valid bid above minIncrement (still persistent!)
    const nextMin = state.phase.currentBid + state.phase.minIncrement;
    expect(placeAuctionBid(state, "p3", { amount: nextMin - 10 }, 1200).ok).toBe(false);
    expect(placeAuctionBid(state, "p3", { amount: nextMin + 150 }, 1200).ok).toBe(true);
    expect(state.phase.minIncrement).toBe(firstInc);
    const winningBid = state.phase.currentBid;

    // p2 passes -> p3 wins and mask is revealed!
    const passRes = passAuction(state, "p2", 1300);
    expect(passRes.ok).toBe(true);
    const wonEv = passRes.events.find((e) => e.type === "auction_won")!;
    expect(wonEv.message).toContain("unmasked");
    expect(wonEv.message).toContain("Carol");
    expect(state.phase.kind).toBe("post_roll");
    expect(state.properties[39]!.ownerId).toBe("p3");
    expect(state.players[2]!.cash).toBe(15000 - winningBid);
  });

  it("redacts opponent identities on wire while keeping team2v2 teammates visible to each other", () => {
    const state = createGame({
      id: "g-2v2-auction",
      mode: "team2v2",
      nowMs: 1000,
      players: [
        { id: "a1", name: "Alice", team: 0 },
        { id: "b1", name: "Bob", team: 1 },
        { id: "a2", name: "Arjun", team: 0 },
        { id: "b2", name: "Bella", team: 1 },
      ],
    });
    state.players[0]!.position = 6;
    state.phase = { kind: "buy_decision", playerId: "a1", position: 6, price: 1000 };
    declineProperty(state, "a1", 1000, createSeededRng(11));
    const phase = state.phase as unknown as import("../src/index.js").AuctionState;
    expect(phase.kind).toBe("auction");

    // First bidder is b1 (Bob, team 1)
    const bidRes = placeAuctionBid(state, "b1", { amount: phase.openingBid }, 1100);
    const bidEvent = bidRes.events[0]!;

    // Redacted wire state strips masks, eligibleOrder, highestBidderId
    const wire = redactAuctionState(phase);
    expect(wire.masks).toEqual({});
    expect(wire.eligibleOrder).toEqual([]);
    expect(wire.highestBidderId).toBeNull();

    // Opponent (Alice, team 0) sees ONLY mask, never "Bob"
    const aliceView = buildPublicAuctionView(state, phase, "a1");
    expect(aliceView.teammateHighestName).toBeNull();
    const aliceEv = redactAuctionEventForViewer(bidEvent, state, "a1");
    expect(aliceEv.message).not.toContain("Bob");

    // Teammate (Bella, team 1) DOES see Bob!
    const bellaView = buildPublicAuctionView(state, phase, "b2");
    expect(bellaView.teammateHighestName).toBe("Bob");
    const bellaEv = redactAuctionEventForViewer(bidEvent, state, "b2");
    expect(bellaEv.message).toContain("Bob");
  });

  it("leaves property unowned when all bidders pass", () => {
    const state = setupBuyDecision(1);
    declineProperty(state, "p1", 1000, createSeededRng(3));
    passAuction(state, "p2", 1100);
    passAuction(state, "p3", 1200);
    expect(state.properties[1]!.ownerId).toBeNull();
    expect(state.phase.kind).toBe("post_roll");
  });
});

describe("mortgages and 7-round expiry", () => {
  it("blocks mortgaging when group has buildings and triggers forced auction after 7 rounds", () => {
    const state = createGame({
      id: "g-mort",
      mode: "classic",
      nowMs: 0,
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
    });
    state.properties[1]!.ownerId = "p1";
    state.properties[3]!.ownerId = "p1";

    expect(buildUpgrade(state, "p1", 1, 100).ok).toBe(true);
    expect(mortgageProperty(state, "p1", 3, 200).ok).toBe(false);

    // Clear building and mortgage Walmart (#3)
    state.properties[1]!.buildingLevel = 0;
    expect(mortgageProperty(state, "p1", 3, 300).ok).toBe(true);
    expect(state.properties[3]!.mortgageRoundsLeft).toBe(7);

    // Advance 7 full turns back to p1
    for (let r = 0; r < 7; r++) {
      // Set p1/p2 phase cleanly to simulate turn cycling
      state.phase = { kind: "post_roll" };
      state.extraTurnGranted = false;
      endTurn(state, "p1", 1000 + r * 1000); // -> p2
      state.phase = { kind: "post_roll" };
      state.extraTurnGranted = false;
      endTurn(state, "p2", 1500 + r * 1000); // -> p1 (ticks mortgage!)
    }

    // After 7 rounds, Walmart enters forced economy-scaled anonymous auction
    expect(state.phase.kind).toBe("auction");
    if (state.phase.kind === "auction") {
      expect(state.phase.reason).toBe("mortgage_expired");
      expect(state.phase.openingBid).toBeGreaterThanOrEqual(AUCTION_HARD_FLOOR);
      expect(state.phase.openingBid).toBeLessThanOrEqual(600);
      // Former owner IS allowed to bid in mortgage_expired auctions
      expect(state.phase.eligibleOrder).toContain("p1");
    }

    // Ensure rolling is blocked during forced auction
    expect(rollDice(state, "p1", 99999).ok).toBe(false);
  });
});

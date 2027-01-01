import { describe, expect, it } from "vitest";
import {
  acceptRoll,
  acceptTrade,
  buildPublicSealedAuctionView,
  buildUpgrade,
  buyProperty,
  CHANCE_CARDS,
  createChanceDeck,
  createCryptoRng,
  createDiceBag,
  createGame,
  createSeededRng,
  DICE_BAG_RESHUFFLE_AT,
  drawHybrid2d6,
  getMaxBuildLevel,
  getRentTaxRate,
  handleTimeout,
  mortgageProperty,
  proposeTrade,
  randomIntUnbiased,
  resolveMysteryChoice,
  redactSealedAuctionState,
  rollDice,
  submitSealedBid,
  sellBuilding,
  STANDARD_CHANCE_IDS,
  useRerollCharge,
} from "../src/index.js";

describe("Gamermon Logic 1 building rule", () => {
  it("allows building up to Lv 2 on a solo property, Lv 3 on 2/3, and Lv 5 on full set", () => {
    const state = createGame({
      id: "logic1",
      mode: "custom",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      customRules: { oneBuildPerGroupPerTurn: false },
      rng: createSeededRng(1),
    });

    // Amazon (#26), AliExpress (#27), eBay (#29) = Marketplaces (3-tile group)
    state.properties[26]!.ownerId = "p1";
    expect(getMaxBuildLevel(state.properties, "p1", "marketplaces", state.rules)).toBe(2);

    expect(buildUpgrade(state, "p1", 26).ok).toBe(true);
    expect(buildUpgrade(state, "p1", 26).ok).toBe(true);
    expect(state.properties[26]!.buildingLevel).toBe(2);
    // Blocked at Lv 2 until owning a 2nd company
    expect(buildUpgrade(state, "p1", 26).ok).toBe(false);

    // Own 2 of 3 -> unlocks Lv 3
    state.properties[27]!.ownerId = "p1";
    expect(getMaxBuildLevel(state.properties, "p1", "marketplaces", state.rules)).toBe(3);
    expect(buildUpgrade(state, "p1", 26).ok).toBe(true);
    expect(state.properties[26]!.buildingLevel).toBe(3);
    expect(buildUpgrade(state, "p1", 26).ok).toBe(false);

    // Own all 3 -> unlocks Corporation (Lv 5) and enforces even building
    state.properties[29]!.ownerId = "p1";
    expect(getMaxBuildLevel(state.properties, "p1", "marketplaces", state.rules)).toBe(5);
    expect(buildUpgrade(state, "p1", 26).ok).toBe(false); // must level up 27 & 29 first
  });

  it("lets another player mortgage their bare property even if rival built in same sector", () => {
    const state = createGame({
      id: "logic1-mort",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(2),
    });
    state.properties[1]!.ownerId = "p1"; // Lidl
    state.properties[3]!.ownerId = "p2"; // Walmart
    expect(buildUpgrade(state, "p1", 1).ok).toBe(true);

    // Switch turn to Bob and verify he can mortgage his own bare Walmart
    state.currentPlayerIndex = 1;
    expect(mortgageProperty(state, "p2", 3).ok).toBe(true);
  });

  it("lets a player sell their own building even if a rival owns a higher-level property in the same sector", () => {
    const state = createGame({
      id: "logic1-sell-isolation",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(21),
    });
    state.properties[26]!.ownerId = "p1"; // Amazon
    state.properties[26]!.buildingLevel = 1;
    state.properties[27]!.ownerId = "p2"; // AliExpress
    state.properties[27]!.buildingLevel = 3; // boosted higher by Mystery card

    expect(sellBuilding(state, "p1", 26).ok).toBe(true);
    expect(state.properties[26]!.buildingLevel).toBe(0);
  });

  it("skips reroll_decision prompt when rollDice is triggered by a turn timeout", () => {
    const state = createGame({
      id: "reroll-timeout-skip",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      nowMs: 0,
      rng: createSeededRng(22),
    });
    state.players[0]!.rerollCharges = 1;
    handleTimeout(state, state.rules.turnTimerSeconds * 1000 + 1000, createSeededRng(23));
    expect(state.phase.kind).not.toBe("reroll_decision");
    expect(state.players[0]!.rerollCharges).toBe(1); // unused charge preserved
  });
});

describe("Gamermon 24-card Mystery deck & 6 custom cards", () => {
  it("trims duplicate Birthday & Investment Matures cards and adds 6 custom cards", () => {
    expect(STANDARD_CHANCE_IDS).toHaveLength(24);
    const deck = createChanceDeck(false, createSeededRng(7));
    expect(deck).toHaveLength(24);
    const showdownDeck = createChanceDeck(true, createSeededRng(7));
    expect(showdownDeck).toHaveLength(25);
    expect("birthday" in CHANCE_CARDS).toBe(false);
    expect("investment_matures" in CHANCE_CARDS).toBe(false);
    expect("shared_cash_gift" in CHANCE_CARDS).toBe(true);
    expect("self_level_up" in CHANCE_CARDS).toBe(true);
    expect("opponent_level_up" in CHANCE_CARDS).toBe(true);
    expect("self_demolition" in CHANCE_CARDS).toBe(true);
    expect("opponent_demolition" in CHANCE_CARDS).toBe(true);
    expect("surprise_auction" in CHANCE_CARDS).toBe(true);
  });

  it("Surprise Auction starts a secret sealed-bid auction, hides bids on wire, and awards highest bid", () => {
    const state = createGame({
      id: "g-surprise",
      mode: "classic",
      nowMs: 1000,
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
        { id: "p3", name: "Carol" },
      ],
    });
    state.players[0]!.position = 0;
    state.chanceDeck = ["surprise_auction"];
    // Roll 1+1 -> tile 2 (Chance)
    const rollRes = rollDice(state, "p1", 1000, { next: () => 0 });
    expect(rollRes.ok).toBe(true);
    expect(state.phase.kind).toBe("sealed_auction");
    if (state.phase.kind !== "sealed_auction") return;

    const targetPos = state.phase.position;
    const minBid = state.phase.openingBid;

    // p1 bids minBid, p2 bids minBid + 500, p3 passes
    expect(submitSealedBid(state, "p1", { amount: minBid }, 1100).ok).toBe(true);
    // Secrecy check: wire state strips all submissions; p2 sees count 1/3 but NOT p1's amount!
    const wire = redactSealedAuctionState(state.phase);
    expect(wire.submissions).toEqual({});
    const p2View = buildPublicSealedAuctionView(state, state.phase, "p2");
    expect(p2View.submittedCount).toBe(1);
    expect(p2View.youSubmitted).toBe(false);
    expect(p2View.yourBid).toBeNull();

    // Duplicate submission rejected
    expect(submitSealedBid(state, "p1", { amount: minBid + 200 }, 1150).ok).toBe(false);
    // Below minimum rejected
    expect(submitSealedBid(state, "p2", { amount: Math.max(1, minBid - 50) }, 1160).ok).toBe(false);

    expect(submitSealedBid(state, "p2", { amount: minBid + 500 }, 1200).ok).toBe(true);
    const done = submitSealedBid(state, "p3", { pass: true }, 1300, createSeededRng(9));
    expect(done.ok).toBe(true);
    expect(state.phase.kind).toBe("post_roll");
    expect(state.properties[targetPos]!.ownerId).toBe("p2");
    expect(state.players[1]!.cash).toBe(15000 - (minBid + 500));
    const wonEv = done.events.find((e) => e.type === "auction_won")!;
    expect(wonEv.message).toContain("Surprise Auction revealed");
    expect(wonEv.message).toContain("Bob wins");
  });

  it("Surprise Auction resolves cleanly when all companies are already owned", () => {
    const state = createGame({
      id: "g-surprise-full",
      mode: "classic",
      nowMs: 1000,
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
    });
    for (const prop of Object.values(state.properties)) {
      prop.ownerId = prop.position % 2 === 0 ? "p1" : "p2";
    }
    state.players[0]!.position = 0;
    state.chanceDeck = ["surprise_auction"];
    const res = rollDice(state, "p1", 1000, { next: () => 0 });
    expect(res.ok).toBe(true);
    expect(state.phase.kind).toBe("post_roll");
    expect(res.events.some((e) => e.type === "mystery_no_target")).toBe(true);
  });

  it("bypasses Logic 1 cap on free Level Up Mystery cards (up to Lv 5 Corp)", () => {
    const state = createGame({
      id: "mystery-lvl",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(3),
    });
    state.properties[26]!.ownerId = "p1";
    state.properties[26]!.buildingLevel = 2; // already at Logic 1 solo cap
    state.phase = {
      kind: "mystery_choice",
      playerId: "p1",
      cardId: "self_level_up",
      eligiblePlayerIds: [],
      eligiblePositions: [26],
      diceTotal: 7,
    };

    const res = resolveMysteryChoice(state, "p1", { position: 26 }, 1000, createSeededRng(4));
    expect(res.ok).toBe(true);
    expect(state.properties[26]!.buildingLevel).toBe(3); // bypassed Logic 1 cap!
  });

  it("emits luck no-op message when no opponent has built property for demolition", () => {
    const state = createGame({
      id: "mystery-noop",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(5),
    });
    // Force drawer to land on Chance (#2) with opponent_demolition on top of deck
    state.chanceDeck = ["opponent_demolition"];
    state.properties[1]!.ownerId = "p2"; // bare property, level 0
    state.players[0]!.position = 0;
    state.rules.rerollChargesEnabled = false;
    // Deterministic roll of 1 + 1 -> lands on Chance (#2) with no bag cushioning
    const rng = { next: () => 0 };
    const res = rollDice(state, "p1", 1000, rng);
    expect(res.ok).toBe(true);
    const noop = res.events.find((e) => e.type === "mystery_no_target");
    expect(noop?.message).toContain("Blame your luck!");
    const drawn = res.events.find((e) => e.type === "chance_drawn");
    expect(drawn?.data?.reveal).toBe(true);
  });

  it("awards Shared Cash Gift to both drawer and chosen player", () => {
    const state = createGame({
      id: "mystery-gift",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(9),
    });
    const beforeA = state.players[0]!.cash;
    const beforeB = state.players[1]!.cash;
    state.phase = {
      kind: "mystery_choice",
      playerId: "p1",
      cardId: "shared_cash_gift",
      eligiblePlayerIds: ["p2"],
      eligiblePositions: [],
      diceTotal: 6,
    };
    const res = resolveMysteryChoice(state, "p1", { targetPlayerId: "p2" }, 1000, createSeededRng(9));
    expect(res.ok).toBe(true);
    expect(state.players[0]!.cash).toBe(beforeA + 2000);
    expect(state.players[1]!.cash).toBe(beforeB + 2000);
  });
});

describe("Unbiased Multi-Factor Dice & Reroll Charges", () => {
  it("uses exact rejection sampling in randomIntUnbiased and ignores legacy diceBag", () => {
    const cryptoRng = createCryptoRng();
    const val = cryptoRng.next();
    expect(val).toBeGreaterThanOrEqual(0);
    expect(val).toBeLessThan(1);

    // Rejection sampling skips uint32 >= 4294967292 (range - (range % 6))
    const draws = [0xffff_ffff, 0xffff_fffc, 5];
    let i = 0;
    const mock = {
      nextUint32: () => draws[i++] ?? 0,
      next: () => 0,
    };
    expect(randomIntUnbiased(mock, 1, 6)).toBe(6); // skipped 2 biased values, accepted 5 -> 1+5
    expect(i).toBe(3);

    // Legacy diceBag contents must NOT alter rollDice outcomes
    const state = createGame({
      id: "no-bag-cushion",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      nowMs: 0,
      rng: createSeededRng(7),
    });
    state.diceBag = Array.from({ length: 36 }, () => [6, 6] as [number, number]);
    const res = rollDice(state, "p1", 1000, { next: () => 0 });
    expect(res.ok).toBe(true);
    expect(state.lastRoll?.die1).toBe(1);
    expect(state.lastRoll?.die2).toBe(1);
    expect(state.diceBag).toHaveLength(36); // untouched

    // Legacy helper still works if directly imported
    const bag = createDiceBag(createSeededRng(42)).slice(0, DICE_BAG_RESHUFFLE_AT);
    const drawn = drawHybrid2d6(bag, { next: () => 0.1 });
    expect(drawn.fromBag).toBe(true);
    expect(drawn.bag.length).toBe(35);
  });

  it("offers reroll_decision when holding a charge and keeps unused charge after timeout/salary end", () => {
    const state = createGame({
      id: "reroll",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      nowMs: 0,
      rng: createSeededRng(11),
    });
    state.players[0]!.rerollCharges = 1;
    const rollRes = rollDice(state, "p1", 1000, createSeededRng(12));
    expect(rollRes.ok).toBe(true);
    expect(state.phase.kind).toBe("reroll_decision");

    // Accepting keeps the charge untouched
    const keepRes = acceptRoll(state, "p1", 2000, createSeededRng(12));
    expect(keepRes.ok).toBe(true);
    expect(state.players[0]!.rerollCharges).toBe(1);

    // Using consumes the charge
    state.currentPlayerIndex = 0;
    state.phase = { kind: "pre_roll" };
    rollDice(state, "p1", 3000, createSeededRng(13));
    expect(state.phase.kind).toBe("reroll_decision");
    const rerollRes = useRerollCharge(state, "p1", 4000, createSeededRng(14));
    expect(rerollRes.ok).toBe(true);
    expect(state.players[0]!.rerollCharges).toBe(0);

    // Auto-timeout during reroll_decision accepts without charging a timeout strike
    state.players[0]!.rerollCharges = 1;
    state.currentPlayerIndex = 0;
    state.phase = { kind: "pre_roll" };
    rollDice(state, "p1", 5000, createSeededRng(15));
    expect(state.phase.kind).toBe("reroll_decision");
    handleTimeout(state, 5000 + state.rules.rerollDecisionSeconds * 1000 + 100, createSeededRng(16));
    expect(state.phase.kind).not.toBe("reroll_decision");
    expect(state.players[0]!.consecutiveTimeouts).toBe(0);
    expect(state.players[0]!.rerollCharges).toBe(1);
  });
});

describe("3-way Rent Tax presets", () => {
  it("supports soft (default), off, and harsh presets", () => {
    const soft = createGame({
      id: "t-soft",
      mode: "classic",
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
      ],
    }).rules;
    expect(soft.rentTaxMode).toBe("soft");
    expect(getRentTaxRate(soft, 59)).toBe(0);
    expect(getRentTaxRate(soft, 60)).toBeCloseTo(0.15);
    expect(getRentTaxRate(soft, 200)).toBeCloseTo(0.5); // capped at 50%

    const off = createGame({
      id: "t-off",
      mode: "custom",
      customRules: { rentTaxMode: "off" },
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
      ],
    }).rules;
    expect(getRentTaxRate(off, 500)).toBe(0);

    const harsh = createGame({
      id: "t-harsh",
      mode: "custom",
      customRules: { rentTaxMode: "harsh" },
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
      ],
    }).rules;
    expect(getRentTaxRate(harsh, 61)).toBeCloseTo(0.5);
    expect(getRentTaxRate(harsh, 200)).toBeCloseTo(0.99);
  });
});

describe("Color-set completion +1 level bonus (hardened)", () => {
  it("awards +1 level to all unmortgaged properties on Buy completion (capped at Lv 5)", () => {
    const state = createGame({
      id: "set-bonus-buy",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(31),
    });
    // Supermarkets: Lidl (#1), Walmart (#3)
    state.properties[1]!.ownerId = "p1";
    state.properties[1]!.buildingLevel = 1;
    state.phase = { kind: "buy_decision", playerId: "p1", position: 3, price: 600 };

    const res = buyProperty(state, "p1", 1000, createSeededRng(32));
    expect(res.ok).toBe(true);
    expect(state.properties[1]!.buildingLevel).toBe(2); // 1 -> 2
    expect(state.properties[3]!.buildingLevel).toBe(1); // 0 -> 1
    expect(state.setBonusAwardedGroups).toContain("supermarkets");
    expect(res.events.some((e) => e.type === "set_bonus_awarded")).toBe(true);
  });

  it("skips mortgaged properties and prevents sell/trade ping-pong double awards", () => {
    const state = createGame({
      id: "set-bonus-anti-exploit",
      mode: "classic",
      players: [
        { id: "p1", name: "Alice" },
        { id: "p2", name: "Bob" },
      ],
      rng: createSeededRng(33),
    });
    state.properties[1]!.ownerId = "p1";
    state.properties[1]!.mortgaged = true; // must NOT receive building
    state.properties[3]!.ownerId = "p2";
    state.properties[5]!.ownerId = "p1"; // Visa ($2,000) to trade fairly for Walmart ($600)

    const proposed = proposeTrade(
      state,
      "p1",
      "p2",
      { cash: 0, properties: [5] },
      { cash: 1400, properties: [3] },
      1000,
    );
    expect(proposed.ok).toBe(true);
    const tradeId = state.pendingTrades[0]!.id;
    const accepted = acceptTrade(state, "p2", tradeId, 1100);
    expect(accepted.ok).toBe(true);
    expect(state.properties[1]!.mortgaged).toBe(true);
    expect(state.properties[1]!.buildingLevel).toBe(0); // invariant preserved!
    expect(state.properties[3]!.buildingLevel).toBe(1); // Walmart unmortgaged -> +1!
    expect(state.setBonusAwardedGroups).toContain("supermarkets");

    // Attempt exploit: sell Walmart building, trade Walmart away, trade it back
    expect(sellBuilding(state, "p1", 3, 1200).ok).toBe(true);
    expect(state.properties[3]!.buildingLevel).toBe(0);
    const p2 = proposeTrade(
      state,
      "p1",
      "p2",
      { cash: 0, properties: [3] },
      { cash: 600, properties: [] },
      1300,
    );
    expect(p2.ok).toBe(true);
    expect(acceptTrade(state, "p2", state.pendingTrades[0]!.id, 1400).ok).toBe(true);
    const p3 = proposeTrade(
      state,
      "p1",
      "p2",
      { cash: 600, properties: [] },
      { cash: 0, properties: [3] },
      1500,
    );
    expect(p3.ok).toBe(true);
    expect(acceptTrade(state, "p2", state.pendingTrades[0]!.id, 1600).ok).toBe(true);
    // Must NOT award a second time!
    expect(state.properties[3]!.buildingLevel).toBe(0);
  });
});

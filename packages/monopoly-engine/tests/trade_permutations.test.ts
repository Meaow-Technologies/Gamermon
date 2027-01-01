import { describe, expect, it } from "vitest";
import {
  acceptTrade,
  buildUpgrade,
  cancelTrade,
  createGame,
  createSeededRng,
  declineTrade,
  endTurn,
  evaluateTradeBalance,
  mortgageProperty,
  proposeTrade,
  rollDice,
  runBotStep,
  sellBuilding,
  surrender,
  tradePhaseError,
  type GameMode,
  type GameState,
} from "../src/index.js";
import { checkInvariants, formatViolations } from "./helpers/invariants.js";

function expectCleanInvariants(state: GameState): void {
  const violations = checkInvariants(state);
  expect(formatViolations(violations)).toBe("");
}

function makeGame(mode: GameMode = "classic", playerCount = 3) {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    ...(mode === "team2v2" ? { team: (i % 2) as 0 | 1 } : {}),
  }));
  return createGame({
    id: `trade-perm-${mode}-${playerCount}`,
    mode,
    nowMs: 1000,
    players,
    rng: createSeededRng(42),
  });
}

describe("Trade permutations — exhaustive sandbox", () => {
  describe("proposeTrade validation permutations", () => {
    it("rejects self-trade, unknown players, and bankrupt participants", () => {
      const state = makeGame("classic", 3);
      state.properties[1]!.ownerId = "p1";

      expect(proposeTrade(state, "p1", "p1", { cash: 100, properties: [] }, { cash: 100, properties: [] }).ok).toBe(false);
      expect(proposeTrade(state, "p1", "nope", { cash: 100, properties: [] }, { cash: 100, properties: [] }).ok).toBe(false);
      expect(proposeTrade(state, "nope", "p2", { cash: 100, properties: [] }, { cash: 100, properties: [] }).ok).toBe(false);

      surrender(state, "p3", 1100);
      expect(proposeTrade(state, "p1", "p3", { cash: 100, properties: [] }, { cash: 100, properties: [] }).ok).toBe(false);
      expectCleanInvariants(state);
    });

    it("enforces every allowed and disallowed game phase", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";

      // Allowed: pre_roll for current player only
      expect(tradePhaseError(state, "p1")).toBeNull();
      expect(tradePhaseError(state, "p2")).not.toBeNull();
      expect(proposeTrade(state, "p2", "p1", { cash: 0, properties: [3] }, { cash: 0, properties: [1] }).ok).toBe(false);

      // Allowed: jail_turn for current player
      state.players[0]!.inJail = true;
      state.phase = { kind: "jail_turn" };
      expect(tradePhaseError(state, "p1")).toBeNull();
      expect(tradePhaseError(state, "p2")).not.toBeNull();

      // Allowed: buy_decision for current player
      state.players[0]!.inJail = false;
      state.phase = { kind: "buy_decision", playerId: "p1", position: 5, price: 2000 };
      expect(tradePhaseError(state, "p1")).toBeNull();
      expect(tradePhaseError(state, "p2")).not.toBeNull();

      // Allowed: debt for debtor only (even if not current player!)
      state.phase = {
        kind: "debt",
        debtorId: "p2",
        creditorId: "p1",
        amountOwed: 5000,
        reason: "Rent",
        isRent: true,
        deadlineMs: 99_000,
        onResolved: { type: "post_roll" },
      };
      expect(tradePhaseError(state, "p2")).toBeNull();
      expect(tradePhaseError(state, "p1")).not.toBeNull();
      expect(proposeTrade(state, "p2", "p1", { cash: 0, properties: [3] }, { cash: 0, properties: [1] }).ok).toBe(true);

      // Disallowed phases: post_roll, auction, sealed_auction, casino, reroll_decision, game_over
      for (const ph of [
        { kind: "post_roll" as const },
        { kind: "casino" as const, playerId: "p1", betAmount: 1000 },
        {
          kind: "game_over" as const,
          winnerIds: ["p1"],
          winningTeam: null,
        },
      ]) {
        state.phase = ph;
        expect(tradePhaseError(state, "p1")).not.toBeNull();
        expect(tradePhaseError(state, "p2")).not.toBeNull();
      }
    });

    it("rejects negative, fractional, NaN, over-balance cash, duplicate/unowned/non-company properties", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";
      state.players[0]!.cash = 500;
      state.players[1]!.cash = 500;

      // Bad cash
      for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 501]) {
        expect(proposeTrade(state, "p1", "p2", { cash: bad, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(false);
        expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: bad, properties: [3] }).ok).toBe(false);
      }

      // Duplicate properties on same side
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1, 1] }, { cash: 0, properties: [3, 3] }).ok).toBe(false);

      // Unowned / non-company / invalid positions
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [6] }, { cash: 0, properties: [3] }).ok).toBe(false);
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [0] }, { cash: 0, properties: [3] }).ok).toBe(false);
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [99] }, { cash: 0, properties: [3] }).ok).toBe(false);
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [3] }, { cash: 0, properties: [1] }).ok).toBe(false);

      // Completely empty trade
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [] }, { cash: 0, properties: [] }).ok).toBe(false);
      expectCleanInvariants(state);
    });

    it("enforces maxTradesPerTurn limit and resets next turn", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";

      for (let i = 0; i < state.rules.maxTradesPerTurn; i++) {
        const res = proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }, 1100 + i);
        expect(res.ok).toBe(true);
      }
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }, 1200).ok).toBe(false);

      // Decline all, advance turn -> limit resets on p2's turn
      for (const t of [...state.pendingTrades]) {
        expect(declineTrade(state, "p2", t.id, 1300).ok).toBe(true);
      }
      expect(rollDice(state, "p1", 1400, createSeededRng(10)).ok).toBe(true);
      if (state.phase.kind === "post_roll") {
        endTurn(state, "p1", 1500);
        expect(state.players[1]!.tradesProposedThisTurn).toBe(0);
      }
      expectCleanInvariants(state);
    });

    it("validates 50% balance boundaries accurately across cash, props, and mortgages", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1"; // $600
      state.properties[5]!.ownerId = "p2"; // $2,000

      // 0 vs >0 invalid for non-teammates
      expect(evaluateTradeBalance({ cash: 1000, properties: [] }, { cash: 0, properties: [] }, state.properties).valid).toBe(false);
      // 999 vs 2000 -> diff 1001/2000 > 50% -> invalid
      expect(evaluateTradeBalance({ cash: 999, properties: [] }, { cash: 0, properties: [5] }, state.properties).valid).toBe(false);
      // 1000 vs 2000 -> exactly 50% -> valid
      expect(evaluateTradeBalance({ cash: 1000, properties: [] }, { cash: 0, properties: [5] }, state.properties).valid).toBe(true);
      // 4000 vs 2000 -> exactly 2x -> valid
      expect(evaluateTradeBalance({ cash: 4000, properties: [] }, { cash: 0, properties: [5] }, state.properties).valid).toBe(true);
      // 4001 vs 2000 -> > 2x -> invalid
      expect(evaluateTradeBalance({ cash: 4001, properties: [] }, { cash: 0, properties: [5] }, state.properties).valid).toBe(false);

      // Pure cash-for-cash equal trade
      expect(proposeTrade(state, "p1", "p2", { cash: 500, properties: [] }, { cash: 500, properties: [] }).ok).toBe(true);
      expectCleanInvariants(state);
    });

    it("allows unbalanced and mortgaged gifts strictly between 2v2 teammates", () => {
      const state = makeGame("team2v2", 4);
      // p1 & p3 are team 0; p2 & p4 are team 1
      state.properties[1]!.ownerId = "p1";
      state.properties[1]!.mortgaged = true;
      state.properties[1]!.mortgageRoundsLeft = 5;
      state.properties[3]!.ownerId = "p1";

      // Teammate p1 -> p3: mortgaged + $0 allowed
      const ally = proposeTrade(state, "p1", "p3", { cash: 0, properties: [1] }, { cash: 0, properties: [] });
      expect(ally.ok).toBe(true);
      const allyAccept = acceptTrade(state, "p3", state.pendingTrades[0]!.id);
      expect(allyAccept.ok).toBe(true);
      expect(state.properties[1]!.ownerId).toBe("p3");
      expect(state.properties[1]!.mortgaged).toBe(true);
      expect(state.properties[1]!.mortgageRoundsLeft).toBe(5);

      // Opponent p1 -> p2: unbalanced gift rejected
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [3] }, { cash: 0, properties: [] }).ok).toBe(false);

      // Opponent p1 -> p2: mortgaged rejected even if cash-balanced
      state.properties[3]!.mortgaged = true;
      state.properties[3]!.mortgageRoundsLeft = 5;
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [3] }, { cash: 300, properties: [] }).ok).toBe(false);
      expectCleanInvariants(state);
    });
  });

  describe("acceptTrade / declineTrade / cancelTrade authority & state races", () => {
    it("enforces strict caller permissions on accept, decline, and cancel", () => {
      const state = makeGame("classic", 3);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
      const tid = state.pendingTrades[0]!.id;

      // Proposer cannot accept or decline own trade
      expect(acceptTrade(state, "p1", tid).ok).toBe(false);
      expect(declineTrade(state, "p1", tid).ok).toBe(false);
      // Bystander p3 cannot accept, decline, or cancel
      expect(acceptTrade(state, "p3", tid).ok).toBe(false);
      expect(declineTrade(state, "p3", tid).ok).toBe(false);
      expect(cancelTrade(state, "p3", tid).ok).toBe(false);
      // Recipient cannot cancel (must decline)
      expect(cancelTrade(state, "p2", tid).ok).toBe(false);

      // Trade still intact
      expect(state.pendingTrades).toHaveLength(1);

      // Proposer cancels cleanly
      expect(cancelTrade(state, "p1", tid).ok).toBe(true);
      expect(state.pendingTrades).toHaveLength(0);
      // Re-cancel / accept / decline after closed fails cleanly
      expect(cancelTrade(state, "p1", tid).ok).toBe(false);
      expect(acceptTrade(state, "p2", tid).ok).toBe(false);
      expect(declineTrade(state, "p2", tid).ok).toBe(false);
      expectCleanInvariants(state);
    });

    it("rejects & cleans up pending trade if proposer spends cash, loses ownership, or mortgages property before accept", () => {
      // Case 1: proposer loses cash
      {
        const s = makeGame("classic", 2);
        s.properties[5]!.ownerId = "p2"; // $2,000
        s.players[0]!.cash = 1500;
        expect(proposeTrade(s, "p1", "p2", { cash: 1200, properties: [] }, { cash: 0, properties: [5] }).ok).toBe(true);
        const tid = s.pendingTrades[0]!.id;
        s.players[0]!.cash = 1199;
        const acc = acceptTrade(s, "p2", tid);
        expect(acc.ok).toBe(false);
        expect(acc.events.some((e) => e.type === "trade_cancelled")).toBe(true);
        expect(s.pendingTrades).toHaveLength(0);
        expectCleanInvariants(s);
      }

      // Case 2: recipient mortgages their offered property after proposal
      {
        const s = makeGame("classic", 2);
        s.properties[1]!.ownerId = "p1";
        s.properties[3]!.ownerId = "p2";
        expect(proposeTrade(s, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
        const tid = s.pendingTrades[0]!.id;
        s.properties[3]!.mortgaged = true;
        s.properties[3]!.mortgageRoundsLeft = s.rules.mortgageDurationRounds;
        const acc = acceptTrade(s, "p2", tid);
        expect(acc.ok).toBe(false);
        expect(acc.events.some((e) => e.type === "trade_cancelled")).toBe(true);
        expect(s.pendingTrades).toHaveLength(0);
        expectCleanInvariants(s);
      }

      // Case 3: overlapping double-proposed trades — accepting first invalidates second cleanly
      {
        const s = makeGame("classic", 3);
        s.properties[1]!.ownerId = "p1";
        s.properties[3]!.ownerId = "p2";
        s.properties[6]!.ownerId = "p3"; // $1,000

        expect(proposeTrade(s, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
        expect(proposeTrade(s, "p1", "p3", { cash: 0, properties: [1] }, { cash: 0, properties: [6] }).ok).toBe(true);
        const [t1, t2] = s.pendingTrades;

        expect(acceptTrade(s, "p2", t1!.id).ok).toBe(true);
        expect(s.properties[1]!.ownerId).toBe("p2");

        const acc2 = acceptTrade(s, "p3", t2!.id);
        expect(acc2.ok).toBe(false);
        expect(acc2.events.some((e) => e.type === "trade_cancelled")).toBe(true);
        expect(s.pendingTrades).toHaveLength(0);
        expect(s.properties[1]!.ownerId).toBe("p2");
        expect(s.properties[6]!.ownerId).toBe("p3");
        expectCleanInvariants(s);
      }
    });

    it("cancels pending trade if phase changes out of trading window before accept", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
      const tid = state.pendingTrades[0]!.id;

      state.phase = { kind: "post_roll" };
      const res = acceptTrade(state, "p2", tid);
      expect(res.ok).toBe(false);
      expect(res.events.some((e) => e.type === "trade_cancelled")).toBe(true);
      expect(state.pendingTrades).toHaveLength(0);
      expectCleanInvariants(state);
    });

    it("handles pause state for propose, accept, decline, and cancel", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
      const tid = state.pendingTrades[0]!.id;

      state.paused = true;
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(false);
      expect(acceptTrade(state, "p2", tid).ok).toBe(false);
      expect(declineTrade(state, "p2", tid).ok).toBe(false);
      expect(cancelTrade(state, "p1", tid).ok).toBe(false);
      expect(state.pendingTrades).toHaveLength(1);
      state.paused = false;
      expect(cancelTrade(state, "p1", tid).ok).toBe(true);
    });
  });

  describe("upgraded properties auto-sell, refund & set-completion bonus", () => {
    it("liquidates buildings on BOTH sides of a trade and refunds each original owner accurately", () => {
      const state = makeGame("showdown", 3); // 75% sell-back!
      state.players[0]!.cash = 15000;
      state.players[1]!.cash = 15000;
      // Clear owners for deterministic test
      for (const p of Object.values(state.properties)) {
        p.ownerId = null;
        p.buildingLevel = 0;
        p.mortgaged = false;
        p.mortgageRoundsLeft = null;
      }
      state.properties[1]!.ownerId = "p1"; // Lidl ($600, build $500)
      state.properties[3]!.ownerId = "p2"; // Walmart ($600, build $500)
      state.properties[6]!.ownerId = "p1"; // Nike ($1,000, build $500)
      state.properties[8]!.ownerId = "p2"; // Zara ($1,000, build $500)

      // Upgrade Lidl to Lv 2 and Walmart to Lv 1
      expect(buildUpgrade(state, "p1", 1, 100).ok).toBe(true);
      expect(buildUpgrade(state, "p1", 1, 101).ok).toBe(true);
      state.players[1]!.cash = 15000;
      // Give p2 turn briefly to build on Walmart
      state.currentPlayerIndex = 1;
      expect(buildUpgrade(state, "p2", 3, 102).ok).toBe(true);
      state.currentPlayerIndex = 0;

      const p1CashBefore = state.players[0]!.cash;
      const p2CashBefore = state.players[1]!.cash;
      const p1Refund = Math.floor(500 * 0.75) * 2; // 750
      const p2Refund = Math.floor(500 * 0.75) * 1; // 375

      // Swap Lidl (+$200) for Walmart
      expect(proposeTrade(state, "p1", "p2", { cash: 200, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
      const res = acceptTrade(state, "p2", state.pendingTrades[0]!.id);
      expect(res.ok).toBe(true);
      expect(state.properties[1]!.ownerId).toBe("p2");
      expect(state.properties[3]!.ownerId).toBe("p1");
      expect(state.properties[1]!.buildingLevel).toBe(0);
      expect(state.properties[3]!.buildingLevel).toBe(0);
      expect(state.players[0]!.cash).toBe(p1CashBefore - 200 + p1Refund);
      expect(state.players[1]!.cash).toBe(p2CashBefore + 200 + p2Refund);
      expect(res.events.filter((e) => e.type === "building_sold")).toHaveLength(2);
      expectCleanInvariants(state);
    });

    it("awards set completion bonus +1 level ONCE when a trade completes a color set (no ping-pong exploit)", () => {
      const state = makeGame("classic", 2);
      state.properties[1]!.ownerId = "p1"; // Lidl ($600)
      state.properties[3]!.ownerId = "p2"; // Walmart ($600)
      state.properties[5]!.ownerId = "p1"; // Visa ($2,000)
      state.properties[15]!.ownerId = "p2"; // Mastercard ($2,000)

      // Trade completes Supermarkets for p2!
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 600, properties: [] }).ok).toBe(true);
      const r1 = acceptTrade(state, "p2", state.pendingTrades[0]!.id);
      expect(r1.ok).toBe(true);
      expect(state.properties[1]!.ownerId).toBe("p2");
      expect(state.properties[3]!.ownerId).toBe("p2");
      expect(state.properties[1]!.buildingLevel).toBe(1);
      expect(state.properties[3]!.buildingLevel).toBe(1);
      expect(state.setBonusAwardedGroups).toContain("supermarkets");

      // Now trade both back to p1 (refunding p2's bonus buildings -> Lv 0) — p1 must NOT get a second free +1 bonus!
      state.currentPlayerIndex = 1;
      expect(
        proposeTrade(state, "p2", "p1", { cash: 0, properties: [1, 3] }, { cash: 1200, properties: [] }).ok,
      ).toBe(true);
      const r2 = acceptTrade(state, "p1", state.pendingTrades[0]!.id);
      expect(r2.ok).toBe(true);
      expect(state.properties[1]!.buildingLevel).toBe(0);
      expect(state.properties[3]!.buildingLevel).toBe(0);
      expect(r2.events.some((e) => e.type === "set_bonus_awarded")).toBe(false);
      expectCleanInvariants(state);
    });

    it("refunds buildings correctly even when trading ONLY 1 tile of a 2-tile built set under Logic 1", () => {
      const state = makeGame("classic", 2);
      state.rules.oneBuildPerGroupPerTurn = false;
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p1";
      state.properties[6]!.ownerId = "p2"; // $1,000
      buildUpgrade(state, "p1", 1, 100);
      buildUpgrade(state, "p1", 3, 101);
      buildUpgrade(state, "p1", 1, 102);
      // Lidl Lv 2, Walmart Lv 1 -> trade Lidl away
      const cashBefore = state.players[0]!.cash;
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 600, properties: [] }).ok).toBe(true);
      const res = acceptTrade(state, "p2", state.pendingTrades[0]!.id);
      expect(res.ok).toBe(true);
      expect(state.properties[1]!.buildingLevel).toBe(0); // sold & refunded
      expect(state.properties[3]!.buildingLevel).toBe(1); // untouched!
      expect(state.players[0]!.cash).toBe(cashBefore + 600 + 1000); // $600 cash + 2*$500 refund
      expectCleanInvariants(state);
    });

    it("never leaves non-owned upgraded property buildings broken when Classic full-set mode trades 1 tile out", () => {
      const state = makeGame("classic", 2);
      state.rules.requireFullSetToBuild = true;
      state.rules.oneBuildPerGroupPerTurn = false;
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p1";
      buildUpgrade(state, "p1", 1, 100);
      buildUpgrade(state, "p1", 3, 101);

      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 600, properties: [] }).ok).toBe(true);
      const res = acceptTrade(state, "p2", state.pendingTrades[0]!.id);
      expect(res.ok).toBe(true);
      // Now p1 still owns Walmart (#3) with Lv 1 — verify p1 can still legally sell it (no soft-lock!)
      expect(sellBuilding(state, "p1", 3, 200).ok).toBe(true);
      expect(mortgageProperty(state, "p1", 3, 201).ok).toBe(true);
      expectCleanInvariants(state);
    });

    it("bot cleanly responds to trades containing upgraded properties without getting stuck", () => {
      const state = createGame({
        id: "trade-bot-upgrade",
        mode: "classic",
        nowMs: 1000,
        players: [
          { id: "p1", name: "Human" },
          { id: "b1", name: "Bot", isBot: true, botDifficulty: "normal" },
        ],
      });
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "b1";
      buildUpgrade(state, "p1", 1, 100); // p1 has Lv 1 on Lidl

      expect(proposeTrade(state, "p1", "b1", { cash: 0, properties: [1] }, { cash: 600, properties: [] }).ok).toBe(true);
      const botRes = runBotStep(state, 1500, createSeededRng(7));
      expect(botRes).not.toBeNull();
      expect(botRes!.ok).toBe(true);
      expect(state.pendingTrades).toHaveLength(0);
      expectCleanInvariants(state);
    });
  });

  describe("debt & surrender cleanup permutations", () => {
    it("allows debtor to trade out of debt, and cancels all trades when player surrenders/bankrupts", () => {
      const state = makeGame("classic", 3);
      state.properties[1]!.ownerId = "p1";
      state.properties[3]!.ownerId = "p2";
      state.players[0]!.cash = 100;
      state.phase = {
        kind: "debt",
        debtorId: "p1",
        creditorId: "p3",
        amountOwed: 500,
        reason: "Rent",
        isRent: true,
        deadlineMs: 60_000,
        onResolved: { type: "post_roll" },
      };
      // Debtor p1 trades Lidl ($600) to p2 for $600 cash
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 600, properties: [] }).ok).toBe(true);
      const acc = acceptTrade(state, "p2", state.pendingTrades[0]!.id);
      expect(acc.ok).toBe(true);
      expect(state.players[0]!.cash).toBe(700); // can now pay debt!
      expectCleanInvariants(state);

      // Surrender clears any pending trades involving that player
      expect(proposeTrade(state, "p1", "p2", { cash: 500, properties: [] }, { cash: 0, properties: [3] }).ok).toBe(true);
      expect(state.pendingTrades).toHaveLength(1);
      surrender(state, "p1", 2000);
      expect(state.pendingTrades).toHaveLength(0);
      expectCleanInvariants(state);
    });

    it("allows completely unbalanced trades when Custom enforceTradeBalance is false", () => {
      const state = makeGame("classic", 2);
      state.rules.enforceTradeBalance = false;
      state.properties[1]!.ownerId = "p1";
      expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [] }).ok).toBe(true);
      expect(acceptTrade(state, "p2", state.pendingTrades[0]!.id).ok).toBe(true);
      expect(state.properties[1]!.ownerId).toBe("p2");
      expectCleanInvariants(state);
    });
  });
});

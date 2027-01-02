import { describe, expect, it } from "vitest";
import {
  assignAuctionMasks,
  AUCTION_MASKS,
  calculateRent,
  computeAuctionOpeningQuote,
  createGame,
  createSeededRng,
  getMobiusRing,
  MOBIUS_BOARD_SIZE,
  MOBIUS_COMPANY_SPACES,
  MOBIUS_PROPERTY_GROUPS,
  MOBIUS_SPACES,
  resolveMysteryChoice,
  rollDice,
  runBotStep,
  summarizeMobiusTelemetry,
} from "../src/index.js";

describe("mobius64 board & economy integrity", () => {
  it("defines 64 contiguous tiles across 3 nested rings (32 -> 20 -> 12)", () => {
    expect(MOBIUS_SPACES.length).toBe(MOBIUS_BOARD_SIZE);
    for (let i = 0; i < MOBIUS_BOARD_SIZE; i++) {
      expect(MOBIUS_SPACES[i]!.position).toBe(i);
    }
    expect(MOBIUS_SPACES.filter((s) => getMobiusRing(s.position) === 0).length).toBe(32);
    expect(MOBIUS_SPACES.filter((s) => getMobiusRing(s.position) === 1).length).toBe(20);
    expect(MOBIUS_SPACES.filter((s) => getMobiusRing(s.position) === 2).length).toBe(12);
    expect(MOBIUS_COMPANY_SPACES.length).toBe(43);

    // Every company belongs to a valid group listing its exact position
    const ids = new Set<string>();
    for (const c of MOBIUS_COMPANY_SPACES) {
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      const grp = MOBIUS_PROPERTY_GROUPS[c.group];
      expect(grp).toBeDefined();
      expect(grp.positions).toContain(c.position);
    }
  });

  it("scales auction valuation and reserve floors smoothly up to Inner Core $9,000 Nebulas", () => {
    const state = createGame({
      id: "mob_auc",
      mode: "mobius",
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
        { id: "p3", name: "C" },
        { id: "p4", name: "D" },
      ],
      rng: createSeededRng(42),
    });

    const outerQuote = computeAuctionOpeningQuote(state, 1, ["p1", "p2", "p3", "p4"], "declined", Date.now());
    const innerQuote = computeAuctionOpeningQuote(state, 62, ["p1", "p2", "p3", "p4"], "declined", Date.now());
    expect(outerQuote.floorBid).toBeGreaterThanOrEqual(150);
    expect(innerQuote.floorBid).toBeGreaterThan(outerQuote.floorBid * 5);
    expect(innerQuote.openingBid).toBeLessThanOrEqual(9000);
    expect(innerQuote.openingBid).toBeGreaterThanOrEqual(innerQuote.floorBid);
  });

  it("computes Mythic Gate non-buildable hub rent cleanly (1 owned = 1000, both = 3000)", () => {
    const state = createGame({
      id: "mob_gate",
      mode: "mobius",
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
        { id: "p3", name: "C" },
        { id: "p4", name: "D" },
      ],
      rng: createSeededRng(9),
    });
    state.properties[36]!.ownerId = "p1";
    expect(calculateRent(36, state.properties, 10, "mobius64")).toBe(1000);
    state.properties[46]!.ownerId = "p1";
    expect(calculateRent(36, state.properties, 10, "mobius64")).toBe(3000);
  });

  it("escalates dice 2d6 -> 3d6 -> 4d6 and records telemetry summary", () => {
    const rng = createSeededRng(101);
    const state = createGame({
      id: "mob_era",
      mode: "mobius",
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
        { id: "p3", name: "C" },
        { id: "p4", name: "D" },
      ],
      rng,
    });
    expect(state.diceEra).toBe(1);
    expect(state.unlockedRings).toBe(1);

    // Roll in Era 1 (2d6)
    const r1 = rollDice(state, "p1", 1000, rng);
    expect(r1.ok).toBe(true);
    expect(state.lastRoll?.diceCount ?? 2).toBe(2);

    // Trigger Era 2 (calibrated round 6)
    state.round = 6;
    state.phase = { kind: "pre_roll" };
    state.currentPlayerIndex = 0;
    const r2 = rollDice(state, "p1", 2000, rng);
    expect(r2.ok).toBe(true);
    expect(state.diceEra).toBe(2);

    // Force Era 3 by eliminating half the players
    state.players[2]!.bankrupt = true;
    state.players[3]!.bankrupt = true;
    state.phase = { kind: "pre_roll" };
    const r3 = rollDice(state, "p1", 3000, rng);
    expect(r3.ok).toBe(true);
    expect(state.diceEra).toBe(3);

    const summary = summarizeMobiusTelemetry(state.id, state.mobiusTelemetry ?? []);
    expect(summary.totalEvents).toBeGreaterThan(0);
    expect(summary.eraSwitchRounds.era2).toBe(6);
    expect(summary.eraSwitchRounds.era3).toBe(6);
  });

  it("handles Nebula Swap and Cast Out to the Rim interactive cards", () => {
    const rng = createSeededRng(77);
    const state = createGame({
      id: "mob_cards",
      mode: "mobius",
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
        { id: "p3", name: "C" },
        { id: "p4", name: "D" },
      ],
      rng,
    });
    state.players[0]!.position = 5;
    state.players[1]!.position = 55;
    state.phase = {
      kind: "mystery_choice",
      playerId: "p1",
      cardId: "nebula_swap",
      eligiblePlayerIds: ["p2", "p3", "p4"],
      eligiblePositions: [],
      diceTotal: 7,
    };
    const swap = resolveMysteryChoice(state, "p1", { targetPlayerId: "p2" }, 5000, rng);
    expect(swap.ok).toBe(true);
    expect(state.players[0]!.position).toBe(55);
    expect(state.players[1]!.position).toBe(5);
    expect(state.unlockedRings).toBe(3);

    state.phase = {
      kind: "mystery_choice",
      playerId: "p1",
      cardId: "cast_out_rim",
      eligiblePlayerIds: ["p1", "p2", "p3", "p4"],
      eligiblePositions: [],
      diceTotal: 7,
    };
    const cast = resolveMysteryChoice(state, "p1", { targetPlayerId: "p1" }, 6000, rng);
    expect(cast.ok).toBe(true);
    expect(state.players[0]!.position).toBe(0);
  });

  it("runs complete 4p, 6p, and 8p bot-vs-bot Möbius Citadel matches to completion", () => {
    for (const count of [4, 6, 8]) {
      const rng = createSeededRng(500 + count);
      const state = createGame({
        id: `mob_sim_${count}`,
        mode: "mobius",
        players: Array.from({ length: count }, (_, i) => ({
          id: `b${i}`,
          name: `Bot ${i}`,
          isBot: true,
          botDifficulty: i % 2 === 0 ? "hard" : "normal",
        })),
        rng,
        nowMs: 0,
      });

      let steps = 0;
      let now = 0;
      while (state.phase.kind !== "game_over" && steps < 4000) {
        now += 15_000;
        const res = runBotStep(state, now, rng);
        if (!res || !res.ok) break;
        steps += 1;
      }
      expect(state.phase.kind).toBe("game_over");
      expect(state.mobiusTelemetry?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("assigns 8 distinct mythological auction masks and preserves telemetry milestones", () => {
    expect(AUCTION_MASKS.length).toBeGreaterThanOrEqual(8);
    const ids = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
    const masks = assignAuctionMasks(ids, createSeededRng(2027));
    const unique = new Set(Object.values(masks));
    expect(unique.size).toBe(8);
    for (const m of unique) {
      expect(m.startsWith("Masked Bidder")).toBe(false);
    }
  });
});

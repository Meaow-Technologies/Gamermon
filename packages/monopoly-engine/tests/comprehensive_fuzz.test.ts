import { describe, expect, it } from "vitest";
import {
  acceptRoll,
  acceptTrade,
  applyRentTax,
  buildPublicAuctionView,
  buildPublicSealedAuctionView,
  buildUpgrade,
  buyProperty,
  cancelTrade,
  CHANCE_CARDS,
  chooseSpeedBusMove,
  chooseSpeedTripleTarget,
  COMPANY_SPACES,
  confirmResume,
  createGame,
  createSeededRng,
  declineProperty,
  declineTrade,
  endTurn,
  getMortgageableProperties,
  getRentTaxRate,
  getUnmortgageableProperties,
  getUpgradableProperties,
  handleTimeout,
  mortgageProperty,
  ownsFullGroup,
  passAuction,
  payDebt,
  payJailFine,
  placeAuctionBid,
  playCasino,
  getGroupsFor,
  PROPERTY_GROUPS,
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
  type ChanceCardId,
  type GameMode,
  type GameState,
} from "../src/index.js";
import { checkInvariants, formatViolations } from "./helpers/invariants.js";

function assertInvariants(state: GameState, context: string): void {
  const violations = checkInvariants(state);
  if (violations.length > 0) {
    throw new Error(`Invariant violation (${context}):\n${formatViolations(violations)}`);
  }
}

describe("Comprehensive site-wide engine permutation & fuzz sandbox", () => {
  it("passes invariants on every step across all modes, rule toggles, player counts, and taxes", () => {
    const configs: Array<{
      mode: GameMode;
      count: number;
      rerollChargesEnabled: boolean;
      rentTaxMode: "off" | "soft" | "harsh";
      requireFullSetToBuild: boolean;
      setCompletionBonusEnabled: boolean;
      seed: number;
    }> = [
      { mode: "classic", count: 2, rerollChargesEnabled: true, rentTaxMode: "soft", requireFullSetToBuild: false, setCompletionBonusEnabled: true, seed: 101 },
      { mode: "classic", count: 5, rerollChargesEnabled: false, rentTaxMode: "off", requireFullSetToBuild: true, setCompletionBonusEnabled: false, seed: 102 },
      { mode: "speed", count: 3, rerollChargesEnabled: true, rentTaxMode: "harsh", requireFullSetToBuild: false, setCompletionBonusEnabled: true, seed: 103 },
      { mode: "showdown", count: 3, rerollChargesEnabled: true, rentTaxMode: "soft", requireFullSetToBuild: false, setCompletionBonusEnabled: true, seed: 104 },
      { mode: "team2v2", count: 4, rerollChargesEnabled: true, rentTaxMode: "soft", requireFullSetToBuild: false, setCompletionBonusEnabled: true, seed: 105 },
      { mode: "custom", count: 4, rerollChargesEnabled: true, rentTaxMode: "harsh", requireFullSetToBuild: true, setCompletionBonusEnabled: true, seed: 106 },
      { mode: "custom", count: 3, rerollChargesEnabled: false, rentTaxMode: "off", requireFullSetToBuild: false, setCompletionBonusEnabled: false, seed: 107 },
    ];

    for (const cfg of configs) {
      const rng = createSeededRng(cfg.seed);
      const players = Array.from({ length: cfg.count }, (_, i) => ({
        id: `p${i + 1}`,
        name: `Bot ${i + 1}`,
        isBot: true,
        botDifficulty: (["easy", "normal", "hard"] as const)[i % 3],
        ...(cfg.mode === "team2v2" ? { team: (i % 2) as 0 | 1 } : {}),
      }));

      const state = createGame({
        id: `fuzz-${cfg.mode}-${cfg.count}-${cfg.seed}`,
        mode: cfg.mode,
        nowMs: 0,
        players,
        rng,
        customRules: {
          rerollChargesEnabled: cfg.rerollChargesEnabled,
          rentTaxMode: cfg.rentTaxMode,
          requireFullSetToBuild: cfg.requireFullSetToBuild,
          setCompletionBonusEnabled: cfg.setCompletionBonusEnabled,
          ...(cfg.mode === "custom"
            ? {
                baseMode: cfg.seed % 2 === 0 ? "speed" : "classic",
                buildingSellBackRatio: cfg.seed % 2 === 0 ? 0.5 : 0.75,
                enforceTradeBalance: false,
                speedDieEnabled: cfg.seed % 2 === 0,
              }
            : {}),
        },
      });
      assertInvariants(state, `init ${cfg.mode}`);

      let nowMs = 0;
      for (let step = 0; step < 3000 && state.phase.kind !== "game_over"; step++) {
        nowMs += step % 17 === 0 ? 180_000 : 8_000;

        // Every ~120 steps, exercise timeout handler directly to cover auto-roll/auto-pass/auto-debt paths
        if (step > 0 && step % 120 === 0) {
          handleTimeout(state, nowMs, rng);
          assertInvariants(state, `${cfg.mode} step=${step} timeout`);
          continue;
        }

        const res = runBotStep(state, nowMs, rng);
        if (!res) break;
        expect(res.ok).toBe(true);
        assertInvariants(state, `${cfg.mode} step=${step} phase=${state.phase.kind}`);

        // Verify redaction leaks ZERO opponent identities during live auctions
        if (state.phase.kind === "auction") {
          const redacted = redactAuctionState(state.phase);
          expect(redacted.highestBidderId).toBeNull();
          expect(redacted.originPlayerId).toBeNull();
          for (const viewer of state.players) {
            const view = buildPublicAuctionView(state, state.phase, viewer.id);
            expect(view).not.toBeNull();
          }
        } else if (state.phase.kind === "sealed_auction") {
          const redacted = redactSealedAuctionState(state.phase);
          expect(Object.keys(redacted.submissions)).toHaveLength(0);
          for (const viewer of state.players) {
            const view = buildPublicSealedAuctionView(state, state.phase, viewer.id);
            expect(view).not.toBeNull();
          }
        }

        // Verify eligibility helpers match actual allowed actions (zero phantom buttons!)
        const current = state.players[state.currentPlayerIndex]!;
        if (state.phase.kind === "pre_roll" && !current.bankrupt) {
          const ups = getUpgradableProperties(state, current.id);
          const morts = getMortgageableProperties(state, current.id);
          const unmorts = getUnmortgageableProperties(state, current.id);
          expect(ups.every((u) => state.properties[u.position]?.ownerId === current.id)).toBe(true);
          expect(morts.every((m) => !state.properties[m.position]?.mortgaged)).toBe(true);
          expect(unmorts.every((u) => state.properties[u.position]?.mortgaged)).toBe(true);
        }
      }
    }
  });

  it("verifies pause -> vote -> paused -> confirm_resume -> unpaused gates every mutation", () => {
    const state = createGame({
      id: "fuzz-pause",
      mode: "classic",
      nowMs: 1000,
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
      ],
    });
    expect(requestPause(state, "p1", 1100).ok).toBe(true);
    expect(state.pauseVote).not.toBeNull();
    expect(votePause(state, "p2", true, 1200).ok).toBe(true);
    expect(state.paused).toBe(true);

    // Every mutating action must be rejected while paused
    expect(rollDice(state, "p1", 1300).ok).toBe(false);
    expect(buyProperty(state, "p1", 1300).ok).toBe(false);
    expect(declineProperty(state, "p1", 1300).ok).toBe(false);
    expect(buildUpgrade(state, "p1", 1, 1300).ok).toBe(false);
    expect(sellBuilding(state, "p1", 1, 1300).ok).toBe(false);
    expect(mortgageProperty(state, "p1", 1, 1300).ok).toBe(false);
    expect(unmortgageProperty(state, "p1", 1, 1300).ok).toBe(false);
    expect(proposeTrade(state, "p1", "p2", { cash: 100, properties: [] }, { cash: 100, properties: [] }, 1300).ok).toBe(false);
    expect(acceptTrade(state, "p2", "trade-1", 1300).ok).toBe(false);
    expect(declineTrade(state, "p2", "trade-1", 1300).ok).toBe(false);
    expect(cancelTrade(state, "p1", "trade-1", 1300).ok).toBe(false);
    expect(endTurn(state, "p1", 1300).ok).toBe(false);
    expect(payDebt(state, "p1", 1300).ok).toBe(false);
    expect(payJailFine(state, "p1", 1300).ok).toBe(false);
    expect(useJailFreeCard(state, "p1", 1300).ok).toBe(false);
    expect(acceptRoll(state, "p1", 1300).ok).toBe(false);
    expect(useRerollCharge(state, "p1", 1300).ok).toBe(false);
    expect(placeAuctionBid(state, "p1", { amount: 200 }, 1300).ok).toBe(false);
    expect(passAuction(state, "p1", 1300).ok).toBe(false);
    expect(submitSealedBid(state, "p1", { pass: true }, 1300).ok).toBe(false);
    expect(playCasino(state, "p1", [3], 1300).ok).toBe(false);
    expect(skipCasino(state, "p1", 1300).ok).toBe(false);
    expect(resolveMysteryChoice(state, "p1", { position: 1 }, 1300).ok).toBe(false);
    expect(chooseSpeedBusMove(state, "p1", "sum", 1300).ok).toBe(false);
    expect(chooseSpeedTripleTarget(state, "p1", 5, 1300).ok).toBe(false);

    // Resume requires confirmations from all active players
    expect(confirmResume(state, "p1", 1400).ok).toBe(true);
    expect(state.paused).toBe(true);
    expect(confirmResume(state, "p2", 1500).ok).toBe(true);
    expect(state.paused).toBe(false);
    assertInvariants(state, "after resume");
  });

  it("verifies rent tax math and bounds for soft, off, and harsh modes", () => {
    const off = createGame({ id: "t-off", mode: "classic", nowMs: 0, players: [{ id: "p1", name: "A" }, { id: "p2", name: "B" }], customRules: { rentTaxMode: "off" } });
    const soft = createGame({ id: "t-soft", mode: "classic", nowMs: 0, players: [{ id: "p1", name: "A" }, { id: "p2", name: "B" }], customRules: { rentTaxMode: "soft" } });
    const harsh = createGame({ id: "t-harsh", mode: "classic", nowMs: 0, players: [{ id: "p1", name: "A" }, { id: "p2", name: "B" }], customRules: { rentTaxMode: "harsh" } });

    expect(getRentTaxRate(off.rules, 999)).toBe(0);
    expect(getRentTaxRate(soft.rules, 30)).toBe(0);
    expect(getRentTaxRate(soft.rules, 60)).toBeCloseTo(0.15, 5);
    expect(getRentTaxRate(soft.rules, 999)).toBeCloseTo(0.5, 5);
    expect(getRentTaxRate(harsh.rules, 999)).toBeCloseTo(0.99, 5);

    const split = applyRentTax(1001, 0.15);
    expect(split.taxAmount + split.netToOwner).toBe(1001);
  });

  it("verifies every single Mystery card ID is defined and standard/showdown/mobius deck counts match", () => {
    const ids = Object.keys(CHANCE_CARDS) as ChanceCardId[];
    expect(ids).toHaveLength(32);
    const standard = ids.filter((id) => !CHANCE_CARDS[id].showdownOnly && !CHANCE_CARDS[id].mobiusOnly);
    expect(standard).toHaveLength(24);
    const mobiusOnly = ids.filter((id) => CHANCE_CARDS[id].mobiusOnly);
    expect(mobiusOnly).toHaveLength(7);
  });

  it("verifies surrender cascades cleanly to last_standing game_over and clears all pending states", () => {
    const state = createGame({
      id: "fuzz-surrender",
      mode: "classic",
      nowMs: 0,
      players: [
        { id: "p1", name: "A" },
        { id: "p2", name: "B" },
        { id: "p3", name: "C" },
      ],
    });
    state.properties[1]!.ownerId = "p1";
    state.properties[3]!.ownerId = "p2";
    expect(proposeTrade(state, "p1", "p2", { cash: 0, properties: [1] }, { cash: 0, properties: [3] }).ok).toBe(true);
    expect(surrender(state, "p1", 1000).ok).toBe(true);
    expect(state.pendingTrades).toHaveLength(0);
    expect(state.properties[1]!.ownerId).toBeNull();
    assertInvariants(state, "after p1 surrender");

    expect(surrender(state, "p2", 2000).ok).toBe(true);
    expect(state.phase.kind).toBe("game_over");
    if (state.phase.kind === "game_over") {
      expect(state.phase.winnerIds).toEqual(["p3"]);
    }
    assertInvariants(state, "after p2 surrender");
  });

  it("verifies all 28 company spaces belong to valid property groups and round-trip ownership cleanly", () => {
    expect(COMPANY_SPACES).toHaveLength(28);
    const seen = new Set<number>();
    for (const c of COMPANY_SPACES) {
      expect(getGroupsFor("classic40")[c.group].positions).toContain(c.position);
      expect(seen.has(c.position)).toBe(false);
      seen.add(c.position);
    }
    const state = createGame({ id: "fuzz-groups", mode: "classic", nowMs: 0, players: [{ id: "p1", name: "A" }, { id: "p2", name: "B" }] });
    for (const pos of PROPERTY_GROUPS.supermarkets.positions) {
      state.properties[pos]!.ownerId = "p1";
    }
    expect(ownsFullGroup(state.properties, "p1", "supermarkets")).toBe(true);
    expect(ownsFullGroup(state.properties, "p2", "supermarkets")).toBe(false);
  });
});

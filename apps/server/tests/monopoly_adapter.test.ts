import { describe, expect, it } from "vitest";
import { createSeededRng } from "@gamermon/monopoly-engine";
import {
  applyMonopolySandboxCommand,
  migrateMonopolyLiveState,
  monopolyAdapter,
  shiftMonopolyTimers,
} from "../src/games/monopolyAdapter.js";

describe("monopolyAdapter", () => {
  it("strips hidden decks/diceBag from projected views while exposing viewer eligibility", () => {
    const rng = createSeededRng(42);
    const state = monopolyAdapter.createInitialState(
      "ABC123",
      [
        { id: "p1", name: "Alice", isBot: false },
        { id: "p2", name: "Bot", isBot: true, botDifficulty: "normal" },
      ],
      {
        mode: "classic",
        rerollChargesEnabled: true,
        rentTaxMode: "soft",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      1000,
      rng,
    );

    const view = monopolyAdapter.projectView(state, "p1");
    expect("diceBag" in view.state).toBe(false);
    expect("chanceDeck" in view.state).toBe(false);
    expect("chanceDiscard" in view.state).toBe(false);
    expect(view.chanceDeckRemaining).toBe(24);
    expect(view.currentPlayerId).toBe("p1");
    expect(view.turnDeadlineMs).toBe(1000 + state.rules.turnTimerSeconds * 1000);
    expect(monopolyAdapter.getNextAlarmMs(state, 1000)).toBe(view.turnDeadlineMs);

    // Sandbox command works cleanly
    const sandboxed = applyMonopolySandboxCommand(
      state,
      { cmd: "grant_reroll", playerId: "p1" },
      2000,
      rng,
    );
    expect(sandboxed.ok).toBe(true);
    expect(state.players[0]!.rerollCharges).toBe(1);
  });

  it("executes actions and schedules bot alarms", () => {
    const rng = createSeededRng(99);
    const state = monopolyAdapter.createInitialState(
      "XYZ789",
      [
        { id: "bot1", name: "Astor", isBot: true, botDifficulty: "hard" },
        { id: "p1", name: "Alice", isBot: false },
      ],
      {
        mode: "classic",
        rerollChargesEnabled: true,
        rentTaxMode: "off",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      5000,
      rng,
    );

    expect(state.rules.rentTaxMode).toBe("off");
    const alarm = monopolyAdapter.getNextAlarmMs(state, 5000);
    expect(alarm).not.toBeNull();
    expect(alarm!).toBeLessThanOrEqual(6000);
    const afterAlarm = monopolyAdapter.onAlarm(state, 6000, rng);
    expect(afterAlarm.ok).toBe(true);
    expect(afterAlarm.events.length).toBeGreaterThan(0);
  });

  it("preserves Showdown and Team 2v2 signature rules when Gamermon toggles are overridden", () => {
    const rng = createSeededRng(123);
    const showdown = monopolyAdapter.createInitialState(
      "SHD123",
      [
        { id: "p1", name: "A", isBot: false },
        { id: "p2", name: "B", isBot: false },
        { id: "p3", name: "C", isBot: false },
      ],
      {
        mode: "showdown",
        rerollChargesEnabled: false,
        rentTaxMode: "off",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      1000,
      rng,
    );
    expect(showdown.rules.mode).toBe("showdown");
    expect(showdown.rules.dealBoardAtStart).toBe(true);
    expect(showdown.rules.fieldDestructionCard).toBe(true);
    expect(showdown.rules.auctionOwnMortgage).toBe(true);
    expect(showdown.rules.buildingSellBackRatio).toBe(0.75);
    expect(showdown.rules.rerollChargesEnabled).toBe(false);
    expect(showdown.rules.rentTaxMode).toBe("off");
    expect(showdown.chanceDeck).toHaveLength(25);
    expect(Object.values(showdown.properties).every((p) => p.ownerId !== null)).toBe(true);

    const team = monopolyAdapter.createInitialState(
      "TM2V2A",
      [
        { id: "a1", name: "A1", isBot: false },
        { id: "b1", name: "B1", isBot: false },
        { id: "a2", name: "A2", isBot: false },
        { id: "b2", name: "B2", isBot: false },
      ],
      {
        mode: "team2v2",
        rerollChargesEnabled: false,
        rentTaxMode: "harsh",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      1000,
      rng,
    );
    expect(team.rules.mode).toBe("team2v2");
    expect(team.rules.teamMode).toBe(true);
    expect(team.rules.rentTaxMode).toBe("harsh");
    expect(team.players.every((p) => p.team === 0 || p.team === 1)).toBe(true);
  });

  it("migrates ongoing games idempotently and shifts timers during live-update pause", () => {
    const rng = createSeededRng(7);
    const state = monopolyAdapter.createInitialState(
      "MIG123",
      [
        { id: "p1", name: "Alice", isBot: false },
        { id: "p2", name: "Bob", isBot: false },
      ],
      {
        mode: "classic",
        rerollChargesEnabled: true,
        rentTaxMode: "soft",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      10_000,
      rng,
    );

    // Simulate an older persisted game created with rerollDecisionSeconds = 5
    state.rules.rerollDecisionSeconds = 5;
    state.phase = {
      kind: "reroll_decision",
      playerId: "p1",
      roll: { die1: 3, die2: 4, total: 7, isDoubles: false, isTriple: false, speedDie: null },
      isJailRoll: false,
      deadlineMs: 15_000,
    };

    const first = migrateMonopolyLiveState(state, 12_000);
    expect(first.changed).toBe(true);
    expect(state.rules.rerollDecisionSeconds).toBe(10.5);
    expect(state.phase.deadlineMs).toBe(20_500);

    // Re-running migration must be a no-op
    const second = migrateMonopolyLiveState(state, 12_500);
    expect(second.changed).toBe(false);
    expect(state.phase.deadlineMs).toBe(20_500);

    // Shifting active timers by 5s preserves remaining turn & reroll clocks
    shiftMonopolyTimers(state, 5000);
    expect(state.turnStartedAtMs).toBe(15_000);
    expect(state.clockStartedAtMs).toBe(15_000);
    expect(state.phase.deadlineMs).toBe(25_500);

    // Paused games are not shifted
    state.paused = true;
    shiftMonopolyTimers(state, 5000);
    expect(state.turnStartedAtMs).toBe(15_000);
    expect(state.phase.deadlineMs).toBe(25_500);
  });

  it("strips secret mobiusTelemetry from views and enforces layout-aware bounds", () => {
    const rng = createSeededRng(77);
    const state = monopolyAdapter.createInitialState(
      "MOB123",
      [
        { id: "p1", name: "A", isBot: false },
        { id: "p2", name: "B", isBot: false },
        { id: "p3", name: "C", isBot: false },
        { id: "p4", name: "D", isBot: false },
      ],
      {
        mode: "mobius",
        rerollChargesEnabled: true,
        rentTaxMode: "soft",
        requireFullSetToBuild: false,
        setCompletionBonusEnabled: true,
      },
      1000,
      rng,
    );

    expect(state.rules.boardLayout).toBe("mobius64");
    expect(Array.isArray(state.mobiusTelemetry)).toBe(true);

    // Put an upgraded Inner Core property under p1 while in pre_roll to exercise getSellablePositions with mobius64
    state.properties[62]!.ownerId = "p1";
    state.properties[62]!.buildingLevel = 2;

    const preRollView = monopolyAdapter.projectView(state, "p1", 1000);
    expect(preRollView.eligibility.sellablePositions).toContain(62);
    expect(preRollView.chanceDeckRemaining).toBe(31);

    // Execute a roll so secret telemetry logs an entry
    const rolled = monopolyAdapter.applyAction(state, "p1", { kind: "roll" }, 1500, rng);
    expect(rolled.ok).toBe(true);
    expect(state.mobiusTelemetry?.length).toBeGreaterThan(0);

    const view = monopolyAdapter.projectView(state, "p1", 1500);
    expect("mobiusTelemetry" in view.state).toBe(false);
    expect(view.state.diceEra).toBe(1);
    expect(view.state.unlockedRings).toBe(1);

    // Sandbox teleport allows 0..63 on mobius64
    expect(applyMonopolySandboxCommand(state, { cmd: "teleport", playerId: "p1", position: 63 }, 2000, rng).ok).toBe(true);
    expect(state.players[0]!.position).toBe(63);
    expect(applyMonopolySandboxCommand(state, { cmd: "teleport", playerId: "p1", position: 64 }, 2000, rng).ok).toBe(false);
  });
});

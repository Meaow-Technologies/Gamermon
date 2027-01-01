import { describe, expect, it } from "vitest";
import { createSeededRng } from "@gamermon/monopoly-engine";
import { applyMonopolySandboxCommand, monopolyAdapter } from "../src/games/monopolyAdapter.js";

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
});

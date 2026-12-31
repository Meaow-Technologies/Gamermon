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
    expect(view.chanceDeckRemaining).toBe(23);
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
});

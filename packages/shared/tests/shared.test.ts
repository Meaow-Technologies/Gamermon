import { describe, expect, it } from "vitest";
import { computeLevelFromXp, GAME_REGISTRY, getGameBySlug, GuestLoginSchema } from "../src/index.js";

describe("@gamermon/shared", () => {
  it("lists Monopoly playable and the other 3 games in development", () => {
    expect(GAME_REGISTRY.map((g) => g.id)).toEqual(["monopoly", "mafia", "cah", "blitz"]);
    expect(getGameBySlug("monopoly")?.status).toBe("playable");
    expect(getGameBySlug("mafia")?.status).toBe("in_development");
    expect(getGameBySlug("cards-against-humanity")?.status).toBe("in_development");
    expect(getGameBySlug("blitz")?.status).toBe("in_development");
  });

  it("validates guest nicknames cleanly", () => {
    expect(GuestLoginSchema.safeParse({ nickname: "MrMeaow" }).success).toBe(true);
    expect(GuestLoginSchema.safeParse({ nickname: "a" }).success).toBe(false);
    expect(GuestLoginSchema.safeParse({ nickname: "<script>" }).success).toBe(false);
  });

  it("rolls up Global Gamermon XP into levels", () => {
    expect(computeLevelFromXp(0)).toEqual({ level: 1, currentLevelXp: 0, nextLevelXp: 500 });
    expect(computeLevelFromXp(500)).toEqual({ level: 2, currentLevelXp: 0, nextLevelXp: 750 });
    expect(computeLevelFromXp(1250)).toEqual({ level: 3, currentLevelXp: 0, nextLevelXp: 1000 });
  });
});

import {
  createGame,
  createSeededRng,
  runBotStep,
  type BotDifficulty,
  type GameMode,
} from "@gamermon/monopoly-engine";

export interface SimRequest {
  mode: GameMode;
  runs: number;
  bots: BotDifficulty[];
  rerollChargesEnabled: boolean;
  rentTaxMode: "soft" | "off" | "harsh";
  requireFullSetToBuild: boolean;
  setCompletionBonusEnabled: boolean;
}

export interface SimResult {
  runs: number;
  finished: number;
  avgRounds: number;
  avgSteps: number;
  winsBySeat: Record<string, number>;
  elapsedMs: number;
}

self.onmessage = (event: MessageEvent<SimRequest>) => {
  const req = event.data;
  const started = performance.now();
  const winsBySeat: Record<string, number> = {};
  let finished = 0;
  let totalRounds = 0;
  let totalSteps = 0;

  const players = req.bots.map((difficulty, idx) => ({
    id: `b${idx + 1}`,
    name: `Bot ${idx + 1} (${difficulty})`,
    isBot: true,
    botDifficulty: difficulty,
    team: req.mode === "team2v2" ? ((idx % 2) as 0 | 1) : undefined,
  }));

  for (let i = 0; i < req.runs; i++) {
    const rng = createSeededRng(7000 + i * 31);
    let nowMs = 0;
    const state = createGame({
      id: `devsim-${i}`,
      mode: req.mode,
      players,
      customRules: {
        rerollChargesEnabled: req.rerollChargesEnabled,
        rentTaxMode: req.rentTaxMode,
        requireFullSetToBuild: req.requireFullSetToBuild,
        setCompletionBonusEnabled: req.setCompletionBonusEnabled,
      },
      nowMs,
      rng,
    });

    let steps = 0;
    const maxSteps = req.mode === "mobius" ? 9000 : 4500;
    while (state.phase.kind !== "game_over" && steps < maxSteps) {
      nowMs += 15_000;
      const res = runBotStep(state, nowMs, rng);
      if (!res || !res.ok) break;
      steps++;
    }
    if (state.phase.kind === "game_over") {
      finished++;
      totalRounds += state.round;
      totalSteps += steps;
      for (const wid of state.phase.winnerIds) {
        const name = state.players.find((p) => p.id === wid)?.name ?? wid;
        winsBySeat[name] = (winsBySeat[name] ?? 0) + 1;
      }
    }
  }

  const result: SimResult = {
    runs: req.runs,
    finished,
    avgRounds: finished > 0 ? Number((totalRounds / finished).toFixed(1)) : 0,
    avgSteps: finished > 0 ? Math.round(totalSteps / finished) : 0,
    winsBySeat,
    elapsedMs: Math.round(performance.now() - started),
  };
  self.postMessage(result);
};

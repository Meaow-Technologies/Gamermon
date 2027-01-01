import type { Rng } from "@gamermon/monopoly-engine";

export interface MatchParticipantSummary {
  playerId: string | null;
  displayName: string;
  isBot: boolean;
  placement: number;
  won?: boolean;
  netWorth: number | null;
  xpEarned: number;
}

export interface MatchSummary {
  gameId: "monopoly" | "mafia" | "cah" | "blitz";
  mode: string;
  durationMs: number;
  participants: MatchParticipantSummary[];
}

export interface AdapterOutcome<TState> {
  ok: boolean;
  error?: string;
  state: TState;
  events: unknown[];
}

/**
 * Plug-in interface every Gamermon game implements inside `GameRoomDO`.
 * `projectView(state, viewerId)` guarantees hidden information (Mafia roles,
 * CAH hands, Blitz secret codenames) never leaks to unauthorized clients.
 */
export interface GameAdapter<TState, TAction, TView, TRules> {
  readonly gameId: "monopoly" | "mafia" | "cah" | "blitz";
  createInitialState(
    roomId: string,
    players: Array<{ id: string; name: string; isBot: boolean; botDifficulty?: "easy" | "normal" | "hard" | null }>,
    rules: TRules,
    nowMs: number,
    rng: Rng,
  ): TState;
  applyAction(state: TState, playerId: string, action: TAction, nowMs: number, rng: Rng): AdapterOutcome<TState>;
  projectView(state: TState, viewerId: string, nowMs?: number): TView;
  getNextAlarmMs(state: TState, nowMs: number): number | null;
  onAlarm(state: TState, nowMs: number, rng: Rng): AdapterOutcome<TState>;
  isGameOver(state: TState): boolean;
  summarizeMatch(state: TState, nowMs: number): MatchSummary;
}

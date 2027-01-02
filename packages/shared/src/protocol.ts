import { z } from "zod";

export const GuestLoginSchema = z.object({
  nickname: z
    .string()
    .trim()
    .min(2, "Nickname must be at least 2 characters.")
    .max(20, "Nickname must be 20 characters or fewer.")
    .regex(/^[a-zA-Z0-9 _.-]+$/, "Use letters, numbers, spaces, _, ., or - only."),
});

export const ChatMessageSchema = z.object({
  type: z.literal("chat"),
  text: z.string().trim().min(1).max(300),
});

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6}$/, "Room code must be 6 letters or numbers.");

export const GameIdSchema = z.enum(["monopoly", "mafia", "cah", "blitz"]);
export const MonopolyModeSchema = z.enum(["classic", "speed", "showdown", "team2v2", "mobius", "custom"]);
export const BoardEditionSchema = z.enum(["modern", "vintage", "mythology", "xianxia"]);
export const RentTaxModeSchema = z.enum(["soft", "off", "harsh"]);
export const BotDifficultySchema = z.enum(["easy", "normal", "hard"]);

export const CustomRulesInputSchema = z
  .object({
    baseMode: z.enum(["classic", "speed"]).optional(),
    startingCash: z.number().int().min(5000).max(50000).optional(),
    turnTimerSeconds: z.number().int().min(30).max(120).optional(),
    salaryStopMinutes: z.number().int().min(10).max(120).optional(),
    rentTaxStartMinutes: z.number().int().min(10).max(150).optional(),
    mortgageDurationRounds: z.number().int().min(3).max(15).optional(),
    buildingSellBackRatio: z.union([z.literal(0.5), z.literal(0.75), z.literal(1)]).optional(),
    buildEvenly: z.boolean().optional(),
    oneBuildPerGroupPerTurn: z.boolean().optional(),
    speedDieEnabled: z.boolean().optional(),
    speedDieJoinRound: z.number().int().min(1).max(21).optional(),
    auctionOwnMortgage: z.boolean().optional(),
    auctionExcludeDecliner: z.boolean().optional(),
    auctionAllowCustomBid: z.boolean().optional(),
    fieldDestructionCard: z.boolean().optional(),
    requireFullSetToBuild: z.boolean().optional(),
    rerollChargesEnabled: z.boolean().optional(),
    rentTaxMode: RentTaxModeSchema.optional(),
    setCompletionBonusEnabled: z.boolean().optional(),
  })
  .strict();

export type CustomRulesInput = z.infer<typeof CustomRulesInputSchema>;

export const CreateRoomSchema = z.object({
  gameId: GameIdSchema.default("monopoly"),
  isPrivate: z.boolean().default(false),
  maxPlayers: z.number().int().min(2).max(8).default(4),
  mode: MonopolyModeSchema.default("classic"),
  boardEdition: BoardEditionSchema.default("modern"),
  rerollChargesEnabled: z.boolean().default(true),
  rentTaxMode: RentTaxModeSchema.default("soft"),
  requireFullSetToBuild: z.boolean().default(false),
  setCompletionBonusEnabled: z.boolean().default(true),
  customRules: CustomRulesInputSchema.optional(),
});

export const DevSandboxCreateSchema = z.object({
  mode: MonopolyModeSchema.default("classic"),
  boardEdition: BoardEditionSchema.default("modern"),
  bots: z
    .array(BotDifficultySchema)
    .max(7)
    .default(["normal", "hard"]),
  includeSelf: z.boolean().default(true),
  fastTimers: z.boolean().default(false),
  rerollChargesEnabled: z.boolean().default(true),
  rentTaxMode: RentTaxModeSchema.default("soft"),
  requireFullSetToBuild: z.boolean().default(false),
  setCompletionBonusEnabled: z.boolean().default(true),
});

export const TradeOfferSideSchema = z.object({
  cash: z.number().int().nonnegative().max(1_000_000),
  properties: z.array(z.number().int().min(0).max(63)).max(43),
});

export const MonopolyActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("roll") }),
  z.object({ kind: z.literal("accept_roll") }),
  z.object({ kind: z.literal("use_reroll") }),
  z.object({ kind: z.literal("buy") }),
  z.object({ kind: z.literal("decline") }),
  z.object({
    kind: z.literal("auction_bid"),
    increment: z.number().int().positive().max(100000).optional(),
    amount: z.number().int().positive().max(1000000).optional(),
  }),
  z.object({ kind: z.literal("auction_pass") }),
  z.object({
    kind: z.literal("sealed_bid"),
    amount: z.number().int().positive().max(1000000).optional(),
    pass: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("pay_jail_fine") }),
  z.object({ kind: z.literal("use_jail_card") }),
  z.object({
    kind: z.literal("casino_play"),
    picks: z.array(z.number().int().min(1).max(6)).min(1).max(3),
  }),
  z.object({ kind: z.literal("casino_skip") }),
  z.object({
    kind: z.literal("mystery_choice"),
    targetPlayerId: z.string().min(1).max(64).optional(),
    position: z.number().int().min(0).max(63).optional(),
  }),
  z.object({ kind: z.literal("bus_choice"), choice: z.enum(["die1", "die2", "sum"]) }),
  z.object({ kind: z.literal("triple_choice"), position: z.number().int().min(0).max(63) }),
  z.object({ kind: z.literal("build"), position: z.number().int().min(0).max(63) }),
  z.object({ kind: z.literal("sell"), position: z.number().int().min(0).max(63) }),
  z.object({ kind: z.literal("mortgage"), position: z.number().int().min(0).max(63) }),
  z.object({ kind: z.literal("unmortgage"), position: z.number().int().min(0).max(63) }),
  z.object({
    kind: z.literal("propose_trade"),
    toPlayerId: z.string().min(1).max(64),
    offer: TradeOfferSideSchema,
    request: TradeOfferSideSchema,
  }),
  z.object({ kind: z.literal("accept_trade"), tradeId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("decline_trade"), tradeId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("cancel_trade"), tradeId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("pay_debt") }),
  z.object({ kind: z.literal("surrender") }),
  z.object({ kind: z.literal("end_turn") }),
  z.object({ kind: z.literal("request_pause") }),
  z.object({ kind: z.literal("vote_pause"), approve: z.boolean() }),
  z.object({ kind: z.literal("confirm_resume") }),
]);

export const SandboxCommandSchema = z.discriminatedUnion("cmd", [
  z.object({ cmd: z.literal("force_mystery"), cardId: z.string().min(1).max(64) }),
  z.object({
    cmd: z.literal("set_cash"),
    playerId: z.string().min(1).max(64),
    cash: z.number().int().min(0).max(1_000_000),
  }),
  z.object({
    cmd: z.literal("teleport"),
    playerId: z.string().min(1).max(64),
    position: z.number().int().min(0).max(63),
  }),
  z.object({ cmd: z.literal("end_go_salary") }),
  z.object({
    cmd: z.literal("grant_reroll"),
    playerId: z.string().min(1).max(64),
  }),
  z.object({ cmd: z.literal("step_bot") }),
]);

export const LobbyActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_bot"), difficulty: BotDifficultySchema.default("normal") }),
  z.object({ kind: z.literal("remove_bot"), seatId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("kick_player"), seatId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("ban_player"), seatId: z.string().min(1).max(64) }),
  z.object({
    kind: z.literal("invite_spectator"),
    spectatorId: z.string().min(1).max(64),
    replaceSeatId: z.string().min(1).max(64).optional(),
  }),
  z.object({ kind: z.literal("respond_seat_invite"), accept: z.boolean() }),
  z.object({ kind: z.literal("take_seat") }),
  z.object({ kind: z.literal("become_spectator") }),
  z.object({ kind: z.literal("pick_color"), colorIndex: z.number().int().min(0).max(7) }),
  z.object({ kind: z.literal("update_config"), config: CreateRoomSchema.partial() }),
  z.object({ kind: z.literal("start_game") }),
  z.object({ kind: z.literal("ready_confirm") }),
  z.object({ kind: z.literal("cancel_ready_check") }),
  z.object({ kind: z.literal("leave_room") }),
  z.object({ kind: z.literal("close_room") }),
  z.object({ kind: z.literal("rematch") }),
]);

export const ClientEnvelopeSchema = z.discriminatedUnion("type", [
  ChatMessageSchema,
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("lobby_action"), action: LobbyActionSchema }),
  z.object({
    type: z.literal("game_action"),
    clientSeq: z.number().int().nonnegative(),
    action: MonopolyActionSchema,
  }),
  z.object({
    type: z.literal("sandbox_action"),
    command: SandboxCommandSchema,
  }),
]);

export type GuestLoginInput = z.infer<typeof GuestLoginSchema>;
export type CreateRoomInput = z.infer<typeof CreateRoomSchema>;
export type DevSandboxCreateInput = z.infer<typeof DevSandboxCreateSchema>;
export type MonopolyAction = z.infer<typeof MonopolyActionSchema>;
export type SandboxCommand = z.infer<typeof SandboxCommandSchema>;
export type LobbyAction = z.infer<typeof LobbyActionSchema>;
export type ClientEnvelope = z.infer<typeof ClientEnvelopeSchema>;

export interface RoomSummaryPlayer {
  name: string;
  avatarUrl: string | null;
  isBot: boolean;
  isHost: boolean;
  colorIndex: number;
}

export type BoardEdition = z.infer<typeof BoardEditionSchema>;

export interface RoomSummarySettings {
  boardEdition?: BoardEdition;
  rerollChargesEnabled: boolean;
  rentTaxMode: "soft" | "off" | "harsh";
  requireFullSetToBuild: boolean;
  setCompletionBonusEnabled: boolean;
  startingCash?: number;
  turnTimerSeconds?: number;
  speedDieEnabled?: boolean;
  fieldDestructionCard?: boolean;
}

/** Room summary returned to the Lobby directory. */
export interface RoomSummary {
  code: string;
  gameId: "monopoly" | "mafia" | "cah" | "blitz";
  mode: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  spectatorCount?: number;
  status: "lobby" | "playing" | "ended";
  isPrivate: boolean;
  createdAtMs: number;
  players?: RoomSummaryPlayer[];
  settings?: RoomSummarySettings;
}

export interface RoomSeat {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty: "easy" | "normal" | "hard" | null;
  connected: boolean;
  avatarUrl: string | null;
  /** Chosen player token color slot (0..7). */
  colorIndex?: number;
}

export interface RoomSeatInvite {
  spectatorId: string;
  invitedByName: string;
  expiresAtMs: number;
  /** When set, accepting swaps the spectator directly into this player/bot's seat. */
  replaceSeatId?: string | null;
  replaceName?: string | null;
}

export interface RoomSpectator {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface RoomReadyCheck {
  startedAtMs: number;
  deadlineMs: number;
  readyIds: string[];
  originalHostId: string;
}

export interface RoomState {
  code: string;
  gameId: "monopoly" | "mafia" | "cah" | "blitz";
  hostId: string;
  status: "lobby" | "playing" | "ended";
  isPrivate: boolean;
  isDevSandbox: boolean;
  maxPlayers: number;
  mode: "classic" | "speed" | "showdown" | "team2v2" | "mobius" | "custom";
  boardEdition?: BoardEdition;
  rerollChargesEnabled: boolean;
  rentTaxMode: "soft" | "off" | "harsh";
  requireFullSetToBuild: boolean;
  setCompletionBonusEnabled: boolean;
  customRules?: CustomRulesInput;
  readyCheck?: RoomReadyCheck | null;
  startingUntilMs?: number | null;
  seats: RoomSeat[];
  spectatorCount: number;
  spectators?: RoomSpectator[];
  /** Delivered exclusively to the invited spectator socket for consent confirmation. */
  seatInvite?: RoomSeatInvite | null;
  /** Set during the final 3-minute idle warning window; room auto-closes at this timestamp. */
  idleCloseAtMs?: number | null;
  /** Set during a 5-second live-update pause after a deploy rolls out to an active game. */
  updatingUntilMs?: number | null;
  createdAtMs: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestampMs: number;
  system?: boolean;
}

/** Public player identity sent to the browser. */
export interface SessionUser {
  id: string;
  handle: string;
  provider: "guest" | "discord";
  avatarUrl: string | null;
  globalXp: number;
  level: number;
}

export interface MatchEndAchievementItem {
  id: string;
  name: string;
  description: string;
  bonusXp: number;
}

export interface MatchEndAlmostThereItem {
  id: string;
  name: string;
  description: string;
  current: number;
  target: number;
  prefix?: string;
}

export interface MatchEndXpLine {
  label: string;
  amount: number;
}

export interface MatchEndPlayerReport {
  playerId: string | null;
  displayName: string;
  isBot: boolean;
  placement: number;
  netWorth: number;
  xpEarned: number;
  xpBreakdown: MatchEndXpLine[];
  levelBefore: number;
  levelAfter: number;
  globalXpAfter: number;
  currentLevelXp: number;
  nextLevelXp: number;
  stats: {
    rentCollected: number;
    buildingsBuilt: number;
    auctionsWon: number;
    setBonusesEarned: number;
    mysteryCardsDrawn: number;
    casinoBets: number;
    casinoWins: number;
    casinoJackpots: number;
    rerollsUsed: number;
  };
  unlockedAchievements: MatchEndAchievementItem[];
  almostThere: MatchEndAlmostThereItem[];
}

export interface MatchEndReport {
  matchId: string;
  mode: string;
  durationMs: number;
  isSandbox: boolean;
  participants: MatchEndPlayerReport[];
}

export type ServerRoomMessage =
  | {
      type: "snapshot";
      serverSeq: number;
      serverTimeMs: number;
      room: RoomState;
      viewerId: string;
      isSpectator: boolean;
      view: unknown;
      events?: unknown[];
      chat: ChatMessage[];
      matchReport?: MatchEndReport | null;
      /** Current deployed frontend build ID so open tabs auto-refresh cleanly on updates. */
      buildId?: string;
    }
  | {
      type: "events";
      serverSeq: number;
      serverTimeMs: number;
      events: unknown[];
      room: RoomState;
      view: unknown;
      matchReport?: MatchEndReport | null;
      buildId?: string;
    }
  | { type: "chat_message"; message: ChatMessage }
  | { type: "error"; code: string; message: string }
  | { type: "pong"; serverTimeMs: number };

export type ServerLobbyMessage =
  | { type: "rooms"; rooms: RoomSummary[]; onlineCount: number; chat?: ChatMessage[] }
  | { type: "chat_message"; message: ChatMessage }
  | { type: "error"; message: string }
  | { type: "pong"; serverTimeMs: number };

/** Computes Gamermon level from total amalgamated XP across all games. */
export function computeLevelFromXp(totalXp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;
  let threshold = 500;
  while (remaining >= threshold) {
    remaining -= threshold;
    level += 1;
    threshold = 500 + (level - 1) * 250;
  }
  return { level, currentLevelXp: remaining, nextLevelXp: threshold };
}

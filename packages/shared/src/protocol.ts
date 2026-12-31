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

export const RentTaxModeSchema = z.enum(["soft", "off", "harsh"]);

export const CreateRoomSchema = z.object({
  gameId: z.enum(["monopoly", "mafia", "cah", "blitz"]),
  isPrivate: z.boolean().default(false),
  maxPlayers: z.number().int().min(2).max(5).default(4),
  mode: z.enum(["classic", "speed", "showdown", "team2v2", "custom"]).default("classic"),
  rerollChargesEnabled: z.boolean().default(true),
  rentTaxMode: RentTaxModeSchema.default("soft"),
  requireFullSetToBuild: z.boolean().default(false),
});

export const ClientEnvelopeSchema = z.discriminatedUnion("type", [
  ChatMessageSchema,
  z.object({ type: z.literal("ping") }),
  z.object({
    type: z.literal("game_action"),
    clientSeq: z.number().int().nonnegative(),
    action: z.record(z.unknown()),
  }),
]);

export type GuestLoginInput = z.infer<typeof GuestLoginSchema>;
export type CreateRoomInput = z.infer<typeof CreateRoomSchema>;
export type ClientEnvelope = z.infer<typeof ClientEnvelopeSchema>;

/** Room summary returned to the Lobby directory. */
export interface RoomSummary {
  code: string;
  gameId: "monopoly" | "mafia" | "cah" | "blitz";
  mode: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: "lobby" | "playing" | "ended";
  isPrivate: boolean;
  createdAtMs: number;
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

import { DurableObject } from "cloudflare:workers";
import {
  redactAuctionEventForViewer,
  summarizeMobiusTelemetry,
  type GameEvent,
  type GameState,
  type Rng,
} from "@gamermon/monopoly-engine";
import {
  ClientEnvelopeSchema,
  type ChatMessage,
  type CreateRoomInput,
  type MatchEndReport,
  type RoomSeat,
  type RoomState,
  type RoomSummary,
  type ServerRoomMessage,
} from "@gamermon/shared";
import type { Env } from "../index.js";
import {
  applyMonopolySandboxCommand,
  migrateMonopolyLiveState,
  monopolyAdapter,
  shiftMonopolyTimers,
} from "../games/monopolyAdapter.js";
import type { MonopolyMatchDelta } from "../stats/achievements.js";
import { buildMatchXpBreakdown, finalizeMonopolyMatchWithReport } from "../stats/store.js";

const MAX_CHAT_HISTORY = 80;
const MAX_EVENT_HISTORY = 80;
const IDLE_CLOSE_MS = 15 * 60 * 1000; // 15 minutes
const IDLE_WARN_BEFORE_MS = 3 * 60 * 1000; // Warn when 3 minutes remain
const LIVE_UPDATE_PAUSE_MS = 5000; // Brief pause on deploy so ongoing games sync cleanly

/** Module-level cache (resets automatically on every new Worker isolate / deploy). */
let cachedAssetBuildId: string | null = null;

async function readAssetBuildId(assets: Fetcher): Promise<string | null> {
  if (cachedAssetBuildId) return cachedAssetBuildId;
  try {
    const res = await assets.fetch("https://assets.local/version.json");
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    if (typeof data.buildId === "string" && data.buildId.trim() !== "") {
      cachedAssetBuildId = data.buildId.trim();
      return cachedAssetBuildId;
    }
  } catch {
    // Missing in local dev without static dist — safely fall back to version metadata / "dev".
  }
  return null;
}

interface SocketMeta {
  userId: string;
  handle: string;
  avatarUrl: string | null;
  isSpectator: boolean;
  isDevAuthorized: boolean;
  lastChatAtMs: number;
  lastActionAtMs: number;
}

interface InitRoomPayload {
  code: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl: string | null;
  isDevSandbox?: boolean;
  fastTimers?: boolean;
  initialBots?: Array<"easy" | "normal" | "hard">;
  includeHostSeat?: boolean;
  config: CreateRoomInput;
}

/**
 * Authoritative per-room Durable Object using WebSocket Hibernation API and SQLite alarms.
 * Currently hosts Monopoly via `monopolyAdapter`; ready for Mafia, CAH, and Blitz adapters.
 */
export class GameRoomDO extends DurableObject<Env> {
  private room: RoomState | null = null;
  private gameState: GameState | null = null;
  private fastTimers = false;
  private serverSeq = 0;
  private chat: ChatMessage[] = [];
  private eventLog: unknown[] = [];
  private loaded = false;
  private loadPromise: Promise<void> | null = null;
  private botSeq = 1;
  private matchId = "";
  private matchStartedAtMs = 0;
  private lastEntropyAtMs = 0;
  private statsPersisted = false;
  private telemetryPersisted = false;
  private playerDeltas: Record<string, MonopolyMatchDelta> = {};
  private matchReport: MatchEndReport | null = null;
  private bannedIds: string[] = [];
  private originalHostId: string | null = null;
  private lastActivityMs = 0;
  private idleWarned = false;
  private deployVersion = "";
  private clientBuildId = "dev";
  private pendingSeatInvite: {
    spectatorId: string;
    spectatorName: string;
    invitedByName: string;
    expiresAtMs: number;
    replaceSeatId?: string | null;
    replaceName?: string | null;
  } | null = null;

  /**
   * Builds a fresh unbiased CSPRNG mixed with a SHA-256 digest of live server-observed
   * table entropy (fresh 256-bit OS randomness + match ID + event seq + arrival timing
   * delta + player positions/cash). Every die draw pulls fresh hardware CSPRNG bytes
   * XORed with rotating SHA-256 words — zero bag cushion, zero guardrail.
   */
  private async createTableEntropyRng(nowMs: number, actorId: string): Promise<Rng> {
    const hardwareSeed = new Uint8Array(32);
    crypto.getRandomValues(hardwareSeed);
    const deltaMs = this.lastEntropyAtMs > 0 ? nowMs - this.lastEntropyAtMs : 0;
    this.lastEntropyAtMs = nowMs;

    const boardSig = this.gameState
      ? this.gameState.players.map((p) => `${p.position}:${p.cash}`).join(",")
      : "lobby";
    const metaBytes = new TextEncoder().encode(
      `${this.matchId}|${this.serverSeq}|${actorId}|${nowMs}|${deltaMs}|${boardSig}`,
    );
    const combined = new Uint8Array(hardwareSeed.length + metaBytes.length);
    combined.set(hardwareSeed, 0);
    combined.set(metaBytes, hardwareSeed.length);

    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", combined));
    const mixWords = new Uint32Array(digest.buffer, digest.byteOffset, 8);
    const liveBuf = new Uint32Array(1);
    let idx = 0;

    const nextUint32 = (): number => {
      crypto.getRandomValues(liveBuf);
      const word = mixWords[idx % mixWords.length]!;
      idx += 1;
      return (liveBuf[0]! ^ word) >>> 0;
    };

    return {
      nextUint32,
      next: () => nextUint32() / 4294967296,
    };
  }

  private async refreshDeployMeta(): Promise<{
    deployKey: string;
    cfVersionId: string;
    clientBuildId: string;
    isRealDeploy: boolean;
  }> {
    const assetBuildId = await readAssetBuildId(this.env.ASSETS);
    const cfVersionId = this.env.CF_VERSION_METADATA?.id?.trim() ?? "";
    // If version.json transiently failed to load while CF_VERSION_METADATA matches the stored
    // deploy key prefix, keep the stored key to avoid spurious 5-second update pauses.
    const sameCfVersionPrefix =
      assetBuildId === null && cfVersionId !== "" && this.deployVersion.startsWith(`${cfVersionId}:`);
    const clientBuildId = assetBuildId || cfVersionId || "dev";
    const isRealDeploy = Boolean(cfVersionId) || Boolean(assetBuildId && assetBuildId !== "dev");
    const deployKey = sameCfVersionPrefix
      ? this.deployVersion
      : isRealDeploy
        ? `${cfVersionId}:${assetBuildId ?? ""}`
        : "dev";
    this.clientBuildId = clientBuildId;
    return { deployKey, cfVersionId, clientBuildId, isRealDeploy };
  }

  private isUpdating(nowMs: number): boolean {
    return Boolean(this.room?.updatingUntilMs && nowMs < this.room.updatingUntilMs);
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.loadState().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  private async loadState(): Promise<void> {
    if (this.loaded) return;
    this.room = (await this.ctx.storage.get<RoomState>("room")) ?? null;
    this.gameState = (await this.ctx.storage.get<GameState>("gameState")) ?? null;
    this.fastTimers = (await this.ctx.storage.get<boolean>("fastTimers")) ?? false;
    this.serverSeq = (await this.ctx.storage.get<number>("serverSeq")) ?? 0;
    this.chat = (await this.ctx.storage.get<ChatMessage[]>("chat")) ?? [];
    this.eventLog = (await this.ctx.storage.get<unknown[]>("eventLog")) ?? [];
    this.botSeq = (await this.ctx.storage.get<number>("botSeq")) ?? 1;
    this.matchId = (await this.ctx.storage.get<string>("matchId")) ?? "";
    this.matchStartedAtMs = (await this.ctx.storage.get<number>("matchStartedAtMs")) ?? 0;
    this.statsPersisted = (await this.ctx.storage.get<boolean>("statsPersisted")) ?? false;
    this.telemetryPersisted = (await this.ctx.storage.get<boolean>("telemetryPersisted")) ?? false;
    this.playerDeltas = (await this.ctx.storage.get<Record<string, MonopolyMatchDelta>>("playerDeltas")) ?? {};
    this.matchReport = (await this.ctx.storage.get<MatchEndReport | null>("matchReport")) ?? null;
    this.bannedIds = (await this.ctx.storage.get<string[]>("bannedIds")) ?? [];
    this.originalHostId = (await this.ctx.storage.get<string | null>("originalHostId")) ?? this.room?.hostId ?? null;
    this.lastActivityMs =
      (await this.ctx.storage.get<number>("lastActivityMs")) ?? this.room?.createdAtMs ?? Date.now();
    this.idleWarned = (await this.ctx.storage.get<boolean>("idleWarned")) ?? false;
    this.deployVersion = (await this.ctx.storage.get<string>("deployVersion")) ?? "";
    this.pendingSeatInvite = (await this.ctx.storage.get<typeof this.pendingSeatInvite>("pendingSeatInvite")) ?? null;

    const { deployKey, cfVersionId, isRealDeploy } = await this.refreshDeployMeta();
    this.loaded = true;

    if (!this.room || this.room.status === "ended") return;

    const now = Date.now();
    let needsPersist = false;
    let shouldBroadcast = false;

    // 0. Enforce idle auto-close / warning even on older rooms that lacked a scheduled alarm.
    const baseActivity = this.lastActivityMs > 0 ? this.lastActivityMs : this.room.createdAtMs;
    if (now >= baseActivity + IDLE_CLOSE_MS) {
      await this.closeRoomAsIdle(now);
      return;
    }
    if (!this.idleWarned && now >= baseActivity + (IDLE_CLOSE_MS - IDLE_WARN_BEFORE_MS)) {
      this.idleWarned = true;
      this.room.idleCloseAtMs = baseActivity + IDLE_CLOSE_MS;
      this.chat = [
        ...this.chat.slice(-(MAX_CHAT_HISTORY - 1)),
        {
          id: crypto.randomUUID(),
          senderId: "system",
          senderName: "System",
          text: "Idle warning: this room will close in 3 minutes unless someone chats or plays.",
          timestampMs: now,
          system: true,
        },
      ];
      needsPersist = true;
      shouldBroadcast = true;
    }

    // 1. Run idempotent live-state migrations on active games so ongoing matches adopt fixes seamlessly.
    const migration =
      this.room.status === "playing" && this.gameState
        ? migrateMonopolyLiveState(this.gameState, now)
        : { changed: false, notes: [] as string[] };
    if (migration.changed) needsPersist = true;

    // 2. Only pause active games for genuine rule/timer migrations (`notes.length > 0`) or a
    //    real Cloudflare Worker deployment rollover (`cfVersionId` actually changed). Silent
    //    schema backfills (e.g. `diceEra`/`unlockedRings`) and transient `version.json` drift
    //    must NEVER falsely freeze an ongoing game mid-turn.
    const prevCfVersionId = this.deployVersion.includes(":")
      ? this.deployVersion.slice(0, this.deployVersion.indexOf(":"))
      : "";
    const cfVersionChanged =
      cfVersionId !== "" && prevCfVersionId !== "" && cfVersionId !== prevCfVersionId;
    const versionChanged = isRealDeploy && this.deployVersion !== "" && this.deployVersion !== deployKey;
    const shouldPauseForUpdate =
      this.room.status === "playing" &&
      this.gameState !== null &&
      !this.gameState.paused &&
      !this.isUpdating(now) &&
      (migration.notes.length > 0 || cfVersionChanged);

    if (shouldPauseForUpdate) {
      this.room.updatingUntilMs = now + LIVE_UPDATE_PAUSE_MS;
      shiftMonopolyTimers(this.gameState!, LIVE_UPDATE_PAUSE_MS);
      this.lastActivityMs += LIVE_UPDATE_PAUSE_MS;
      if (this.room.idleCloseAtMs) {
        this.room.idleCloseAtMs += LIVE_UPDATE_PAUSE_MS;
      }
      const noteText =
        migration.notes.length > 0 ? ` (${migration.notes.join(", ")})` : "";
      this.chat = [
        ...this.chat.slice(-(MAX_CHAT_HISTORY - 1)),
        {
          id: crypto.randomUUID(),
          senderId: "system",
          senderName: "System",
          text: `Live update applied${noteText} — game paused for 5 seconds so everyone syncs safely.`,
          timestampMs: now,
          system: true,
        },
      ];
      needsPersist = true;
      shouldBroadcast = true;
    } else if (versionChanged) {
      // Lobbies don't freeze — just push the new buildId so waiting browsers refresh silently.
      shouldBroadcast = true;
    }

    if (this.deployVersion !== deployKey && (isRealDeploy || migration.changed)) {
      this.deployVersion = deployKey;
      needsPersist = true;
    }

    if (needsPersist) {
      await this.persist();
      await this.scheduleNextAlarm(now);
    } else if ((await this.ctx.storage.getAlarm()) === null) {
      await this.scheduleNextAlarm(now);
    }
    if (shouldBroadcast) {
      this.broadcastState();
    }
  }

  private async closeRoomAsIdle(nowMs: number): Promise<void> {
    if (!this.room || this.room.status === "ended") return;
    await this.maybePersistMobiusTelemetry(nowMs, true);
    const activeUserIds = [
      ...new Set(
        this.ctx
          .getWebSockets()
          .map((sock) => (sock.deserializeAttachment() as SocketMeta | null)?.userId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    this.room.status = "ended";
    this.room.idleCloseAtMs = null;
    this.room.readyCheck = null;
    this.room.startingUntilMs = null;
    this.room.updatingUntilMs = null;
    this.room.seats = [];
    this.pendingSeatInvite = null;
    this.idleWarned = false;
    this.chat = [
      ...this.chat.slice(-(MAX_CHAT_HISTORY - 1)),
      {
        id: crypto.randomUUID(),
        senderId: "system",
        senderName: "System",
        text: "Room closed after 15 minutes of inactivity.",
        timestampMs: nowMs,
        system: true,
      },
    ];
    await this.persist();
    await this.syncDirectory();
    await this.ctx.storage.deleteAlarm();
    this.broadcastState();
    for (const uid of activeUserIds) {
      this.disconnectUserSockets(
        uid,
        4004,
        "This room was closed after 15 minutes of inactivity.",
        "idle_closed",
      );
    }
  }

  private async persist(): Promise<void> {
    await this.ctx.storage.put({
      room: this.room,
      gameState: this.gameState,
      fastTimers: this.fastTimers,
      serverSeq: this.serverSeq,
      chat: this.chat.slice(-MAX_CHAT_HISTORY),
      eventLog: this.eventLog.slice(-MAX_EVENT_HISTORY),
      botSeq: this.botSeq,
      matchId: this.matchId,
      matchStartedAtMs: this.matchStartedAtMs,
      statsPersisted: this.statsPersisted,
      telemetryPersisted: this.telemetryPersisted,
      playerDeltas: this.playerDeltas,
      matchReport: this.matchReport,
      bannedIds: this.bannedIds,
      originalHostId: this.originalHostId,
      lastActivityMs: this.lastActivityMs,
      idleWarned: this.idleWarned,
      deployVersion: this.deployVersion,
      pendingSeatInvite: this.pendingSeatInvite,
    });
  }

  /** Marks real user/game activity and clears any active 3-minute idle warning. Returns true if a warning was cleared. */
  private touchActivity(nowMs: number): boolean {
    const clearedWarning = this.idleWarned;
    this.lastActivityMs = nowMs;
    this.idleWarned = false;
    if (this.room) {
      this.room.idleCloseAtMs = null;
    }
    return clearedWarning;
  }

  private getOrCreateDelta(playerId: string): MonopolyMatchDelta {
    if (!this.playerDeltas[playerId]) {
      this.playerDeltas[playerId] = {
        won: false,
        mode: this.room?.mode ?? "classic",
        netWorth: 0,
        rentCollected: 0,
        auctionsWon: 0,
        buildingsBuilt: 0,
        setBonusesEarned: 0,
        mysteryCardsDrawn: 0,
        casinoBets: 0,
        casinoWins: 0,
        casinoJackpots: 0,
        rerollsUsed: 0,
      };
    }
    return this.playerDeltas[playerId]!;
  }

  private recordMatchEvents(events: unknown[]): void {
    if (events.length > 0) {
      this.eventLog = [...this.eventLog, ...events].slice(-MAX_EVENT_HISTORY);
    }
    if (!this.room || this.room.isDevSandbox || !this.gameState) return;
    for (const raw of events) {
      const ev = raw as GameEvent;
      if (!ev || typeof ev.type !== "string") continue;
      if (ev.type === "rent_paid" && typeof ev.data?.creditorId === "string") {
        const d = this.getOrCreateDelta(ev.data.creditorId);
        d.rentCollected += Number(ev.data.netToOwner ?? ev.data.grossRent ?? 0);
      } else if (ev.type === "auction_won" && ev.playerId) {
        this.getOrCreateDelta(ev.playerId).auctionsWon += 1;
      } else if (ev.type === "building_built" && ev.playerId) {
        this.getOrCreateDelta(ev.playerId).buildingsBuilt += 1;
      } else if (ev.type === "set_bonus_awarded" && ev.playerId) {
        this.getOrCreateDelta(ev.playerId).setBonusesEarned += 1;
      } else if (ev.type === "chance_drawn" && ev.playerId) {
        this.getOrCreateDelta(ev.playerId).mysteryCardsDrawn += 1;
      } else if (ev.type === "casino_result" && ev.playerId) {
        const d = this.getOrCreateDelta(ev.playerId);
        d.casinoBets += 1;
        if (ev.data?.wonDie) d.casinoWins += 1;
        if (ev.data?.wonJackpot) d.casinoJackpots += 1;
      } else if (ev.type === "reroll_used" && ev.playerId) {
        this.getOrCreateDelta(ev.playerId).rerollsUsed += 1;
      }
    }
  }

  private async maybePersistMobiusTelemetry(nowMs: number, allowPartial = false): Promise<void> {
    if (!this.room || !this.gameState) return;
    if (this.gameState.rules.boardLayout !== "mobius64") return;
    if (this.telemetryPersisted) return;

    const events = this.gameState.mobiusTelemetry ?? [];
    if (allowPartial && events.length < 10) return;

    const id = this.matchId || `${this.room.code}_${nowMs}`;
    const summary = summarizeMobiusTelemetry(id, events);
    const matchSummary = monopolyAdapter.summarizeMatch(this.gameState, nowMs);
    const winnerName =
      this.gameState.phase.kind === "game_over"
        ? (matchSummary.participants[0]?.displayName ?? null)
        : null;

    this.telemetryPersisted = true;
    try {
      await this.env.DB.prepare(
        `INSERT OR IGNORE INTO mobius_telemetry
          (id, room_code, is_sandbox, player_count, rounds, duration_ms, winner_name, summary_json, rules_json, events_json, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
      )
        .bind(
          id,
          this.room.code,
          this.room.isDevSandbox ? 1 : 0,
          this.gameState.players.length,
          summary.rounds,
          Math.max(0, Math.round(matchSummary.durationMs)),
          winnerName,
          JSON.stringify(summary),
          JSON.stringify(this.gameState.rules),
          JSON.stringify(events),
          nowMs,
        )
        .run();
    } catch {
      // Allow retry if D1 write threw transiently (or migration hasn't been applied yet).
      this.telemetryPersisted = false;
    }
  }

  private async maybeFinalizeStats(nowMs: number): Promise<void> {
    if (!this.room || !this.gameState) return;
    if (!monopolyAdapter.isGameOver(this.gameState)) return;

    await this.maybePersistMobiusTelemetry(nowMs, false);

    const summary = monopolyAdapter.summarizeMatch(this.gameState, nowMs);
    const matchIdSnap = this.matchId || `${this.room.code}_${nowMs}`;
    if (this.room.isDevSandbox) {
      if (!this.matchReport) {
        this.matchReport = {
          matchId: matchIdSnap,
          mode: summary.mode,
          durationMs: Math.max(0, Math.round(summary.durationMs)),
          isSandbox: true,
          participants: summary.participants.map((p) => {
            const won = p.won ?? p.placement === 1;
            const d = (p.playerId && this.playerDeltas[p.playerId])
              ? { ...this.playerDeltas[p.playerId]!, won }
              : { ...this.getOrCreateDelta(p.playerId ?? p.displayName), won };
            const xp = p.isBot ? { total: 0, lines: [] } : buildMatchXpBreakdown(p.placement, d);
            return {
              playerId: p.isBot ? null : p.playerId,
              displayName: p.displayName,
              isBot: p.isBot,
              placement: p.placement,
              netWorth: p.netWorth ?? 0,
              xpEarned: xp.total,
              xpBreakdown: xp.lines,
              levelBefore: 1,
              levelAfter: 1,
              globalXpAfter: xp.total,
              currentLevelXp: xp.total,
              nextLevelXp: 500,
              stats: {
                rentCollected: d.rentCollected,
                buildingsBuilt: d.buildingsBuilt,
                auctionsWon: d.auctionsWon,
                setBonusesEarned: d.setBonusesEarned,
                mysteryCardsDrawn: d.mysteryCardsDrawn,
                casinoBets: d.casinoBets,
                casinoWins: d.casinoWins,
                casinoJackpots: d.casinoJackpots,
                rerollsUsed: d.rerollsUsed,
              },
              unlockedAchievements: [],
              almostThere: [],
            };
          }),
        };
      }
      return;
    }

    if (this.statsPersisted) return;
    this.statsPersisted = true;
    try {
      const res = await finalizeMonopolyMatchWithReport(
        this.env.DB,
        this.matchId || `${this.room.code}_${nowMs}`,
        this.room.code,
        summary,
        this.playerDeltas,
        this.matchStartedAtMs || nowMs,
        nowMs,
      );
      if (this.room?.status === "ended" && this.gameState && this.matchId === (this.matchId || matchIdSnap)) {
        this.matchReport = res.report;
      }
    } catch {
      // Allow retry on next alarm/persist only if D1 write threw unexpectedly.
      this.statsPersisted = false;
    }
  }

  private async syncDirectory(): Promise<void> {
    if (!this.room || this.room.isDevSandbox) return;
    const hostSeat = this.room.seats.find((s) => s.id === this.room!.hostId) ?? this.room.seats[0];
    const shouldRemove = this.room.isPrivate || this.room.status === "ended";
    const r = this.room;
    const summary: RoomSummary = {
      code: r.code,
      gameId: r.gameId,
      mode: r.mode,
      hostName: hostSeat?.name ?? "Host",
      playerCount: r.seats.length,
      maxPlayers: r.maxPlayers,
      spectatorCount: r.spectators?.length ?? 0,
      status: r.status,
      isPrivate: r.isPrivate,
      createdAtMs: r.createdAtMs,
      players: r.seats.map((s, idx) => ({
        name: s.name,
        avatarUrl: s.avatarUrl ?? null,
        isBot: s.isBot,
        isHost: s.id === r.hostId,
        colorIndex: s.colorIndex ?? idx,
      })),
      settings: {
        boardEdition: r.boardEdition ?? "modern",
        rerollChargesEnabled: r.rerollChargesEnabled,
        rentTaxMode: r.rentTaxMode,
        requireFullSetToBuild: r.requireFullSetToBuild,
        setCompletionBonusEnabled: r.setCompletionBonusEnabled,
        speedDieEnabled: r.mode === "speed" || Boolean(r.customRules?.speedDieEnabled),
        ...(r.mode === "custom" && r.customRules
          ? {
              startingCash: r.customRules.startingCash,
              turnTimerSeconds: r.customRules.turnTimerSeconds,
              fieldDestructionCard: r.customRules.fieldDestructionCard,
            }
          : {}),
      },
    };
    try {
      const stub = this.env.LOBBY_DIRECTORY.get(this.env.LOBBY_DIRECTORY.idFromName("global"));
      const path = shouldRemove ? "https://internal/remove" : "https://internal/upsert";
      await stub.fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(shouldRemove ? { code: this.room.code } : summary),
      });
    } catch {
      // Never abort active room gameplay if directory notification blips.
    }
  }

  private async scheduleNextAlarm(nowMs = Date.now()): Promise<void> {
    if (!this.room || this.room.status === "ended") {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    // During a 5-second live-update pause, wake exactly when the pause finishes so no game timers fire early.
    if (this.room.updatingUntilMs && this.room.updatingUntilMs > nowMs) {
      await this.ctx.storage.setAlarm(Math.max(nowMs + 150, this.room.updatingUntilMs));
      return;
    }
    const candidates: number[] = [];

    // Idle warning (12m) or idle close (15m) alarm
    const baseActivity = this.lastActivityMs > 0 ? this.lastActivityMs : this.room.createdAtMs;
    const idleTarget = this.idleWarned
      ? baseActivity + IDLE_CLOSE_MS
      : baseActivity + (IDLE_CLOSE_MS - IDLE_WARN_BEFORE_MS);
    candidates.push(idleTarget);

    if (this.room.status === "lobby") {
      const lobbyTarget = this.room.startingUntilMs ?? this.room.readyCheck?.deadlineMs ?? null;
      if (lobbyTarget !== null) candidates.push(lobbyTarget);
    } else if (this.gameState && this.room.status === "playing") {
      const gameTarget = monopolyAdapter.getNextAlarmMs(this.gameState, nowMs);
      if (gameTarget !== null) candidates.push(gameTarget);
    }

    const earliest = Math.min(...candidates);
    await this.ctx.storage.setAlarm(Math.max(nowMs + 150, earliest));
  }

  private disconnectUserSockets(userId: string, code: number, reason: string, errCode: string): void {
    for (const sock of this.ctx.getWebSockets()) {
      const m = sock.deserializeAttachment() as SocketMeta | null;
      if (m?.userId === userId) {
        try {
          sock.send(
            JSON.stringify({
              type: "error",
              code: errCode,
              message: reason,
            } satisfies ServerRoomMessage),
          );
          sock.close(code, reason.slice(0, 120));
        } catch {
          // Ignore dead socket
        }
      }
    }
  }

  private clampMaxPlayersForMode(mode: string, requested: number, minCurrent = 0): number {
    if (mode === "showdown") return 3;
    if (mode === "team2v2") return 4;
    if (mode === "mobius") return Math.max(minCurrent, Math.min(8, Math.max(4, requested)));
    return Math.max(minCurrent, Math.min(5, Math.max(2, requested)));
  }

  private getMinPlayersForMode(): number {
    if (!this.room) return 2;
    return this.room.mode === "showdown"
      ? 3
      : this.room.mode === "team2v2" || this.room.mode === "mobius"
        ? 4
        : 2;
  }

  private allHumansReady(): boolean {
    if (!this.room?.readyCheck) return false;
    const readySet = new Set(this.room.readyCheck.readyIds);
    return this.room.seats.filter((s) => !s.isBot).every((s) => readySet.has(s.id));
  }

  private projectRoomForViewer(viewerId: string): RoomState {
    const base = this.room!;
    const invite =
      this.pendingSeatInvite &&
      this.pendingSeatInvite.spectatorId === viewerId &&
      this.pendingSeatInvite.expiresAtMs > Date.now()
        ? {
            spectatorId: this.pendingSeatInvite.spectatorId,
            invitedByName: this.pendingSeatInvite.invitedByName,
            expiresAtMs: this.pendingSeatInvite.expiresAtMs,
            replaceSeatId: this.pendingSeatInvite.replaceSeatId ?? null,
            replaceName: this.pendingSeatInvite.replaceName ?? null,
          }
        : null;
    return {
      ...base,
      seatInvite: invite,
    };
  }

  private buildSnapshotFor(viewerId: string, isSpectator: boolean, nowMs = Date.now()): ServerRoomMessage {
    const safeEvents = this.gameState
      ? this.eventLog
          .slice(-MAX_EVENT_HISTORY)
          .map((ev) => redactAuctionEventForViewer(ev as GameEvent, this.gameState!, viewerId))
      : this.eventLog.slice(-MAX_EVENT_HISTORY);
    return {
      type: "snapshot",
      serverSeq: this.serverSeq,
      serverTimeMs: nowMs,
      room: this.projectRoomForViewer(viewerId),
      viewerId,
      isSpectator,
      view: this.gameState ? monopolyAdapter.projectView(this.gameState, viewerId, nowMs) : null,
      events: safeEvents,
      chat: this.chat.slice(-MAX_CHAT_HISTORY),
      matchReport: this.matchReport,
      buildId: this.clientBuildId,
    };
  }

  private broadcastState(events?: unknown[], excludeSocket?: WebSocket): void {
    if (!this.room) return;
    const now = Date.now();
    const spectatorMap = new Map<string, { id: string; name: string; avatarUrl: string | null }>();
    const connectedSeatIds = new Set<string>();
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== excludeSocket);
    for (const ws of sockets) {
      const meta = ws.deserializeAttachment() as SocketMeta | null;
      if (!meta) continue;
      // Ignore sockets already closing/closed during DO rollover or tab reload.
      if (typeof ws.readyState === "number" && ws.readyState > 1) continue;
      if (meta.isSpectator) {
        if (!spectatorMap.has(meta.userId)) {
          spectatorMap.set(meta.userId, {
            id: meta.userId,
            name: meta.handle,
            avatarUrl: meta.avatarUrl,
          });
        }
      } else {
        connectedSeatIds.add(meta.userId);
      }
    }
    this.room.spectators = [...spectatorMap.values()];
    this.room.spectatorCount = this.room.spectators.length;
    for (const seat of this.room.seats) {
      seat.connected = seat.isBot || connectedSeatIds.has(seat.id);
    }

    for (const ws of sockets) {
      const meta = ws.deserializeAttachment() as SocketMeta | null;
      if (!meta) continue;
      const view = this.gameState ? monopolyAdapter.projectView(this.gameState, meta.userId, now) : null;
      const safeEvents =
        events && this.gameState
          ? events.map((ev) => redactAuctionEventForViewer(ev as GameEvent, this.gameState!, meta.userId))
          : events;
      const msg: ServerRoomMessage = safeEvents
        ? {
            type: "events",
            serverSeq: this.serverSeq,
            serverTimeMs: now,
            events: safeEvents,
            room: this.projectRoomForViewer(meta.userId),
            view,
            matchReport: this.matchReport,
            buildId: this.clientBuildId,
          }
        : this.buildSnapshotFor(meta.userId, meta.isSpectator, now);
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // Ignore dead socket
      }
    }
  }

  private broadcastChat(message: ChatMessage): void {
    const raw = JSON.stringify({ type: "chat_message", message } satisfies ServerRoomMessage);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(raw);
      } catch {
        // Ignore dead socket
      }
    }
  }

  private async addSystemChat(text: string): Promise<void> {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: "system",
      senderName: "System",
      text,
      timestampMs: Date.now(),
      system: true,
    };
    this.chat = [...this.chat.slice(-(MAX_CHAT_HISTORY - 1)), msg];
    this.broadcastChat(msg);
  }

  private pickFreeColorIndex(): number {
    if (!this.room) return 0;
    const used = new Set(this.room.seats.map((s) => s.colorIndex ?? -1));
    for (let i = 0; i < 8; i++) {
      if (!used.has(i)) return i;
    }
    return this.room.seats.length % 8;
  }

  private addBotSeat(difficulty: "easy" | "normal" | "hard"): string | null {
    if (!this.room || this.room.seats.length >= this.room.maxPlayers) return null;
    const names = ["Astor", "Vega", "Milo", "Sora", "Koda", "Nova", "Lyra", "Orion"];
    const idx = this.botSeq++;
    const id = `bot_${idx}_${crypto.randomUUID().slice(0, 4)}`;
    const seat: RoomSeat = {
      id,
      name: `${names[(idx - 1) % names.length]!} (${difficulty[0]!.toUpperCase()})`,
      isBot: true,
      botDifficulty: difficulty,
      connected: true,
      avatarUrl: null,
      colorIndex: this.pickFreeColorIndex(),
    };
    this.room.seats.push(seat);
    return seat.id;
  }

  private async startMatch(nowMs: number): Promise<{ ok: boolean; error?: string }> {
    if (!this.room) return { ok: false, error: "Room not initialized." };
    const minPlayers = this.getMinPlayersForMode();
    if (this.room.seats.length < minPlayers) {
      return { ok: false, error: `Need at least ${minPlayers} players (add bots to fill seats).` };
    }

    const rng = await this.createTableEntropyRng(nowMs, this.room.hostId);
    this.gameState = monopolyAdapter.createInitialState(
      this.room.code,
      this.room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        isBot: s.isBot,
        botDifficulty: s.botDifficulty,
      })),
      {
        mode: this.room.mode,
        rerollChargesEnabled: this.room.rerollChargesEnabled,
        rentTaxMode: this.room.rentTaxMode,
        requireFullSetToBuild: this.room.requireFullSetToBuild,
        setCompletionBonusEnabled: this.room.setCompletionBonusEnabled,
        customRules:
          this.room.customRules || this.fastTimers
            ? {
                ...(this.room.customRules ?? {}),
                ...(this.fastTimers ? { turnTimerSeconds: 30 } : {}),
              }
            : undefined,
      },
      nowMs,
      rng,
    );
    this.room.status = "playing";
    this.matchId = `${this.room.code}_${nowMs}_${crypto.randomUUID().slice(0, 6)}`;
    this.matchStartedAtMs = nowMs;
    this.statsPersisted = false;
    this.telemetryPersisted = false;
    this.playerDeltas = {};
    this.matchReport = null;
    this.eventLog = [];
    this.serverSeq += 1;
    return { ok: true };
  }

  override async fetch(request: Request): Promise<Response> {
    await this.ensureLoaded();
    const url = new URL(request.url);

    // Initialize room (called by Worker POST /api/rooms or /api/dev/sandbox)
    if (request.method === "POST" && url.pathname.endsWith("/init")) {
      if (this.room) {
        return Response.json({ error: "Room already exists." }, { status: 409 });
      }
      const payload = (await request.json()) as InitRoomPayload;
      const cfg = payload.config;
      const maxPlayers = this.clampMaxPlayersForMode(cfg.mode, cfg.maxPlayers);

      this.fastTimers = Boolean(payload.fastTimers);
      this.originalHostId = payload.hostId;
      this.bannedIds = [];
      const { deployKey } = await this.refreshDeployMeta();
      this.deployVersion = deployKey;
      this.room = {
        code: payload.code,
        gameId: cfg.gameId,
        hostId: payload.hostId,
        status: "lobby",
        isPrivate: Boolean(cfg.isPrivate || payload.isDevSandbox),
        isDevSandbox: Boolean(payload.isDevSandbox),
        maxPlayers,
        mode: cfg.mode,
        boardEdition: cfg.boardEdition ?? "modern",
        rerollChargesEnabled: cfg.rerollChargesEnabled,
        rentTaxMode: cfg.rentTaxMode,
        requireFullSetToBuild: cfg.requireFullSetToBuild,
        setCompletionBonusEnabled: cfg.setCompletionBonusEnabled,
        ...(cfg.customRules ? { customRules: cfg.customRules } : {}),
        readyCheck: null,
        startingUntilMs: null,
        seats: [],
        spectatorCount: 0,
        spectators: [],
        idleCloseAtMs: null,
        updatingUntilMs: null,
        createdAtMs: Date.now(),
      };
      this.touchActivity(this.room.createdAtMs);

      if (payload.includeHostSeat !== false) {
        this.room.seats.push({
          id: payload.hostId,
          name: payload.hostName,
          isBot: false,
          botDifficulty: null,
          connected: false,
          avatarUrl: payload.hostAvatarUrl,
          colorIndex: 0,
        });
      }

      if (payload.initialBots) {
        for (const diff of payload.initialBots) {
          this.addBotSeat(diff);
        }
      }

      await this.persist();
      await this.syncDirectory();
      await this.scheduleNextAlarm(this.room.createdAtMs);
      return Response.json({ ok: true, room: this.room });
    }

    // Room summary lookup
    if (request.method === "GET" && url.pathname.endsWith("/info")) {
      if (!this.room) return Response.json({ error: "Room not found." }, { status: 404 });
      return Response.json({ room: this.room });
    }

    // WebSocket upgrade for players & spectators
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      if (!this.room) return new Response("Room not found", { status: 404 });
      if (this.room.status === "ended") {
        return new Response("This room is closed.", { status: 410 });
      }

      const userId = url.searchParams.get("uid") ?? "";
      const handle = (url.searchParams.get("handle") ?? "Player").slice(0, 20);
      const avatarUrl = url.searchParams.get("avatar") || null;
      const isDevAuthorized = url.searchParams.get("dev") === "1";

      if (!userId) return new Response("Authentication required", { status: 401 });
      if (this.bannedIds.includes(userId)) {
        return new Response("You have been banned from this room.", { status: 403 });
      }

      // Seat existing player, join open lobby seat (unless ready check / launch is active), or connect as spectator
      let seat = this.room.seats.find((s) => s.id === userId);
      let isSpectator = false;
      let joinedNewSeat = false;
      if (!seat) {
        if (
          this.room.status === "lobby" &&
          !this.room.readyCheck &&
          !this.room.startingUntilMs &&
          this.room.seats.length < this.room.maxPlayers
        ) {
          seat = {
            id: userId,
            name: handle,
            isBot: false,
            botDifficulty: null,
            connected: true,
            avatarUrl,
            colorIndex: this.pickFreeColorIndex(),
          };
          this.room.seats.push(seat);
          joinedNewSeat = true;
          if (this.originalHostId && userId === this.originalHostId && this.room.hostId !== userId) {
            this.room.hostId = userId;
            await this.addSystemChat(`${handle} returned and reclaimed Host!`);
          } else {
            await this.addSystemChat(`${handle} joined the room.`);
          }
        } else {
          isSpectator = true;
        }
      } else {
        seat.name = handle;
        seat.avatarUrl = avatarUrl;
        seat.connected = true;
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      this.ctx.acceptWebSocket(server, [userId]);
      server.serializeAttachment({
        userId,
        handle,
        avatarUrl,
        isSpectator,
        isDevAuthorized,
        lastChatAtMs: 0,
        lastActionAtMs: 0,
      } satisfies SocketMeta);

      const nowConnect = Date.now();
      // Only a genuinely new player joining a seat counts as activity —
      // reconnects/refreshes must NOT reset the 15-minute idle timer or wipe the warning.
      if (joinedNewSeat) {
        this.touchActivity(nowConnect);
      }
      await this.persist();
      await this.syncDirectory();
      await this.scheduleNextAlarm(nowConnect);
      this.broadcastState();
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.ensureLoaded();
    if (!this.room || typeof message !== "string" || message.length > 8192) return;

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({ type: "error", code: "bad_json", message: "Invalid JSON payload." } satisfies ServerRoomMessage));
      return;
    }

    const parsed = ClientEnvelopeSchema.safeParse(rawJson);
    if (!parsed.success) {
      ws.send(
        JSON.stringify({
          type: "error",
          code: "invalid_message",
          message: parsed.error.issues[0]?.message ?? "Invalid message.",
        } satisfies ServerRoomMessage),
      );
      return;
    }

    const meta = ws.deserializeAttachment() as SocketMeta | null;
    if (!meta) return;
    const now = Date.now();
    const env = parsed.data;

    if (env.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", serverTimeMs: now } satisfies ServerRoomMessage));
      return;
    }

    if (env.type === "chat") {
      if (now - meta.lastChatAtMs < 600) {
        ws.send(JSON.stringify({ type: "error", code: "rate_limit", message: "Slow down a bit." } satisfies ServerRoomMessage));
        return;
      }
      meta.lastChatAtMs = now;
      ws.serializeAttachment(meta);
      const chatMsg: ChatMessage = {
        id: crypto.randomUUID(),
        senderId: meta.userId,
        senderName: meta.handle,
        text: env.text,
        timestampMs: now,
      };
      this.chat = [...this.chat.slice(-(MAX_CHAT_HISTORY - 1)), chatMsg];
      const clearedWarning = this.touchActivity(now);
      await this.persist();
      await this.scheduleNextAlarm(now);
      this.broadcastChat(chatMsg);
      if (clearedWarning) this.broadcastState();
      return;
    }

    if (env.type === "lobby_action") {
      const action = env.action;
      if (action.kind === "leave_room") {
        if (this.room.status === "lobby") {
          const wasSeated = this.room.seats.some((s) => s.id === meta.userId);
          if (!wasSeated) return;
          this.room.seats = this.room.seats.filter((s) => s.id !== meta.userId);
          for (const sock of this.ctx.getWebSockets()) {
            const m = sock.deserializeAttachment() as SocketMeta | null;
            if (m?.userId === meta.userId) {
              m.isSpectator = true;
              sock.serializeAttachment(m);
            }
          }
          if (this.pendingSeatInvite?.replaceSeatId === meta.userId) {
            this.pendingSeatInvite = null;
          }
          if (this.room.readyCheck) {
            this.room.readyCheck.readyIds = this.room.readyCheck.readyIds.filter((id) => id !== meta.userId);
          }
          const nextHuman = this.room.seats.find((s) => !s.isBot);
          if (!nextHuman) {
            // No humans remain — close zombie lobby room and delist from directory.
            this.room.seats = [];
            this.room.readyCheck = null;
            this.room.startingUntilMs = null;
            this.pendingSeatInvite = null;
            this.room.status = "ended";
            await this.ctx.storage.deleteAlarm();
          } else {
            if (this.room.hostId === meta.userId) {
              this.room.hostId = nextHuman.id;
              // Voluntary leave passes ownership permanently (only ready-timeout preserves originalHostId).
              if (this.originalHostId === meta.userId) {
                this.originalHostId = nextHuman.id;
              }
            }
            if (this.room.startingUntilMs && this.room.seats.length < this.getMinPlayersForMode()) {
              this.room.startingUntilMs = null;
              await this.addSystemChat("Start cancelled (not enough players).");
            } else if (this.room.readyCheck && this.room.seats.length < this.getMinPlayersForMode()) {
              this.room.readyCheck = null;
              this.room.startingUntilMs = null;
              await this.addSystemChat("Ready check cancelled (not enough players).");
            } else if (this.room.readyCheck && this.allHumansReady()) {
              this.room.readyCheck = null;
              this.room.startingUntilMs = now + 3400;
              await this.addSystemChat("Everyone is ready! Launching game…");
            }
            await this.addSystemChat(`${meta.handle} left the room.`);
          }
          await this.persist();
          await this.syncDirectory();
          await this.scheduleNextAlarm(now);
          this.broadcastState();
        }
        return;
      }

      if (action.kind === "close_room") {
        if (meta.userId !== this.room.hostId) {
          ws.send(
            JSON.stringify({
              type: "error",
              code: "forbidden",
              message: "Only the host can close the room.",
            } satisfies ServerRoomMessage),
          );
          return;
        }
        await this.maybePersistMobiusTelemetry(now, true);
        const activeUserIds = [
          ...new Set(
            this.ctx
              .getWebSockets()
              .map((sock) => (sock.deserializeAttachment() as SocketMeta | null)?.userId)
              .filter((id): id is string => Boolean(id)),
          ),
        ];
        this.room.status = "ended";
        this.room.seats = [];
        this.room.readyCheck = null;
        this.room.startingUntilMs = null;
        this.room.updatingUntilMs = null;
        this.room.idleCloseAtMs = null;
        this.pendingSeatInvite = null;
        this.idleWarned = false;
        await this.addSystemChat("Room was closed by the host.");
        await this.persist();
        await this.syncDirectory();
        await this.ctx.storage.deleteAlarm();
        this.broadcastState();
        for (const uid of activeUserIds) {
          this.disconnectUserSockets(
            uid,
            4005,
            "This room was closed by the host.",
            "room_closed",
          );
        }
        return;
      }

      if (action.kind === "take_seat") {
        if (this.room.status !== "lobby") return;
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        if (this.bannedIds.includes(meta.userId)) {
          ws.send(JSON.stringify({ type: "error", code: "banned", message: "You were banned from this room." } satisfies ServerRoomMessage));
          return;
        }
        if (this.room.seats.some((s) => s.id === meta.userId)) return;
        if (this.room.seats.length >= this.room.maxPlayers) {
          ws.send(JSON.stringify({ type: "error", code: "room_full", message: "No open seats left." } satisfies ServerRoomMessage));
          return;
        }
        this.room.seats.push({
          id: meta.userId,
          name: meta.handle,
          isBot: false,
          botDifficulty: null,
          connected: true,
          avatarUrl: meta.avatarUrl,
          colorIndex: this.pickFreeColorIndex(),
        });
        for (const sock of this.ctx.getWebSockets()) {
          const m = sock.deserializeAttachment() as SocketMeta | null;
          if (m?.userId === meta.userId) {
            m.isSpectator = false;
            sock.serializeAttachment(m);
          }
        }
        if (this.originalHostId && meta.userId === this.originalHostId && this.room.hostId !== meta.userId) {
          this.room.hostId = meta.userId;
          await this.addSystemChat(`${meta.handle} took an open seat and reclaimed Host!`);
        } else {
          await this.addSystemChat(`${meta.handle} moved from Spectators into an open seat.`);
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "become_spectator") {
        if (this.room.status !== "lobby") return;
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        const wasSeated = this.room.seats.some((s) => s.id === meta.userId);
        if (!wasSeated) return;
        this.room.seats = this.room.seats.filter((s) => s.id !== meta.userId);
        if (this.pendingSeatInvite?.replaceSeatId === meta.userId) {
          this.pendingSeatInvite = null;
        }
        if (this.room.readyCheck) {
          this.room.readyCheck.readyIds = this.room.readyCheck.readyIds.filter((id) => id !== meta.userId);
        }
        for (const sock of this.ctx.getWebSockets()) {
          const m = sock.deserializeAttachment() as SocketMeta | null;
          if (m?.userId === meta.userId) {
            m.isSpectator = true;
            sock.serializeAttachment(m);
          }
        }
        const nextHuman = this.room.seats.find((s) => !s.isBot);
        if (!nextHuman) {
          // Last seated human stepped out — close lobby so no zombie spectator-hosted room remains.
          this.room.seats = [];
          this.room.readyCheck = null;
          this.room.startingUntilMs = null;
          this.room.idleCloseAtMs = null;
          this.pendingSeatInvite = null;
          this.idleWarned = false;
          this.room.status = "ended";
          await this.addSystemChat(`${meta.handle} moved to Spectators. Room closed (no seated players remain).`);
          await this.persist();
          await this.syncDirectory();
          await this.ctx.storage.deleteAlarm();
          this.broadcastState();
          return;
        }
        if (this.room.hostId === meta.userId) {
          this.room.hostId = nextHuman.id;
          if (this.originalHostId === meta.userId) {
            this.originalHostId = nextHuman.id;
          }
          await this.addSystemChat(`${meta.handle} moved to Spectators. ${nextHuman.name} is now Host.`);
        } else {
          await this.addSystemChat(`${meta.handle} moved to Spectators.`);
        }
        if (this.room.readyCheck && this.room.seats.length < this.getMinPlayersForMode()) {
          this.room.readyCheck = null;
          this.room.startingUntilMs = null;
          await this.addSystemChat("Ready check cancelled (not enough players).");
        } else if (
          this.room.readyCheck &&
          this.room.seats.some((s) => !s.isBot) &&
          this.allHumansReady() &&
          this.room.seats.length >= this.getMinPlayersForMode()
        ) {
          this.room.readyCheck = null;
          this.room.startingUntilMs = now + 3400;
          await this.addSystemChat("Everyone is ready! Launching game…");
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "ready_confirm" && this.room.status === "lobby" && this.room.readyCheck) {
        const isSeated = this.room.seats.some((s) => s.id === meta.userId && !s.isBot);
        if (!isSeated) return;
        if (!this.room.readyCheck.readyIds.includes(meta.userId)) {
          this.room.readyCheck.readyIds.push(meta.userId);
        }
        if (this.allHumansReady() && this.room.seats.length >= this.getMinPlayersForMode()) {
          this.room.readyCheck = null;
          this.room.startingUntilMs = now + 3400;
          await this.addSystemChat("Everyone is ready! Launching game…");
        }
        this.touchActivity(now);
        await this.persist();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "pick_color" && this.room.status === "lobby") {
        const mySeat = this.room.seats.find((s) => s.id === meta.userId);
        if (!mySeat) return;
        const desired = action.colorIndex;
        const holder = this.room.seats.find((s) => s.id !== meta.userId && s.colorIndex === desired);
        if (holder && !holder.isBot) {
          ws.send(JSON.stringify({ type: "error", code: "color_taken", message: "That colour is already taken by another player." } satisfies ServerRoomMessage));
          return;
        }
        const prev = mySeat.colorIndex ?? this.pickFreeColorIndex();
        mySeat.colorIndex = desired;
        if (holder && holder.isBot) holder.colorIndex = prev;
        this.touchActivity(now);
        await this.persist();
        await this.scheduleNextAlarm(now);
        await this.syncDirectory();
        this.broadcastState();
        return;
      }

      if (action.kind === "respond_seat_invite" && this.room.status === "lobby") {
        if (!this.pendingSeatInvite || this.pendingSeatInvite.spectatorId !== meta.userId) return;
        const invite = this.pendingSeatInvite;
        this.pendingSeatInvite = null;
        if (invite.expiresAtMs <= now) {
          ws.send(JSON.stringify({ type: "error", code: "invite_expired", message: "That seat invite expired." } satisfies ServerRoomMessage));
          await this.persist();
          this.broadcastState();
          return;
        }
        if (!action.accept) {
          await this.addSystemChat(`${meta.handle} declined the invite to join as a player.`);
          await this.persist();
          this.broadcastState();
          return;
        }
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          await this.persist();
          this.broadcastState();
          return;
        }
        if (this.bannedIds.includes(meta.userId)) {
          ws.send(JSON.stringify({ type: "error", code: "banned", message: "You were banned from this room." } satisfies ServerRoomMessage));
          await this.persist();
          this.broadcastState();
          return;
        }
        const alreadySeated = this.room.seats.some((s) => s.id === meta.userId);
        let swapSummary: string | null = null;

        if (!alreadySeated) {
          if (invite.replaceSeatId) {
            const seatIdx = this.room.seats.findIndex((s) => s.id === invite.replaceSeatId);
            if (seatIdx < 0) {
              ws.send(JSON.stringify({ type: "error", code: "not_found", message: "The target player is no longer in that seat." } satisfies ServerRoomMessage));
              await this.persist();
              this.broadcastState();
              return;
            }
            const displaced = this.room.seats[seatIdx]!;
            if (displaced.id === this.room.hostId) {
              ws.send(JSON.stringify({ type: "error", code: "cannot_swap_host", message: "Cannot swap the current host out of their seat." } satisfies ServerRoomMessage));
              await this.persist();
              this.broadcastState();
              return;
            }
            const inheritedColor = displaced.colorIndex ?? this.pickFreeColorIndex();

            // Replace seat in-place so slot order & colour transfer cleanly
            this.room.seats[seatIdx] = {
              id: meta.userId,
              name: meta.handle,
              isBot: false,
              botDifficulty: null,
              connected: true,
              avatarUrl: meta.avatarUrl,
              colorIndex: inheritedColor,
            };

            if (!displaced.isBot) {
              // Demote displaced human's live socket(s) to Spectator
              for (const sock of this.ctx.getWebSockets()) {
                const m = sock.deserializeAttachment() as SocketMeta | null;
                if (m?.userId === displaced.id) {
                  m.isSpectator = true;
                  sock.serializeAttachment(m);
                }
              }
              if (this.room.hostId === displaced.id) {
                this.room.hostId = meta.userId;
              }
            }
            if (this.room.readyCheck) {
              this.room.readyCheck.readyIds = this.room.readyCheck.readyIds.filter(
                (id) => id !== displaced.id,
              );
            }
            swapSummary = `${invite.spectatorName} swapped seats with ${displaced.name}!`;
          } else {
            if (this.room.seats.length >= this.room.maxPlayers) {
              ws.send(JSON.stringify({ type: "error", code: "room_full", message: "No open seats left." } satisfies ServerRoomMessage));
              await this.persist();
              this.broadcastState();
              return;
            }
            this.room.seats.push({
              id: meta.userId,
              name: meta.handle,
              isBot: false,
              botDifficulty: null,
              connected: true,
              avatarUrl: meta.avatarUrl,
              colorIndex: this.pickFreeColorIndex(),
            });
          }
        }
        // Promote every connected socket belonging to this spectator
        for (const sock of this.ctx.getWebSockets()) {
          const m = sock.deserializeAttachment() as SocketMeta | null;
          if (m?.userId === meta.userId) {
            m.isSpectator = false;
            sock.serializeAttachment(m);
          }
        }
        if (this.originalHostId && meta.userId === this.originalHostId && this.room.hostId !== meta.userId) {
          this.room.hostId = meta.userId;
          await this.addSystemChat(
            `${swapSummary ?? `${invite.spectatorName} moved from Spectators into a player seat!`} ${meta.handle} reclaimed Host!`,
          );
        } else {
          await this.addSystemChat(swapSummary ?? `${invite.spectatorName} moved from Spectators into a player seat!`);
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (meta.userId !== this.room.hostId && !meta.isDevAuthorized) {
        ws.send(JSON.stringify({ type: "error", code: "not_host", message: "Only the room host can do that." } satisfies ServerRoomMessage));
        return;
      }

      if (action.kind === "add_bot" && this.room.status === "lobby") {
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        const botId = this.addBotSeat(action.difficulty);
        if (!botId) {
          ws.send(JSON.stringify({ type: "error", code: "room_full", message: "Room is full." } satisfies ServerRoomMessage));
          return;
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "remove_bot" && this.room.status === "lobby") {
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        const removed = this.room.seats.find((s) => s.id === action.seatId && s.isBot);
        if (!removed) return;
        this.room.seats = this.room.seats.filter((s) => s.id !== action.seatId);
        if (this.pendingSeatInvite?.replaceSeatId === action.seatId) {
          this.pendingSeatInvite = null;
        }
        if (this.room.readyCheck) {
          this.room.readyCheck.readyIds = this.room.readyCheck.readyIds.filter((id) => id !== action.seatId);
          if (this.room.seats.length < this.getMinPlayersForMode()) {
            this.room.readyCheck = null;
            this.room.startingUntilMs = null;
            await this.addSystemChat("Ready check cancelled (not enough players).");
          }
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "update_config" && this.room.status === "lobby") {
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        const c = action.config;
        const targetMode = c.mode ?? this.room.mode;
        if (targetMode === "showdown" && this.room.seats.length > 3) {
          ws.send(JSON.stringify({ type: "error", code: "too_many_players", message: "Showdown supports exactly 3 players. Remove a seat first." } satisfies ServerRoomMessage));
          return;
        }
        if (targetMode === "team2v2" && this.room.seats.length > 4) {
          ws.send(JSON.stringify({ type: "error", code: "too_many_players", message: "Teams 2v2 supports exactly 4 players. Remove a seat first." } satisfies ServerRoomMessage));
          return;
        }
        if (
          targetMode !== "mobius" &&
          targetMode !== "showdown" &&
          targetMode !== "team2v2" &&
          this.room.seats.length > 5
        ) {
          ws.send(JSON.stringify({ type: "error", code: "too_many_players", message: "Classic modes support up to 5 players. Remove seats first or stay on Möbius Citadel." } satisfies ServerRoomMessage));
          return;
        }
        const rulesChanged =
          c.mode !== undefined ||
          c.rerollChargesEnabled !== undefined ||
          c.rentTaxMode !== undefined ||
          c.requireFullSetToBuild !== undefined ||
          c.setCompletionBonusEnabled !== undefined ||
          c.customRules !== undefined;
        this.room.mode = targetMode;
        if (c.boardEdition) this.room.boardEdition = c.boardEdition;
        if (targetMode === "showdown") {
          this.room.maxPlayers = 3;
        } else if (targetMode === "team2v2") {
          this.room.maxPlayers = 4;
        } else if (targetMode === "mobius") {
          const requested = typeof c.maxPlayers === "number" ? c.maxPlayers : Math.max(4, this.room.maxPlayers);
          this.room.maxPlayers = this.clampMaxPlayersForMode("mobius", requested, this.room.seats.length);
        } else if (typeof c.maxPlayers === "number") {
          this.room.maxPlayers = this.clampMaxPlayersForMode(targetMode, c.maxPlayers, this.room.seats.length);
        } else if (this.room.maxPlayers > 5) {
          this.room.maxPlayers = Math.max(this.room.seats.length, 5);
        }
        if (typeof c.isPrivate === "boolean" && !this.room.isDevSandbox) this.room.isPrivate = c.isPrivate;
        if (typeof c.rerollChargesEnabled === "boolean") this.room.rerollChargesEnabled = c.rerollChargesEnabled;
        if (c.rentTaxMode) this.room.rentTaxMode = c.rentTaxMode;
        if (typeof c.requireFullSetToBuild === "boolean") this.room.requireFullSetToBuild = c.requireFullSetToBuild;
        if (typeof c.setCompletionBonusEnabled === "boolean") {
          this.room.setCompletionBonusEnabled = c.setCompletionBonusEnabled;
        }
        if (targetMode === "custom" && c.customRules) {
          this.room.customRules = c.customRules;
        } else if (targetMode !== "custom") {
          delete this.room.customRules;
        }
        if (this.room.readyCheck && (rulesChanged || this.room.seats.length < this.getMinPlayersForMode())) {
          this.room.readyCheck = null;
          this.room.startingUntilMs = null;
          await this.addSystemChat("Ready check cancelled (room settings changed).");
        }
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "invite_spectator" && this.room.status === "lobby") {
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Cannot move spectators while the game is launching." } satisfies ServerRoomMessage));
          return;
        }
        const replaceSeat = action.replaceSeatId
          ? this.room.seats.find((s) => s.id === action.replaceSeatId)
          : null;
        if (action.replaceSeatId && !replaceSeat) {
          ws.send(JSON.stringify({ type: "error", code: "not_found", message: "Target player seat not found." } satisfies ServerRoomMessage));
          return;
        }
        if (replaceSeat && replaceSeat.id === this.room.hostId) {
          ws.send(JSON.stringify({ type: "error", code: "cannot_swap_host", message: "Cannot swap the host out of their seat." } satisfies ServerRoomMessage));
          return;
        }
        if (!replaceSeat && this.room.seats.length >= this.room.maxPlayers) {
          ws.send(JSON.stringify({ type: "error", code: "room_full", message: "All player seats are full. Choose a player to swap with." } satisfies ServerRoomMessage));
          return;
        }
        const specSocket = this.ctx.getWebSockets().find((sock) => {
          const m = sock.deserializeAttachment() as SocketMeta | null;
          return m?.userId === action.spectatorId && m.isSpectator;
        });
        const specMeta = specSocket?.deserializeAttachment() as SocketMeta | null;
        if (!specMeta) {
          ws.send(JSON.stringify({ type: "error", code: "not_found", message: "Spectator is no longer connected." } satisfies ServerRoomMessage));
          return;
        }
        this.pendingSeatInvite = {
          spectatorId: specMeta.userId,
          spectatorName: specMeta.handle,
          invitedByName: meta.handle,
          expiresAtMs: now + 30_000,
          replaceSeatId: replaceSeat?.id ?? null,
          replaceName: replaceSeat?.name ?? null,
        };
        await this.addSystemChat(
          replaceSeat
            ? `${meta.handle} asked ${specMeta.handle} to swap seats with ${replaceSeat.name}.`
            : `${meta.handle} invited spectator ${specMeta.handle} to take a seat.`,
        );
        this.touchActivity(now);
        await this.persist();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if ((action.kind === "kick_player" || action.kind === "ban_player") && this.room.status === "lobby") {
        if (this.room.startingUntilMs) {
          ws.send(JSON.stringify({ type: "error", code: "game_starting", message: "Game is already launching." } satisfies ServerRoomMessage));
          return;
        }
        const target = this.room.seats.find((s) => s.id === action.seatId && !s.isBot);
        if (!target) return;
        if (target.id === meta.userId || target.id === this.room.hostId) {
          ws.send(JSON.stringify({ type: "error", code: "cannot_kick_host", message: "You cannot kick or ban the host." } satisfies ServerRoomMessage));
          return;
        }
        const isBan = action.kind === "ban_player";
        this.room.seats = this.room.seats.filter((s) => s.id !== target.id);
        if (this.originalHostId === target.id) {
          this.originalHostId = this.room.hostId;
        }
        if (this.pendingSeatInvite?.replaceSeatId === target.id) {
          this.pendingSeatInvite = null;
        }
        if (isBan && !this.bannedIds.includes(target.id)) {
          this.bannedIds.push(target.id);
        }
        if (this.room.readyCheck) {
          this.room.readyCheck.readyIds = this.room.readyCheck.readyIds.filter((id) => id !== target.id);
          if (this.room.seats.length < this.getMinPlayersForMode()) {
            this.room.readyCheck = null;
            this.room.startingUntilMs = null;
            await this.addSystemChat("Ready check cancelled (not enough players).");
          } else if (this.allHumansReady()) {
            this.room.readyCheck = null;
            this.room.startingUntilMs = now + 3400;
            await this.addSystemChat("Everyone is ready! Launching game…");
          }
        }
        await this.addSystemChat(
          isBan
            ? `${target.name} was banned from the room by the host.`
            : `${target.name} was kicked from the room by the host.`,
        );
        this.touchActivity(now);
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        this.disconnectUserSockets(
          target.id,
          isBan ? 4002 : 4001,
          isBan
            ? "You were banned from this room by the host."
            : "You were kicked from this room by the host. You can rejoin with the room link.",
          isBan ? "banned" : "kicked",
        );
        return;
      }

      if (action.kind === "cancel_ready_check" && this.room.status === "lobby") {
        if (this.room.readyCheck || this.room.startingUntilMs) {
          this.room.readyCheck = null;
          this.room.startingUntilMs = null;
          await this.addSystemChat("Ready check cancelled by the host.");
          this.touchActivity(now);
          await this.persist();
          await this.scheduleNextAlarm(now);
          this.broadcastState();
        }
        return;
      }

      if (action.kind === "start_game" && this.room.status === "lobby") {
        const minPlayers = this.getMinPlayersForMode();
        if (this.room.seats.length < minPlayers) {
          ws.send(JSON.stringify({ type: "error", code: "cannot_start", message: `Need at least ${minPlayers} players (add bots to fill seats).` } satisfies ServerRoomMessage));
          return;
        }
        if (this.room.readyCheck || this.room.startingUntilMs) return;

        const humans = this.room.seats.filter((s) => !s.isBot);
        if (humans.length === 0) {
          this.room.startingUntilMs = now + 3400;
          await this.addSystemChat("Launching game…");
        } else {
          this.room.readyCheck = {
            startedAtMs: now,
            deadlineMs: now + 20_000,
            readyIds: this.room.seats.filter((s) => s.isBot).map((s) => s.id),
            originalHostId: this.originalHostId ?? this.room.hostId,
          };
          this.room.startingUntilMs = null;
          await this.addSystemChat("Ready check started! Everyone has 20 seconds to press Ready.");
        }
        this.touchActivity(now);
        await this.persist();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }

      if (action.kind === "rematch" && this.room.status === "ended") {
        if (this.room.seats.length === 0) {
          ws.send(JSON.stringify({ type: "error", code: "room_closed", message: "This room is closed and cannot be restarted." } satisfies ServerRoomMessage));
          return;
        }
        this.gameState = null;
        this.matchReport = null;
        this.eventLog = [];
        this.statsPersisted = false;
        this.telemetryPersisted = false;
        this.playerDeltas = {};
        this.matchId = "";
        this.matchStartedAtMs = 0;
        this.room.readyCheck = null;
        this.room.startingUntilMs = null;
        this.room.updatingUntilMs = null;
        this.room.idleCloseAtMs = null;
        this.idleWarned = false;
        this.pendingSeatInvite = null;
        this.room.status = "lobby";
        this.serverSeq += 1;
        this.touchActivity(now);
        await this.addSystemChat("Room returned to lobby for a rematch!");
        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        return;
      }
      return;
    }

    if (env.type === "sandbox_action") {
      if (!this.room.isDevSandbox || !meta.isDevAuthorized || !this.gameState || this.room.status !== "playing") {
        ws.send(JSON.stringify({ type: "error", code: "forbidden", message: "Not available." } satisfies ServerRoomMessage));
        return;
      }
      if (this.isUpdating(now)) {
        ws.send(JSON.stringify({ type: "error", code: "live_updating", message: "Applying live update — resuming in a moment…" } satisfies ServerRoomMessage));
        return;
      }
      const rng = await this.createTableEntropyRng(now, meta.userId);
      const outcome = applyMonopolySandboxCommand(this.gameState, env.command, now, rng);
      if (!outcome.ok) {
        ws.send(JSON.stringify({ type: "error", code: "sandbox_error", message: outcome.error ?? "Failed." } satisfies ServerRoomMessage));
        return;
      }
      this.serverSeq += 1;
      this.touchActivity(now);
      this.recordMatchEvents(outcome.events);
      if (monopolyAdapter.isGameOver(this.gameState)) {
        this.room.status = "ended";
        await this.maybeFinalizeStats(now);
      }
      await this.persist();
      await this.scheduleNextAlarm(now);
      this.broadcastState(outcome.events);
      return;
    }

    // Standard authoritative game action
    if (env.type === "game_action") {
      if (meta.isSpectator) {
        ws.send(JSON.stringify({ type: "error", code: "spectator", message: "Spectators cannot act." } satisfies ServerRoomMessage));
        return;
      }
      if (!this.gameState || this.room.status !== "playing") {
        ws.send(JSON.stringify({ type: "error", code: "not_playing", message: "Game is not active." } satisfies ServerRoomMessage));
        return;
      }
      if (this.isUpdating(now)) {
        ws.send(JSON.stringify({ type: "error", code: "live_updating", message: "Applying live update — resuming in a moment…" } satisfies ServerRoomMessage));
        return;
      }
      if (now - meta.lastActionAtMs < 100) return;
      meta.lastActionAtMs = now;
      ws.serializeAttachment(meta);

      const rng = await this.createTableEntropyRng(now, meta.userId);
      const outcome = monopolyAdapter.applyAction(this.gameState, meta.userId, env.action, now, rng);
      if (!outcome.ok) {
        ws.send(
          JSON.stringify({
            type: "error",
            code: "action_rejected",
            message: outcome.error ?? "Action not allowed.",
          } satisfies ServerRoomMessage),
        );
        // Some rejections (e.g. acceptTrade on a stale/expired offer) mutate state by cancelling
        // the pending trade — persist and broadcast those cleanup events so no ghost state lingers.
        if (outcome.events.length > 0) {
          this.serverSeq += 1;
          this.recordMatchEvents(outcome.events);
          await this.persist();
          await this.scheduleNextAlarm(now);
          this.broadcastState(outcome.events);
        }
        return;
      }

      this.serverSeq += 1;
      this.touchActivity(now);
      this.recordMatchEvents(outcome.events);
      if (monopolyAdapter.isGameOver(this.gameState)) {
        this.room.status = "ended";
        await this.maybeFinalizeStats(now);
        await this.syncDirectory();
      }
      await this.persist();
      await this.scheduleNextAlarm(now);
      this.broadcastState(outcome.events);
    }
  }

  override async alarm(): Promise<void> {
    await this.ensureLoaded();
    if (!this.room) return;
    const now = Date.now();

    // -1. 5-second live-update pause completion -> resume game cleanly for everyone.
    if (this.room.updatingUntilMs) {
      if (now < this.room.updatingUntilMs) {
        await this.scheduleNextAlarm(now);
        return;
      }
      this.room.updatingUntilMs = null;
      await this.addSystemChat("Live update complete — game resumed!");
      await this.persist();
      await this.scheduleNextAlarm(now);
      this.broadcastState();
      return;
    }

    // 0. 15-minute idle room auto-close & 3-minute warning
    if (this.room.status !== "ended") {
      const baseActivity = this.lastActivityMs > 0 ? this.lastActivityMs : this.room.createdAtMs;
      if (now >= baseActivity + IDLE_CLOSE_MS) {
        await this.closeRoomAsIdle(now);
        return;
      }
      if (!this.idleWarned && now >= baseActivity + (IDLE_CLOSE_MS - IDLE_WARN_BEFORE_MS)) {
        this.idleWarned = true;
        this.room.idleCloseAtMs = baseActivity + IDLE_CLOSE_MS;
        await this.addSystemChat("Idle warning: this room will close in 3 minutes unless someone chats or plays.");
        await this.persist();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        if (this.room.status !== "playing") return;
      }
    }

    // 1. Lobby loading transition finished -> launch match for everyone simultaneously!
    if (this.room.status === "lobby" && this.room.startingUntilMs && now >= this.room.startingUntilMs) {
      this.room.startingUntilMs = null;
      this.room.readyCheck = null;
      const started = await this.startMatch(now);
      if (started.ok) {
        await this.addSystemChat(`Game started (${this.room.mode.toUpperCase()})!`);
      } else {
        await this.addSystemChat(started.error ?? "Could not start game.");
      }
      await this.persist();
      await this.syncDirectory();
      await this.scheduleNextAlarm(now);
      this.broadcastState();
      return;
    }

    // 2. Lobby 20s ready check expired -> kick unready humans (including host!) and reassign host safely
    if (this.room.status === "lobby" && this.room.readyCheck && now >= this.room.readyCheck.deadlineMs) {
      const readySet = new Set(this.room.readyCheck.readyIds);
      const unready = this.room.seats.filter((s) => !s.isBot && !readySet.has(s.id));
      const wasHostId = this.room.hostId;
      this.originalHostId = this.room.readyCheck.originalHostId || this.originalHostId;
      this.room.readyCheck = null;

      if (unready.length > 0) {
        const unreadyIds = new Set(unready.map((s) => s.id));
        this.room.seats = this.room.seats.filter((s) => !unreadyIds.has(s.id));
        if (this.pendingSeatInvite?.replaceSeatId && unreadyIds.has(this.pendingSeatInvite.replaceSeatId)) {
          this.pendingSeatInvite = null;
        }
        const names = unready.map((s) => s.name).join(", ");
        await this.addSystemChat(`Kicked for not readying up: ${names}.`);

        const remainingHumans = this.room.seats.filter((s) => !s.isBot);
        const closedEmpty = remainingHumans.length === 0;
        let spectatorIdsToDisconnect: string[] = [];
        if (closedEmpty) {
          spectatorIdsToDisconnect = [
            ...new Set(
              this.ctx
                .getWebSockets()
                .map((sock) => (sock.deserializeAttachment() as SocketMeta | null)?.userId)
                .filter((id): id is string => Boolean(id) && !unreadyIds.has(id!)),
            ),
          ];
          this.room.seats = [];
          this.room.idleCloseAtMs = null;
          this.idleWarned = false;
          this.pendingSeatInvite = null;
          this.room.status = "ended";
        } else if (unreadyIds.has(wasHostId)) {
          this.room.hostId = remainingHumans[0]!.id;
          await this.addSystemChat(`${remainingHumans[0]!.name} is temporarily Host until the original host rejoins.`);
        }

        await this.persist();
        await this.syncDirectory();
        await this.scheduleNextAlarm(now);
        this.broadcastState();
        for (const u of unready) {
          this.disconnectUserSockets(
            u.id,
            4003,
            "You were kicked for not pressing Ready in time. You can rejoin with the room link.",
            "ready_timeout",
          );
        }
        for (const sid of spectatorIdsToDisconnect) {
          this.disconnectUserSockets(
            sid,
            4005,
            "This room closed because no seated players remained.",
            "room_closed",
          );
        }
        return;
      } else if (this.room.seats.length >= this.getMinPlayersForMode()) {
        this.room.startingUntilMs = now + 3400;
        await this.addSystemChat("Everyone is ready! Launching game…");
      }

      await this.persist();
      await this.syncDirectory();
      await this.scheduleNextAlarm(now);
      this.broadcastState();
      return;
    }

    if (!this.gameState || this.room.status !== "playing") return;

    const rng = await this.createTableEntropyRng(now, "alarm");
    const outcome = monopolyAdapter.onAlarm(this.gameState, now, rng);
    if (outcome.events.length > 0) {
      this.serverSeq += 1;
      this.recordMatchEvents(outcome.events);
      if (monopolyAdapter.isGameOver(this.gameState)) {
        this.room.status = "ended";
        await this.maybeFinalizeStats(now);
        await this.syncDirectory();
      }
      await this.persist();
      this.broadcastState(outcome.events);
    }
    await this.scheduleNextAlarm(now);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.ensureLoaded();
    if (this.room) {
      this.broadcastState(undefined, ws);
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.ensureLoaded();
    try {
      ws.close(1011, "Connection error");
    } catch {
      // Already closed
    }
    if (this.room) {
      this.broadcastState(undefined, ws);
    }
  }
}

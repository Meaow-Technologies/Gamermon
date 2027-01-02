<script lang="ts">
  import type {
    GameEvent,
    GameState,
    PublicAuctionView,
    PublicSealedAuctionView,
  } from "@gamermon/monopoly-engine";
  import type {
    ChatMessage,
    CustomRulesInput,
    MatchEndReport,
    RoomState,
    ServerRoomMessage,
  } from "@gamermon/shared";
  import CustomRulesFields from "../components/CustomRulesFields.svelte";
  import CustomSelect from "../components/CustomSelect.svelte";
  import Navbar from "../components/Navbar.svelte";
  import PlayerPreviewModal from "../components/PlayerPreviewModal.svelte";
  import MonopolyTable from "../games/monopoly/MonopolyTable.svelte";
  import { SEAT_TOKENS, getSeatToken } from "../games/monopoly/art/tokens.js";
  import { auth, openAuthModal, startDiscordLogin } from "../lib/auth.svelte.js";
  import { clearActiveRoom, setActiveRoom } from "../lib/activeRoom.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import { ManagedSocket } from "../lib/wsClient.svelte.js";

  interface ProjectedView {
    state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard" | "mobiusTelemetry">;
    currentPlayerId: string;
    salaryActive: boolean;
    elapsedActiveMs: number;
    turnDeadlineMs: number | null;
    lastRevealedCard: { cardId: string; title: string; description: string; drawnByPlayerId: string | null } | null;
    auctionView: PublicAuctionView | null;
    sealedAuctionView: PublicSealedAuctionView | null;
    eligibility: {
      upgradablePositions: number[];
      mortgageablePositions: number[];
      unmortgageablePositions: number[];
      sellablePositions: number[];
    };
  }

  interface FriendSummary {
    id: string;
    handle: string;
    avatarUrl: string | null;
  }

  const LOADING_LINES = [
    "Starting the game…",
    "Acquiring companies…",
    "Shuffling the Mystery deck…",
    "Polishing mythological masks…",
    "Calibrating the economy AI…",
    "Setting up the board…",
  ];

  let { code }: { code: string } = $props();

  let room = $state<RoomState | null>(null);
  let viewerId = $state<string>("");
  let isSpectator = $state(false);
  let chat = $state<ChatMessage[]>([]);
  let events = $state<GameEvent[]>([]);
  let view = $state<ProjectedView | null>(null);
  let matchReport = $state<MatchEndReport | null>(null);
  let wsStatus = $state<"connecting" | "open" | "closed">("connecting");
  let errorMsg = $state<string | null>(null);
  let copied = $state(false);
  let copiedCode = $state(false);
  let chatInput = $state("");
  let lobbyChatEl = $state<HTMLDivElement | null>(null);
  let mobileSpectatorsOpen = $state(false);
  let swapTargetSpec = $state<{ id: string; name: string } | null>(null);
  let botDiff = $state<"easy" | "normal" | "hard">("normal");
  let clientSeq = 1;
  let clockOffsetMs = $state(0);

  // Post-creation Setup modal
  let setupOpen = $state(false);
  let setupMode = $state<"classic" | "speed" | "showdown" | "team2v2" | "mobius" | "custom">("classic");
  let setupEdition = $state<"modern" | "vintage" | "mythology" | "xianxia">("modern");
  let setupMaxPlayers = $state(4);
  let lastSetupMode = $state<typeof setupMode>("classic");
  $effect(() => {
    if (setupMode !== lastSetupMode) {
      if (setupMode === "mobius") {
        if (setupMaxPlayers < 4) setupMaxPlayers = 6;
        if (setupRentTax === "soft") setupRentTax = "off";
      } else if (lastSetupMode === "mobius") {
        if (setupMaxPlayers > 5) setupMaxPlayers = 5;
        if (setupRentTax === "off") setupRentTax = "soft";
      }
      lastSetupMode = setupMode;
    }
  });
  let setupRentTax = $state<"soft" | "off" | "harsh">("soft");
  let setupReroll = $state(true);
  let setupSetBonus = $state(true);
  let setupLogic1 = $state(true);
  let setupAdvancedOpen = $state(false);
  let setupCustomRules = $state<CustomRulesInput>({
    baseMode: "classic",
    startingCash: 15000,
    turnTimerSeconds: 75,
    salaryStopMinutes: 46,
    mortgageDurationRounds: 7,
    buildingSellBackRatio: 1,
    buildEvenly: true,
    oneBuildPerGroupPerTurn: true,
    speedDieEnabled: false,
    speedDieJoinRound: 8,
    auctionOwnMortgage: false,
    auctionExcludeDecliner: true,
    auctionAllowCustomBid: true,
    fieldDestructionCard: false,
  });

  const setupAdvancedSummary = $derived(
    [
      setupReroll ? "Reroll On" : "Reroll Off",
      setupSetBonus ? "Set +1" : "No Set Bonus",
      setupLogic1 ? "Logic 1" : "Full Set",
      setupRentTax === "off" ? "Tax Off" : setupRentTax === "harsh" ? "Tax Harsh" : "Tax Soft",
    ].join(" · "),
  );

  // Invite Friends modal
  let inviteOpen = $state(false);
  let inviteLoading = $state(false);
  let inviteRequiresAccount = $state(false);
  let inviteFriends = $state<FriendSummary[]>([]);
  let invitedIds = $state<Record<string, boolean>>({});
  let inviteError = $state<string | null>(null);

  // Kicked / Banned / Idle-closed / Host-closed notice
  let removedNotice = $state<{
    kind: "kicked" | "banned" | "ready_timeout" | "idle_closed" | "room_closed";
    message: string;
  } | null>(null);
  let confirmCloseOpen = $state(false);
  let reconnectKey = $state(0);
  let connectSlow = $state(false);
  let wsDropBanner = $state(false);

  $effect(() => {
    if (room || !auth.user || removedNotice) {
      connectSlow = false;
      return;
    }
    const id = setTimeout(() => {
      connectSlow = true;
    }, 5_000);
    return () => clearTimeout(id);
  });

  $effect(() => {
    if (!room || wsStatus === "open" || removedNotice) {
      wsDropBanner = false;
      return;
    }
    const id = setTimeout(() => {
      wsDropBanner = true;
    }, 1_800);
    return () => clearTimeout(id);
  });

  // Player Profile Preview popup (delegated to shared PlayerPreviewModal)
  let previewTarget = $state<{ id: string; role: string; color: string; glyph: string } | null>(null);

  // Auto-scroll waiting room chat so new messages push older ones up cleanly
  $effect(() => {
    const count = chat.length;
    if (count >= 0 && lobbyChatEl) {
      queueMicrotask(() => {
        if (lobbyChatEl) lobbyChatEl.scrollTop = lobbyChatEl.scrollHeight;
      });
    }
  });

  // Live ticker for 20s Ready Check, 3.4s Starting Game loading bar, 5s live-update pause, and 3m Idle Warning countdown
  let lobbyNowMs = $state(Date.now());
  $effect(() => {
    const fast = Boolean(room?.readyCheck || room?.startingUntilMs || room?.updatingUntilMs);
    const warn = Boolean(room?.idleCloseAtMs);
    if (!fast && !warn) return;
    lobbyNowMs = Date.now() + clockOffsetMs;
    const id = setInterval(() => {
      lobbyNowMs = Date.now() + clockOffsetMs;
    }, fast ? 100 : 1000);
    return () => clearInterval(id);
  });

  const liveUpdateSecondsLeft = $derived.by(() => {
    const until = room?.updatingUntilMs;
    if (!until) return 0;
    return Math.max(0, Math.ceil((until - lobbyNowMs) / 1000));
  });

  function maybeAutoReloadForBuild(serverBuildId?: string): void {
    if (typeof window === "undefined" || !serverBuildId) return;
    const currentBuild = typeof __APP_BUILD_ID__ === "string" ? __APP_BUILD_ID__ : "dev";
    if (currentBuild === "dev" || serverBuildId === "dev" || currentBuild === serverBuildId) return;
    try {
      const key = `gm_reloaded_count_${serverBuildId}`;
      const attempts = Number(sessionStorage.getItem(key) ?? "0");
      if (attempts >= 2) return;
      sessionStorage.setItem(key, String(attempts + 1));
    } catch {
      // If sessionStorage is blocked, avoid risking a reload loop.
      return;
    }
    // Tear down active socket before reloading so the server marks the transition cleanly.
    socket?.destroy();
    socket = null;
    window.location.reload();
  }

  const idleCountdownLabel = $derived.by(() => {
    const closeAt = room?.idleCloseAtMs;
    if (!closeAt) return null;
    const leftSec = Math.max(0, Math.ceil((closeAt - lobbyNowMs) / 1000));
    const m = Math.floor(leftSec / 60);
    const s = leftSec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  });

  const readyCheckView = $derived.by(() => {
    const rc = room?.readyCheck;
    if (!rc || !room || room.status !== "lobby") return null;
    const totalMs = Math.max(1000, rc.deadlineMs - rc.startedAtMs);
    const leftMs = Math.max(0, rc.deadlineMs - lobbyNowMs);
    const pct = Math.max(0, Math.min(1, leftMs / totalMs));
    const readySet = new Set(rc.readyIds);
    const rows = room.seats.map((s) => ({
      seat: s,
      ready: s.isBot || readySet.has(s.id),
      isHost: s.id === room!.hostId,
    }));
    const amReady = readySet.has(viewerId);
    const amSeatedHuman = room.seats.some((s) => s.id === viewerId && !s.isBot);
    return {
      leftSec: Math.ceil(leftMs / 1000),
      pct,
      rows,
      amReady,
      amSeatedHuman,
      readyCount: rows.filter((r) => r.ready).length,
      totalCount: rows.length,
    };
  });

  const startingView = $derived.by(() => {
    const target = room?.startingUntilMs;
    if (!target || !room || room.status !== "lobby") return null;
    const total = 3400;
    const leftMs = Math.max(0, target - lobbyNowMs);
    const progress = Math.max(0, Math.min(1, 1 - leftMs / total));
    const idx = Math.min(LOADING_LINES.length - 1, Math.floor(progress * LOADING_LINES.length));
    return {
      progress,
      pctLabel: Math.round(progress * 100),
      line: LOADING_LINES[idx]!,
    };
  });

  let socket: ManagedSocket<ServerRoomMessage> | null = null;
  const isHost = $derived(Boolean(room && viewerId && room.hostId === viewerId));
  const mySeat = $derived(room?.seats.find((s) => s.id === viewerId) ?? null);
  const myColorIndex = $derived(mySeat?.colorIndex ?? (room ? Math.max(0, room.seats.findIndex((s) => s.id === viewerId)) % 8 : 0));

  const seatRows = $derived(
    room ? room.seats.map((seat, idx) => ({ seat, tok: seatTokenFor(seat, idx) })) : [],
  );

  async function copyRoomCode(): Promise<void> {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      copiedCode = true;
      setTimeout(() => (copiedCode = false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  const colorSwatches = $derived(
    SEAT_TOKENS.map((tok) => ({
      tok,
      isMine: myColorIndex === tok.index,
      taken: colorTakenByOtherHuman(tok.index),
    })),
  );

  const emptySeatSlots = $derived.by(() => {
    if (!room) return [];
    const count = Math.max(0, room.maxPlayers - room.seats.length);
    return Array.from({ length: count }, (_, i) => i);
  });

  function seatTokenFor(seat: RoomState["seats"][number], idx: number) {
    return getSeatToken(seat.colorIndex ?? idx);
  }

  function colorTakenByOtherHuman(colorIdx: number): boolean {
    if (!room) return false;
    return room.seats.some((s) => s.id !== viewerId && !s.isBot && s.colorIndex === colorIdx);
  }

  $effect(() => {
    const _uid = auth.user?.id;
    const _rk = reconnectKey;
    const _code = code.toUpperCase();
    void _uid;
    void _rk;
    void _code;
    if (!auth.loaded) return;
    // Reset all room-local state when switching rooms or signing out.
    room = null;
    view = null;
    matchReport = null;
    events = [];
    chat = [];
    viewerId = "";
    isSpectator = false;
    errorMsg = null;
    removedNotice = null;
    setupOpen = false;
    inviteOpen = false;
    inviteError = null;
    invitedIds = {};
    inviteFriends = [];
    confirmCloseOpen = false;
    swapTargetSpec = null;
    previewTarget = null;
    mobileSpectatorsOpen = false;
    copied = false;
    copiedCode = false;
    chatInput = "";
    if (!auth.user) {
      clearActiveRoom();
      openAuthModal(`Pick a nickname or log in with Discord to enter room #${_code}.`);
      return;
    }

    socket = new ManagedSocket<ServerRoomMessage>({
      path: `/ws/room/${code.toUpperCase()}`,
      onStatus: (s) => (wsStatus = s),
      onClose: (event) => {
        if (
          event.code === 4001 ||
          event.code === 4002 ||
          event.code === 4003 ||
          event.code === 4004 ||
          event.code === 4005
        ) {
          clearActiveRoom();
          if (!removedNotice) {
            removedNotice = {
              kind:
                event.code === 4005
                  ? "room_closed"
                  : event.code === 4004
                    ? "idle_closed"
                    : event.code === 4002
                      ? "banned"
                      : event.code === 4003
                        ? "ready_timeout"
                        : "kicked",
              message:
                event.reason ||
                (event.code === 4005
                  ? "This room was closed by the host."
                  : event.code === 4004
                    ? "This room was closed after 15 minutes of inactivity."
                    : event.code === 4002
                      ? "You were banned from this room."
                      : event.code === 4003
                        ? "You were kicked for not readying up in time."
                        : "You were kicked from this room."),
            };
          }
          return false;
        }
        return true;
      },
      onMessage: (msg) => {
        if (socket) clockOffsetMs = socket.clockOffsetMs;
        if (msg.type === "snapshot") {
          maybeAutoReloadForBuild(msg.buildId);
          room = msg.room;
          setActiveRoom(msg.room.code, msg.room.status);
          viewerId = msg.viewerId;
          isSpectator = msg.isSpectator;
          view = (msg.view as ProjectedView | null) ?? null;
          matchReport = msg.matchReport ?? null;
          events = ((msg.events as GameEvent[] | undefined) ?? []).slice(-120);
          chat = msg.chat;
          errorMsg = null;
        } else if (msg.type === "events") {
          maybeAutoReloadForBuild(msg.buildId);
          room = msg.room;
          setActiveRoom(msg.room.code, msg.room.status);
          view = (msg.view as ProjectedView | null) ?? null;
          if (msg.matchReport !== undefined) matchReport = msg.matchReport;
          events = [...events, ...(msg.events as GameEvent[])].slice(-120);
        } else if (msg.type === "chat_message") {
          chat = [...chat.slice(-79), msg.message];
        } else if (msg.type === "error") {
          if (
            msg.code === "kicked" ||
            msg.code === "banned" ||
            msg.code === "ready_timeout" ||
            msg.code === "idle_closed" ||
            msg.code === "room_closed"
          ) {
            clearActiveRoom();
            removedNotice = { kind: msg.code, message: msg.message };
          } else {
            errorMsg = msg.message;
          }
        }
      },
    });
    socket.connect();
    return () => {
      socket?.destroy();
      socket = null;
    };
  });

  function sendLobby(action: Record<string, unknown>): void {
    errorMsg = null;
    if (action.kind === "leave_room") clearActiveRoom();
    socket?.send({ type: "lobby_action", action });
  }

  function sendAction(action: Record<string, unknown>): void {
    errorMsg = null;
    socket?.send({ type: "game_action", clientSeq: clientSeq++, action });
  }

  function sendSandbox(command: Record<string, unknown>): void {
    errorMsg = null;
    socket?.send({ type: "sandbox_action", command });
  }

  function sendChatText(text: string): void {
    socket?.send({ type: "chat", text });
  }

  function sendChat(e: SubmitEvent): void {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    sendChatText(text);
    chatInput = "";
  }

  function leaveRoom(): void {
    sendLobby({ kind: "leave_room" });
    navigate("/games/monopoly");
  }

  function openSetupModal(): void {
    if (!room) return;
    lastSetupMode = room.mode;
    setupMode = room.mode;
    setupEdition = room.boardEdition ?? "modern";
    setupMaxPlayers = room.maxPlayers;
    setupRentTax = room.rentTaxMode;
    setupReroll = room.rerollChargesEnabled;
    setupSetBonus = room.setCompletionBonusEnabled;
    setupLogic1 = !room.requireFullSetToBuild;
    setupAdvancedOpen = false;
    setupCustomRules = {
      baseMode: "classic",
      startingCash: 15000,
      turnTimerSeconds: 75,
      salaryStopMinutes: 46,
      mortgageDurationRounds: 7,
      buildingSellBackRatio: 1,
      buildEvenly: true,
      oneBuildPerGroupPerTurn: true,
      speedDieEnabled: false,
      speedDieJoinRound: 8,
      auctionOwnMortgage: false,
      auctionExcludeDecliner: true,
      auctionAllowCustomBid: true,
      fieldDestructionCard: false,
      ...(room.customRules ?? {}),
    };
    setupOpen = true;
  }

  function saveSetup(): void {
    sendLobby({
      kind: "update_config",
      config: {
        mode: setupMode,
        boardEdition: setupEdition,
        maxPlayers:
          setupMode === "showdown"
            ? 3
            : setupMode === "team2v2"
              ? 4
              : setupMode === "mobius"
                ? Math.min(8, Math.max(4, setupMaxPlayers))
                : Math.min(5, Math.max(2, setupMaxPlayers)),
        rentTaxMode: setupRentTax,
        rerollChargesEnabled: setupReroll,
        setCompletionBonusEnabled: setupSetBonus,
        requireFullSetToBuild: !setupLogic1,
        ...(setupMode === "custom" ? { customRules: setupCustomRules } : {}),
      },
    });
    setupOpen = false;
  }

  async function openInviteModal(): Promise<void> {
    inviteOpen = true;
    inviteLoading = true;
    inviteError = null;
    try {
      const res = await fetch("/api/friends");
      if (!res.ok) {
        inviteError = "Could not load friends.";
        return;
      }
      const data = (await res.json()) as {
        requiresAccount?: boolean;
        friends?: FriendSummary[];
      };
      inviteRequiresAccount = Boolean(data.requiresAccount);
      inviteFriends = data.friends ?? [];
    } catch {
      inviteError = "Network error loading friends.";
    } finally {
      inviteLoading = false;
    }
  }

  let invitingId = $state<string | null>(null);
  async function inviteFriend(toPlayerId: string): Promise<void> {
    if (invitingId === toPlayerId) return;
    invitingId = toPlayerId;
    inviteError = null;
    try {
      const res = await fetch("/api/friends/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ toPlayerId, roomCode: code.toUpperCase() }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        inviteError = d.error ?? "Could not send invite.";
        return;
      }
      invitedIds = { ...invitedIds, [toPlayerId]: true };
    } catch {
      inviteError = "Network error while sending invite.";
    } finally {
      invitingId = null;
    }
  }

  function openPlayerPreview(
    seat: RoomState["seats"][number],
    color: string,
    glyph: string,
    role?: "Host" | "Player" | "Spectator",
  ): void {
    if (seat.isBot) return;
    previewTarget = {
      id: seat.id,
      role: role ?? (seat.id === room?.hostId ? "Host" : "Player"),
      color,
      glyph,
    };
  }

  async function copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }
</script>

{#if errorMsg}
  <div class="mx-auto w-full max-w-4xl shrink-0 px-4 pt-2">
    <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-3 py-1.5 text-xs font-bold text-loss">
      <span>{errorMsg}</span>
      <button type="button" class="font-bold" onclick={() => (errorMsg = null)}>✕</button>
    </div>
  </div>
{/if}

{#if removedNotice}
  <div class="flex h-full min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-16">
    <div class="retro-shadow w-full max-w-md space-y-4 rounded-[var(--radius-card)] border-2 border-loss bg-paper p-6 text-center text-paper-ink">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-loss">
        {removedNotice.kind === "room_closed"
          ? "Room Closed by Host"
          : removedNotice.kind === "idle_closed"
            ? "Room Closed (Idle)"
            : removedNotice.kind === "banned"
              ? "Banned from Room"
              : removedNotice.kind === "ready_timeout"
                ? "Not Ready in Time"
                : "Kicked from Room"}
      </div>
      <h1 class="font-display text-2xl font-bold">#{code.toUpperCase()}</h1>
      <p class="text-sm opacity-85">{removedNotice.message}</p>
      <div class="flex flex-wrap justify-center gap-2 pt-1">
        {#if removedNotice.kind !== "banned" && removedNotice.kind !== "idle_closed" && removedNotice.kind !== "room_closed"}
          <button
            type="button"
            class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-4 text-xs font-bold text-white"
            onclick={() => {
              removedNotice = null;
              reconnectKey += 1;
            }}
          >
            Rejoin Room
          </button>
        {/if}
        <button
          type="button"
          class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-xs font-bold text-paper"
          onclick={() => navigate("/games/monopoly")}
        >
          Back to Lobby
        </button>
      </div>
    </div>
  </div>
{:else if room && (room.status === "playing" || room.status === "ended") && view}
  {#if wsDropBanner && liveUpdateSecondsLeft === 0}
    <div
      class="fixed left-1/2 top-2 z-[75] flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-amber-500 bg-amber-100 px-3 py-1 text-[11px] font-bold text-paper-ink shadow-lg"
      role="status"
    >
      <span class="h-2 w-2 rounded-full bg-amber-600 animate-pulse" aria-hidden="true"></span>
      <span>Reconnecting…</span>
      <button
        type="button"
        class="rounded border border-paper-ink bg-paper-ink px-2 py-0.5 font-mono text-[10px] font-bold text-paper"
        onclick={() => socket?.reconnectNow()}
      >
        Retry
      </button>
    </div>
  {/if}
  {#if liveUpdateSecondsLeft > 0}
    <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4">
      <div class="retro-shadow w-full max-w-sm space-y-2 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-center text-paper-ink">
        <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-amber-700">
          Applying Live Update
        </div>
        <h2 class="font-display text-xl font-bold">Syncing Game…</h2>
        <p class="text-xs opacity-80">
          New update deployed — timers are frozen for a moment so everyone stays in sync.
        </p>
        <div class="font-mono text-2xl font-black tabular-nums text-paper-ink">
          {liveUpdateSecondsLeft}s
        </div>
      </div>
    </div>
  {/if}
  <MonopolyTable
    {room}
    projected={view}
    {matchReport}
    {events}
    {chat}
    {viewerId}
    {isSpectator}
    {clockOffsetMs}
    onAction={sendAction}
    onLobbyAction={sendLobby}
    onSandboxAction={sendSandbox}
    onSendChat={sendChatText}
  />
{:else}
  <div class="flex h-full min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-canvas text-foreground">
    <Navbar />

    <div class="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {#if !room}
        <div class="retro-shadow space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-10 text-center text-paper-ink">
          <div class="font-mono text-[10px] font-bold uppercase tracking-widest opacity-65">Room #{code.toUpperCase()}</div>
          <p class="font-display text-lg font-bold">
            {auth.user ? `Connecting to room #${code.toUpperCase()}…` : "Sign in above to enter the room."}
          </p>
          {#if auth.user && connectSlow}
            <p class="text-xs opacity-75">
              Taking longer than usual — the server may have just updated.
            </p>
            <div class="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-xs font-bold text-paper"
                onclick={() => {
                  connectSlow = false;
                  socket?.reconnectNow();
                }}
              >
                Retry Connection
              </button>
              <button
                type="button"
                class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-4 text-xs font-bold text-paper-ink"
                onclick={() => window.location.reload()}
              >
                Reload Page
              </button>
            </div>
          {/if}
        </div>
      {:else}
        <!-- Rich Editorial Room Header Band (matches homepage design language!) -->
        <section class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
          <div class="flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-widest">
                <span class="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white/80 px-2.5 py-0.5 text-paper-ink">
                  <span class="h-2 w-2 rounded-full {wsStatus === 'open' ? 'bg-gain' : 'bg-amber-500'}" title={wsStatus}></span>
                  <span>#{room.code}</span>
                </span>
                <span class="rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-paper-rule/25 px-2 py-0.5">
                  {room.isPrivate ? "Private" : "Open"}
                </span>
                <span class="rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-paper-rule/25 px-2 py-0.5">
                  {room.mode}
                </span>
                {#if room.isDevSandbox}
                  <span class="rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-2 py-0.5 text-loss">
                    Sandbox
                  </span>
                {/if}
              </div>

              <h1 class="font-display text-2xl font-bold leading-tight sm:text-3xl">
                Monopoly Waiting Room
              </h1>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <div class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-white/85 px-3 py-1.5 text-center font-mono">
                <div class="text-[9px] font-bold uppercase tracking-widest text-paper-ink/60">Seats</div>
                <div class="text-sm font-black tabular-nums">{room.seats.length}/{room.maxPlayers}</div>
              </div>
              <div class="rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-paper-rule/25 px-3 py-1.5 text-center font-mono">
                <div class="text-[9px] font-bold uppercase tracking-widest text-paper-ink/60">Watching</div>
                <div class="text-sm font-black tabular-nums">{room.spectators?.length ?? room.spectatorCount}</div>
              </div>
            </div>
          </div>

          <!-- Active Table Rule Chips -->
          <div class="flex flex-wrap items-center gap-2 border-t border-paper-rule bg-paper-rule/20 px-4 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-paper-ink/80 sm:px-5">
            {#if room.mode !== "mobius"}
              <span class="rounded-[var(--radius-control)] border border-paper-ink/40 bg-white px-2 py-0.5 text-paper-ink">
                Board: {room.boardEdition ?? "modern"}
              </span>
            {/if}
            <span class="rounded-[var(--radius-control)] border border-paper-ink/30 bg-white/75 px-2 py-0.5">
              {room.requireFullSetToBuild ? "Full-Set Build" : "Logic 1 Build"}
            </span>
            <span class="rounded-[var(--radius-control)] border border-paper-ink/30 bg-white/75 px-2 py-0.5">
              {room.setCompletionBonusEnabled ? "+1 Set Bonus: On" : "+1 Set Bonus: Off"}
            </span>
            <span class="rounded-[var(--radius-control)] border border-paper-ink/30 bg-white/75 px-2 py-0.5">
              {room.rerollChargesEnabled ? "⚡ Reroll: On" : "⚡ Reroll: Off"}
            </span>
            <span class="rounded-[var(--radius-control)] border border-paper-ink/30 bg-white/75 px-2 py-0.5">
              Rent Tax: {room.rentTaxMode}
            </span>
            <span class="rounded-[var(--radius-control)] border border-paper-ink/30 bg-white/75 px-2 py-0.5">
              Anonymous Auctions
            </span>
          </div>
        </section>

        <div class="grid gap-5 lg:grid-cols-12">
          {#if idleCountdownLabel}
            <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-amber-500 bg-amber-100 px-4 py-2.5 text-paper-ink lg:col-span-12">
              <span class="text-xs font-bold">
                Idle warning: send a message or make a change to keep this room open.
              </span>
              <span class="shrink-0 rounded border border-paper-ink bg-paper-ink px-2 py-0.5 font-mono text-xs font-black tabular-nums text-amber-300">
                {idleCountdownLabel}
              </span>
            </div>
          {/if}
          <!-- MAIN WAITING ROOM CARD (Clean list layout inspired by your screenshot!) -->
          <section class="lg:col-span-8">
            <div class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
              <!-- Top header bar -->
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-t-[calc(var(--radius-card)-2px)] border-b-2 border-paper-ink bg-paper px-4 py-3">
                <div>
                  <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">Lobby Roster</div>
                  <h2 class="font-display text-lg font-bold leading-tight">Seated Players</h2>
                </div>

                <div class="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-paper-ink/70">
                  <span class="hidden sm:inline">Waiting for players…</span>
                  <span class="text-paper-ink">{room.seats.length}/{room.maxPlayers}</span>
                  <span class="h-2 w-2 rounded-full {wsStatus === 'open' ? 'bg-gain' : 'bg-amber-500'}" title={wsStatus}></span>
                </div>
              </div>

            <!-- Clean stacked Player List (NOT a grid!) -->
            <div class="space-y-2 p-4">
              {#each seatRows as { seat, tok } (seat.id)}
                <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/70 px-3 py-2.5 transition-colors hover:border-paper-ink/60">
                  <button
                    type="button"
                    disabled={seat.isBot}
                    class="flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity {seat.isBot ? 'cursor-default' : 'cursor-pointer hover:opacity-85'}"
                    onclick={() => openPlayerPreview(seat, tok.color, tok.glyph)}
                  >
                    <!-- Color-framed large square avatar / token badge -->
                    <div
                      class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 text-lg font-black shadow-sm"
                      style="border-color: {tok.color}; background: color-mix(in srgb, {tok.color} 18%, #fff); color: {tok.color};"
                    >
                      {#if seat.avatarUrl}
                        <img src={seat.avatarUrl} alt={seat.name} class="h-full w-full rounded-[2px] object-cover" />
                      {:else}
                        {tok.glyph}
                      {/if}
                    </div>

                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="h-2.5 w-2.5 shrink-0 rounded-[3px]" style="background: {tok.color};"></span>
                        <span class="truncate text-sm font-extrabold text-paper-ink {seat.isBot ? '' : 'underline-offset-2 hover:underline'}">{seat.name}</span>
                        {#if seat.id === viewerId}
                          <span class="rounded border border-paper-ink/25 bg-paper px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-paper-ink/70">You</span>
                        {/if}
                        {#if seat.isBot}
                          <span class="rounded border border-paper-ink/35 bg-paper-rule/25 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-paper-ink/70">Bot</span>
                        {/if}
                      </div>
                      <div class="mt-0.5 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-paper-ink/60">
                        {#if seat.id === room.hostId}
                          <span class="text-amber-700">Host</span>
                        {:else}
                          <span>{seat.connected ? "Ready" : "Reconnecting…"}</span>
                        {/if}
                      </div>
                    </div>
                  </button>

                  {#if isHost && seat.isBot}
                    <button
                      type="button"
                      class="min-h-8 shrink-0 rounded-[var(--radius-control)] border border-loss/60 px-2.5 text-xs font-bold text-loss hover:bg-loss/10"
                      onclick={() => sendLobby({ kind: "remove_bot", seatId: seat.id })}
                    >
                      Remove
                    </button>
                  {:else if isHost && !seat.isBot && seat.id !== viewerId && seat.id !== room.hostId}
                    <div class="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        class="min-h-8 rounded-[var(--radius-control)] border border-amber-700/60 bg-amber-100 px-2.5 text-xs font-bold text-amber-900 hover:bg-amber-200"
                        title="Kick player (can rejoin)"
                        onclick={() => sendLobby({ kind: "kick_player", seatId: seat.id })}
                      >
                        Kick
                      </button>
                      <button
                        type="button"
                        class="min-h-8 rounded-[var(--radius-control)] border border-loss/70 bg-loss/10 px-2.5 text-xs font-bold text-loss hover:bg-loss/20"
                        title="Ban player (cannot rejoin)"
                        onclick={() => sendLobby({ kind: "ban_player", seatId: seat.id })}
                      >
                        Ban
                      </button>
                    </div>
                  {/if}
                </div>
              {/each}

              <!-- Empty dashed "+ Add player" / "Take seat" list slots -->
              {#each emptySeatSlots as slotIdx (slotIdx)}
                <button
                  type="button"
                  disabled={!isHost && !isSpectator}
                  class="flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border-2 border-dashed bg-transparent px-3 py-2 text-xs font-bold transition-colors {isSpectator
                    ? 'border-gain/60 text-gain hover:border-gain hover:bg-gain/10'
                    : isHost
                      ? 'border-paper-ink/25 text-paper-ink/60 hover:border-paper-ink hover:bg-white/60 hover:text-paper-ink'
                      : 'cursor-default border-paper-ink/25 text-paper-ink/60 opacity-60'}"
                  onclick={() => {
                    if (isSpectator) sendLobby({ kind: "take_seat" });
                    else if (isHost) openInviteModal();
                  }}
                >
                  <span class="text-lg leading-none">+</span>
                  <span>
                    {isSpectator
                      ? "Take this open seat"
                      : isHost
                        ? "Add player or invite friend"
                        : "Open seat"}
                  </span>
                </button>
              {/each}
            </div>

            <!-- "Your colour:" Swatch Picker -->
            {#if mySeat && !isSpectator}
              <div class="flex flex-wrap items-center justify-center gap-3 border-t border-paper-rule px-4 py-3">
                <span class="font-mono text-[10.5px] font-bold uppercase tracking-wider text-paper-ink/65">Your colour:</span>
                <div class="flex flex-wrap items-center justify-center gap-2">
                  {#each colorSwatches as { tok, isMine, taken } (tok.index)}
                    <button
                      type="button"
                      disabled={taken}
                      aria-label={`Pick colour ${tok.index + 1}`}
                      class="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border-2 transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 {isMine
                        ? 'scale-105 border-paper-ink ring-2 ring-paper-ink/40'
                        : 'border-paper-ink/20 hover:scale-105'}"
                      style="background: {tok.color}; color: {tok.ink};"
                      onclick={() => sendLobby({ kind: "pick_color", colorIndex: tok.index })}
                    >
                      {#if isMine}
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      {/if}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <!-- Host & Player Action Toolbar -->
            <div class="space-y-3 rounded-b-[calc(var(--radius-card)-2px)] border-t-2 border-paper-rule bg-paper-rule/20 p-4">
              <div class="flex flex-wrap items-center gap-2">
                {#if isHost}
                  <!-- Joined [Difficulty ⌄ | Add Bot] button matching screenshot -->
                  <div class="flex items-stretch">
                    <CustomSelect
                      label="Bot difficulty"
                      compact
                      bind:value={botDiff}
                      options={[
                        { value: "easy", label: "Easy" },
                        { value: "normal", label: "Normal" },
                        { value: "hard", label: "Hard" },
                      ]}
                    />
                    <button
                      type="button"
                      disabled={room.seats.length >= room.maxPlayers}
                      class="ml-1 min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold text-paper-ink hover:bg-paper-rule/25 disabled:opacity-40"
                      onclick={() => sendLobby({ kind: "add_bot", difficulty: botDiff })}
                    >
                      + Add Bot
                    </button>
                  </div>

                  <button
                    type="button"
                    class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
                    onclick={openInviteModal}
                  >
                    Invite Friends
                  </button>
                {/if}

                <button
                  type="button"
                  class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
                  onclick={copyInvite}
                >
                  {copied ? "Copied!" : "Copy link"}
                </button>

                {#if isHost && !room.isDevSandbox}
                  <button
                    type="button"
                    class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
                    onclick={() => sendLobby({ kind: "update_config", config: { isPrivate: !room!.isPrivate } })}
                  >
                    {room.isPrivate ? "Make open" : "Make private"}
                  </button>
                {/if}
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex flex-wrap gap-2">
                  {#if isHost}
                    <button
                      type="button"
                      class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
                      onclick={openSetupModal}
                    >
                      ↻ Change setup
                    </button>
                    <button
                      type="button"
                      class="min-h-10 rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-3.5 text-xs font-bold text-loss hover:bg-loss/20"
                      onclick={() => (confirmCloseOpen = true)}
                    >
                      Close Room
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="min-h-10 rounded-[var(--radius-control)] border-2 border-loss/70 bg-loss/5 px-3.5 text-xs font-bold text-loss hover:bg-loss/15"
                    onclick={leaveRoom}
                  >
                    ← Leave
                  </button>
                </div>

                {#if isHost}
                  <button
                    type="button"
                    class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-6 text-sm font-bold text-white shadow-sm hover:opacity-90 active:scale-[0.99] sm:w-auto"
                    onclick={() => sendLobby({ kind: "start_game" })}
                  >
                    Start Game →
                  </button>
                {:else}
                  <span class="font-mono text-[11px] font-bold text-paper-ink/65">Waiting for host to start…</span>
                {/if}
              </div>
            </div>
          </div>
        </section>

        <!-- ROOM CHAT + SPECTATORS -->
        <aside class="space-y-4 lg:col-span-4">
          <div class="retro-shadow flex h-80 max-h-80 flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink lg:h-[34rem] lg:max-h-[34rem]">
            <div class="shrink-0 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
              <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">Live Table</div>
              <div class="font-display text-base font-bold leading-tight">Room Chat</div>
            </div>
            <div bind:this={lobbyChatEl} class="min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 py-3 text-xs">
              {#if chat.length === 0}
                <div class="text-paper-ink/60">Say hi while waiting for players…</div>
              {:else}
                {#each chat as msg (msg.id)}
                  <div class="leading-snug {msg.system ? 'font-mono text-[10.5px] italic text-paper-ink/65' : ''}">
                    {#if !msg.system}
                      <span class="font-extrabold text-paper-ink">{msg.senderName}: </span>
                    {/if}
                    <span class="break-words">{msg.text}</span>
                  </div>
                {/each}
              {/if}
            </div>
            <form class="flex shrink-0 gap-2 border-t border-paper-rule bg-paper-rule/20 p-2.5" onsubmit={sendChat}>
              <input
                type="text"
                maxlength="300"
                placeholder="Type a message..."
                bind:value={chatInput}
                class="min-h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink/70 bg-white px-3 text-xs text-paper-ink placeholder:text-paper-ink/45"
              />
              <button
                type="submit"
                class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3.5 text-xs font-bold text-paper hover:opacity-90"
              >
                Send
              </button>
            </form>
          </div>

          <!-- Separate Spectators List (collapsed by default on mobile to save space; open on desktop) -->
          <div class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
            <div class="flex w-full items-center justify-between gap-2 border-b border-paper-rule bg-paper-rule/20 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-wider text-paper-ink/75">
              <div class="flex min-w-0 flex-1 items-center gap-2">
                <button
                  type="button"
                  class="text-left lg:pointer-events-none"
                  onclick={() => (mobileSpectatorsOpen = !mobileSpectatorsOpen)}
                >
                  <span>Spectators</span>
                </button>
                {#if room.status === "lobby" && mySeat && !isSpectator}
                  <button
                    type="button"
                    title="Move yourself to Spectators"
                    class="rounded border border-paper-ink/40 bg-white px-1.5 py-0.5 text-[9px] font-extrabold text-paper-ink hover:border-paper-ink hover:bg-paper-rule/25"
                    onclick={(e) => {
                      e.stopPropagation();
                      sendLobby({ kind: "become_spectator" });
                    }}
                  >
                    Switch
                  </button>
                {/if}
              </div>
              <button
                type="button"
                aria-label="Toggle spectators list"
                class="flex shrink-0 items-center gap-1.5 text-paper-ink lg:pointer-events-none"
                onclick={() => (mobileSpectatorsOpen = !mobileSpectatorsOpen)}
              >
                <span>{room.spectators?.length ?? room.spectatorCount}</span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  class="transition-transform lg:hidden {mobileSpectatorsOpen ? 'rotate-180' : ''}"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </div>
            <div class="max-h-44 space-y-1.5 overflow-y-auto px-3.5 py-2.5 {mobileSpectatorsOpen ? 'block' : 'hidden'} lg:block">
              {#if !room.spectators || room.spectators.length === 0}
                <div class="text-xs text-paper-ink/60">No spectators watching right now.</div>
              {:else}
                {#each room.spectators as spec (spec.id)}
                  <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/75 px-2.5 py-1.5">
                    <button
                      type="button"
                      class="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold text-paper-ink transition-opacity hover:opacity-85"
                      onclick={() =>
                        openPlayerPreview(
                          {
                            id: spec.id,
                            name: spec.name,
                            isBot: false,
                            botDifficulty: null,
                            connected: true,
                            avatarUrl: spec.avatarUrl,
                          },
                          "#64748b",
                          spec.name.slice(0, 1).toUpperCase(),
                          "Spectator",
                        )}
                    >
                      <span class="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-paper-ink/40 bg-paper text-[10px] font-bold">
                        {#if spec.avatarUrl}
                          <img src={spec.avatarUrl} alt={spec.name} class="h-full w-full object-cover" />
                        {:else}
                          {spec.name.slice(0, 1).toUpperCase()}
                        {/if}
                      </span>
                      <span class="truncate">{spec.name}</span>
                      {#if spec.id === viewerId}
                        <span class="ml-1 rounded border border-paper-ink/25 bg-paper px-1 py-0.5 font-mono text-[9px] uppercase text-paper-ink/70">You</span>
                      {/if}
                    </button>
                    {#if isHost && room.status === "lobby"}
                      <div class="flex shrink-0 items-center gap-1">
                        {#if room.seats.length < room.maxPlayers}
                          <button
                            type="button"
                            class="min-h-7 rounded-[var(--radius-control)] border border-gain/70 bg-gain/10 px-2 font-mono text-[10px] font-bold text-gain hover:bg-gain/20"
                            title="Invite spectator to take an open seat"
                            onclick={() => sendLobby({ kind: "invite_spectator", spectatorId: spec.id })}
                          >
                            Seat
                          </button>
                        {/if}
                        {#if room.seats.some((s) => s.id !== room!.hostId)}
                          <button
                            type="button"
                            class="min-h-7 rounded-[var(--radius-control)] border border-paper-ink/50 bg-white px-2 font-mono text-[10px] font-bold text-paper-ink hover:border-paper-ink hover:bg-paper-rule/25"
                            title="Swap spectator with a seated player or bot"
                            onclick={() => (swapTargetSpec = { id: spec.id, name: spec.name })}
                          >
                            Swap
                          </button>
                        {/if}
                      </div>
                    {/if}
                  </div>
                {/each}
              {/if}
            </div>
          </div>
        </aside>
        </div>

        <!-- Invite Code & Pre-Game Quick Guide (lobby only) -->
        <section class="retro-shadow flex flex-col gap-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-4 text-paper-ink sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div class="space-y-1">
            <div class="font-mono text-[10px] font-bold uppercase tracking-widest text-paper-ink/60">Invite &amp; Ready Check</div>
            <h3 class="font-display text-base font-bold leading-snug sm:text-lg">
              Share code <span class="font-mono tracking-wider">#{room.code}</span> to fill seats or invite spectators
            </h3>
            <p class="text-xs text-paper-ink/75">
              When the host presses Start, everyone gets 20s to ready up. Tap any player's name to preview their profile or add them as a Discord friend.
            </p>
          </div>
          <div class="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 font-mono text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
              onclick={copyRoomCode}
            >
              {copiedCode ? "Code Copied!" : `Copy #${room.code}`}
            </button>
            <button
              type="button"
              class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3.5 text-xs font-bold text-paper hover:opacity-90"
              onclick={copyInvite}
            >
              {copied ? "Link Copied!" : "Copy Invite Link"}
            </button>
          </div>
        </section>
      {/if}
    </div>

    <footer class="border-t border-line px-4 py-6 text-center text-xs text-muted sm:px-6">
      <div class="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 sm:flex-row">
        <span>
          <a
            href="https://github.com/Meaow-Technologies/Gamermon"
            target="_blank"
            rel="noopener noreferrer"
            class="font-bold text-foreground underline-offset-2 hover:underline"
          >Gamermon</a> — Open source by Meaow Technologies (MIT)
        </span>
        <span class="opacity-80">Independent project · Open source</span>
      </div>
    </footer>
  </div>
{/if}

<!-- CLOSE / DISBAND ROOM CONFIRMATION MODAL -->
{#if confirmCloseOpen && room && isHost}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) confirmCloseOpen = false;
    }}
  >
    <div class="gm-card-enter retro-shadow w-full max-w-sm space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-center text-paper-ink">
      <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-loss">Host Control</div>
      <h2 class="font-display text-xl font-bold leading-tight">Close Room #{room.code}?</h2>
      <p class="text-xs leading-relaxed text-paper-ink/75">
        This disbands the room immediately, removes it from the lobby list, and disconnects all players and spectators.
      </p>
      <div class="flex gap-2">
        <button
          type="button"
          class="min-h-10 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-4 text-xs font-bold text-paper-ink hover:bg-paper-rule/25"
          onclick={() => (confirmCloseOpen = false)}
        >
          Cancel
        </button>
        <button
          type="button"
          class="min-h-10 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss px-4 text-xs font-bold text-white hover:opacity-90"
          onclick={() => {
            confirmCloseOpen = false;
            sendLobby({ kind: "close_room" });
          }}
        >
          Disband Room
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- CHANGE SETUP MODAL (host can edit rules/mode/seats AFTER room creation!) -->
{#if setupOpen && room}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) setupOpen = false;
    }}
  >
    <div class="gm-card-enter retro-shadow max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="flex items-center justify-between border-b border-paper-rule pb-2.5">
        <h2 class="font-display text-xl font-bold">Change Room Setup</h2>
        <button type="button" class="flex h-8 w-8 items-center justify-center rounded border border-paper-rule text-xs font-bold" onclick={() => (setupOpen = false)}>✕</button>
      </div>

      <div class="space-y-3 text-xs font-bold">
        <div class="space-y-1">
          <span>Mode</span>
          <CustomSelect
            label="Mode"
            fullWidth
            bind:value={setupMode}
            options={[
              { value: "classic", label: "Classic", sub: "2–5p · 75s turn clock" },
              { value: "speed", label: "Speed", sub: "2–5p · 45s + Speed Die" },
              { value: "showdown", label: "Showdown (3p)", sub: "Pre-dealt fast match" },
              { value: "team2v2", label: "Teams 2v2 (4p)", sub: "Alternating team play" },
              { value: "mobius", label: "Möbius Citadel (4–8p)", sub: "3-ring spiral · escalating dice" },
              { value: "custom", label: "Custom", sub: "Your custom rules" },
            ]}
          />
        </div>

        {#if setupMode !== "mobius"}
          <div class="space-y-1">
            <span>Board Theme</span>
            <CustomSelect
              label="Board Theme"
              fullWidth
              bind:value={setupEdition}
              options={[
                { value: "modern", label: "Modern", sub: "Real companies · sleek editorial" },
                { value: "vintage", label: "Vintage (90s)", sub: "Real companies · vibrant retro" },
                { value: "mythology", label: "Mythology", sub: "Olympus, Asgard, Styx & ancient lore" },
                { value: "xianxia", label: "Xianxia", sub: "Heavenly Court, sects & Eternal Dao" },
              ]}
            />
          </div>
        {/if}

        {#if setupMode !== "showdown" && setupMode !== "team2v2"}
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>Max Seats</span>
            <div class="flex flex-wrap gap-1.5">
              {#each setupMode === "mobius" ? [4, 5, 6, 7, 8] : [2, 3, 4, 5] as n}
                <button
                  type="button"
                  disabled={n < room.seats.length}
                  class="h-9 w-9 rounded border-2 font-mono text-xs font-bold disabled:opacity-35 {setupMaxPlayers === n ? 'border-paper-ink bg-paper-ink text-paper' : 'border-paper-rule bg-white'}"
                  onclick={() => (setupMaxPlayers = n)}
                >
                  {n}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if setupMode === "custom"}
          <CustomRulesFields bind:rules={setupCustomRules} compact />
        {/if}

        <div class="rounded-[var(--radius-control)] border border-paper-rule bg-white/45">
          <button
            type="button"
            aria-expanded={setupAdvancedOpen}
            class="flex min-h-10 w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold hover:bg-white/60"
            onclick={() => (setupAdvancedOpen = !setupAdvancedOpen)}
          >
            <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span class="font-mono text-[10.5px] font-extrabold uppercase tracking-wider">Advanced settings</span>
              <span class="truncate font-mono text-[9.5px] font-normal opacity-65">{setupAdvancedSummary}</span>
            </span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="shrink-0 transition-transform {setupAdvancedOpen ? 'rotate-180' : ''}"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {#if setupAdvancedOpen}
            <div class="space-y-2 border-t border-paper-rule p-2.5">
              <div class="flex items-center justify-between gap-2 px-0.5">
                <span>Rent Tax</span>
                <CustomSelect
                  label="Rent Tax"
                  align="right"
                  compact
                  bind:value={setupRentTax}
                  options={[
                    { value: "soft", label: "Soft (15%→50%)" },
                    { value: "off", label: "Off (0%)" },
                    { value: "harsh", label: "Harsh (50%→99%)" },
                  ]}
                />
              </div>

              <label class="flex min-h-9 items-center justify-between rounded border border-paper-rule bg-white/80 px-2.5">
                <span>Reroll Charges (⚡ max 1)</span>
                <input type="checkbox" bind:checked={setupReroll} class="h-4 w-4 accent-paper-ink" />
              </label>
              <label class="flex min-h-9 items-center justify-between rounded border border-paper-rule bg-white/80 px-2.5">
                <span>+1 Level Set Bonus</span>
                <input type="checkbox" bind:checked={setupSetBonus} class="h-4 w-4 accent-paper-ink" />
              </label>
              <label class="flex min-h-9 items-center justify-between rounded border border-paper-rule bg-white/80 px-2.5">
                <span>Logic 1 (No Set Needed)</span>
                <input type="checkbox" bind:checked={setupLogic1} class="h-4 w-4 accent-paper-ink" />
              </label>
            </div>
          {/if}
        </div>
      </div>

      <div class="flex justify-end gap-2 border-t border-paper-rule pt-3">
        <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white px-4 text-xs font-bold" onclick={() => (setupOpen = false)}>
          Cancel
        </button>
        <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-xs font-bold text-paper" onclick={saveSetup}>
          Save Setup
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- INVITE FRIENDS MODAL -->
{#if inviteOpen}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) inviteOpen = false;
    }}
  >
    <div class="gm-card-enter retro-shadow w-full max-w-sm space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="flex items-center justify-between border-b border-paper-rule pb-2">
        <h2 class="font-display text-lg font-bold">Invite Friends</h2>
        <button type="button" class="flex h-8 w-8 items-center justify-center rounded border border-paper-rule text-xs font-bold" onclick={() => (inviteOpen = false)}>✕</button>
      </div>

      {#if inviteError}
        <div class="rounded border border-loss bg-loss/10 px-2.5 py-1.5 text-xs font-bold text-loss">{inviteError}</div>
      {/if}

      {#if inviteLoading}
        <p class="py-4 text-center text-xs opacity-70">Loading friends…</p>
      {:else if inviteRequiresAccount}
        <div class="space-y-3 py-2 text-center text-xs">
          <p class="opacity-80">Friends require a Discord account. Connect Discord to send 1-click room invites, or share the link below.</p>
          <button type="button" class="min-h-10 w-full rounded border-2 border-paper-ink bg-[#5865F2] font-bold text-white" onclick={startDiscordLogin}>
            Connect Discord
          </button>
          <button type="button" class="min-h-10 w-full rounded border-2 border-paper-ink bg-white font-bold" onclick={copyInvite}>
            {copied ? "Copied!" : "Copy Invite Link"}
          </button>
        </div>
      {:else if inviteFriends.length === 0}
        <div class="space-y-3 py-2 text-center text-xs">
          <p class="opacity-80">You haven't added any friends yet.</p>
          <button
            type="button"
            class="min-h-10 w-full rounded border-2 border-paper-ink bg-paper-ink font-bold text-paper"
            onclick={() => {
              inviteOpen = false;
              navigate("/friends");
            }}
          >
            Go to Friends Page →
          </button>
        </div>
      {:else}
        <div class="max-h-60 space-y-2 overflow-y-auto">
          {#each inviteFriends as f (f.id)}
            <div class="flex items-center justify-between gap-2 rounded border border-paper-rule bg-white px-3 py-2">
              <span class="truncate text-xs font-bold">{f.handle}</span>
              <button
                type="button"
                disabled={invitedIds[f.id]}
                class="min-h-8 rounded border-2 border-paper-ink px-3 text-[11px] font-bold disabled:bg-gain/20 disabled:text-gain {invitedIds[f.id] ? 'border-gain' : 'bg-paper-ink text-paper'}"
                onclick={() => inviteFriend(f.id)}
              >
                {invitedIds[f.id] ? "Invited!" : "Invite"}
              </button>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- PLAYER PROFILE PREVIEW POPUP -->
{#if previewTarget}
  <PlayerPreviewModal
    playerId={previewTarget.id}
    role={previewTarget.role}
    color={previewTarget.color}
    glyph={previewTarget.glyph}
    onClose={() => (previewTarget = null)}
  />
{/if}

<!-- 20-SECOND READY CHECK POPUP -->
{#if readyCheckView}
  <div class="gm-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
    <div class="gm-card-enter retro-shadow w-full max-w-md space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="flex items-center justify-between gap-2 border-b-2 border-paper-rule pb-2.5">
        <div>
          <h2 class="font-display text-2xl font-bold leading-tight">Ready Check!</h2>
          <p class="text-[11px] opacity-75">Press Ready within 20s or you'll be kicked.</p>
        </div>
        <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-paper-ink bg-amber-300 font-mono text-lg font-black tabular-nums">
          {readyCheckView.leftSec}
        </div>
      </div>

      <!-- Smooth compositor-only countdown bar -->
      <div class="h-2.5 w-full overflow-hidden rounded-full border border-paper-ink/40 bg-white">
        <div
          class="h-full origin-left bg-gain will-change-transform"
          style="transform: scaleX({readyCheckView.pct});"
        ></div>
      </div>

      <div class="space-y-1.5">
        {#each readyCheckView.rows as row (row.seat.id)}
          <div class="flex items-center justify-between rounded-[var(--radius-control)] border px-3 py-2 text-xs font-bold {row.ready ? 'border-gain/60 bg-gain/10' : 'border-paper-rule bg-white/80'}">
            <span class="flex min-w-0 items-center gap-2">
              <span class="truncate">{row.seat.name}</span>
              {#if row.isHost}
                <span class="rounded bg-amber-300 px-1 py-0.5 font-mono text-[9px] uppercase">Host</span>
              {/if}
              {#if row.seat.isBot}
                <span class="rounded border border-paper-rule px-1 py-0.5 font-mono text-[9px] uppercase opacity-70">Bot</span>
              {/if}
            </span>
            <span class="font-mono text-[11px] {row.ready ? 'text-gain' : 'text-amber-700'}">
              {row.ready ? "✓ Ready" : "… Waiting"}
            </span>
          </div>
        {/each}
      </div>

      <div class="flex gap-2 pt-1">
        {#if readyCheckView.amSeatedHuman}
          <button
            type="button"
            disabled={readyCheckView.amReady}
            class="min-h-11 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink font-display text-base font-bold transition-colors {readyCheckView.amReady
              ? 'bg-gain/20 text-gain border-gain'
              : 'bg-gain text-white hover:opacity-95'}"
            onclick={() => sendLobby({ kind: "ready_confirm" })}
          >
            {readyCheckView.amReady ? `Ready ✓ (${readyCheckView.readyCount}/${readyCheckView.totalCount})` : "I'm Ready!"}
          </button>
        {/if}
        {#if isHost}
          <button
            type="button"
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white px-4 text-xs font-bold hover:border-paper-ink"
            onclick={() => sendLobby({ kind: "cancel_ready_check" })}
          >
            Cancel
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<!-- STARTING GAME LOADING BAR OVERLAY -->
{#if startingView}
  <div class="gm-backdrop-in fixed inset-0 z-[55] flex items-center justify-center bg-black/80 p-4">
    <div class="gm-card-enter retro-shadow w-full max-w-sm space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-center text-paper-ink">
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest text-gain">
        All Players Ready
      </div>
      <h2 class="font-display text-2xl font-bold leading-tight">{startingView.line}</h2>
      <div class="h-3.5 w-full overflow-hidden rounded-full border-2 border-paper-ink bg-white">
        <div
          class="h-full origin-left bg-paper-ink will-change-transform"
          style="transform: scaleX({startingView.progress});"
        ></div>
      </div>
      <div class="font-mono text-xs font-bold tabular-nums opacity-70">
        {startingView.pctLabel}%
      </div>
    </div>
  </div>
{/if}

<!-- HOST PICKER: Choose which seated player/bot to swap with a spectator -->
{#if swapTargetSpec && room && isHost && room.status === "lobby"}
  <div
    class="gm-backdrop-in fixed inset-0 z-[57] flex items-center justify-center bg-black/60 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) swapTargetSpec = null;
    }}
  >
    <div class="gm-card-enter retro-shadow w-full max-w-xs space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="flex items-center justify-between border-b border-paper-rule pb-2">
        <h2 class="font-display text-lg font-bold">Swap {swapTargetSpec.name}</h2>
        <button type="button" class="flex h-7 w-7 items-center justify-center rounded border border-paper-rule text-xs font-bold" onclick={() => (swapTargetSpec = null)}>✕</button>
      </div>
      <p class="text-[11px] opacity-80">
        Pick a player or bot to swap with. <strong>{swapTargetSpec.name}</strong> will get a consent popup first.
      </p>
      <div class="space-y-1.5">
        {#each room.seats.filter((s) => s.id !== room!.hostId) as seat (seat.id)}
          <button
            type="button"
            class="flex min-h-10 w-full items-center justify-between rounded-[var(--radius-control)] border-2 border-paper-rule bg-white px-3 text-xs font-bold hover:border-paper-ink"
            onclick={() => {
              const target = swapTargetSpec;
              swapTargetSpec = null;
              if (target) {
                sendLobby({ kind: "invite_spectator", spectatorId: target.id, replaceSeatId: seat.id });
              }
            }}
          >
            <span class="truncate">{seat.name}</span>
            <span class="font-mono text-[10px] uppercase opacity-65">{seat.isBot ? "Replace Bot" : "Swap Player"}</span>
          </button>
        {/each}
      </div>
    </div>
  </div>
{/if}

<!-- SPECTATOR-ONLY CONSENT POPUP (when host invites/swaps this spectator into a seat) -->
{#if room?.seatInvite && room.seatInvite.spectatorId === viewerId && room.status === "lobby"}
  <div class="gm-backdrop-in fixed inset-0 z-[58] flex items-center justify-center bg-black/65 p-4">
    <div class="gm-card-enter retro-shadow w-full max-w-sm space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-center text-paper-ink">
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest text-gain">
        {room.seatInvite.replaceSeatId ? "Seat Swap Request" : "Seat Invitation"}
      </div>
      <h2 class="font-display text-2xl font-bold leading-tight">
        {room.seatInvite.replaceSeatId ? "Swap Into Player Seat?" : "Join as a Player?"}
      </h2>
      <p class="text-xs leading-relaxed opacity-85">
        {#if room.seatInvite.replaceSeatId && room.seatInvite.replaceName}
          <strong>{room.seatInvite.invitedByName}</strong> wants to swap you with <strong>{room.seatInvite.replaceName}</strong> (they will move to Spectators) in room <strong>#{room.code}</strong>.
        {:else}
          <strong>{room.seatInvite.invitedByName}</strong> wants to move you from Spectators into an open player seat in room <strong>#{room.code}</strong>.
        {/if}
      </p>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-sm font-bold text-white"
          onclick={() => sendLobby({ kind: "respond_seat_invite", accept: true })}
        >
          {room.seatInvite.replaceSeatId ? "Accept & Swap" : "Accept & Play"}
        </button>
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white text-sm font-bold hover:border-paper-ink"
          onclick={() => sendLobby({ kind: "respond_seat_invite", accept: false })}
        >
          Stay Watching
        </button>
      </div>
    </div>
  </div>
{/if}

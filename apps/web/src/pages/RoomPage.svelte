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
  import MonopolyTable from "../games/monopoly/MonopolyTable.svelte";
  import { SEAT_TOKENS, getSeatToken } from "../games/monopoly/art/tokens.js";
  import { auth, openAuthModal, startDiscordLogin } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import { ManagedSocket } from "../lib/wsClient.svelte.js";

  interface ProjectedView {
    state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard">;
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

  interface PlayerPreview {
    id: string;
    handle: string;
    provider: "guest" | "discord";
    avatarUrl: string | null;
    globalXp: number;
    level: number;
    monopolyPlayed: number;
    monopolyWins: number;
    relation: "self" | "none" | "friend" | "incoming" | "outgoing" | "unavailable";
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
  let chatInput = $state("");
  let lobbyChatEl = $state<HTMLDivElement | null>(null);
  let mobileSpectatorsOpen = $state(false);
  let swapTargetSpec = $state<{ id: string; name: string } | null>(null);
  let botDiff = $state<"easy" | "normal" | "hard">("normal");
  let clientSeq = 1;
  let clockOffsetMs = $state(0);

  // Post-creation Setup modal
  let setupOpen = $state(false);
  let setupMode = $state<"classic" | "speed" | "showdown" | "team2v2" | "custom">("classic");
  let setupMaxPlayers = $state(4);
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

  // Kicked / Banned notice
  let removedNotice = $state<{ kind: "kicked" | "banned" | "ready_timeout"; message: string } | null>(null);
  let reconnectKey = $state(0);

  // Player Profile Preview popup
  let previewOpen = $state(false);
  let previewLoading = $state(false);
  let previewError = $state<string | null>(null);
  let previewData = $state<PlayerPreview | null>(null);
  let previewColor = $state("#6366f1");
  let previewGlyph = $state("?");
  let previewRole = $state("");
  let friendBusy = $state(false);

  // Auto-scroll waiting room chat so new messages push older ones up cleanly
  $effect(() => {
    const count = chat.length;
    if (count >= 0 && lobbyChatEl) {
      queueMicrotask(() => {
        if (lobbyChatEl) lobbyChatEl.scrollTop = lobbyChatEl.scrollHeight;
      });
    }
  });

  // Live ticker for 20s Ready Check & 3.4s Starting Game loading bar
  let lobbyNowMs = $state(Date.now());
  $effect(() => {
    const active = Boolean(room?.readyCheck || room?.startingUntilMs);
    if (!active) return;
    lobbyNowMs = Date.now() + clockOffsetMs;
    const id = setInterval(() => {
      lobbyNowMs = Date.now() + clockOffsetMs;
    }, 100);
    return () => clearInterval(id);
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
  const myColorIndex = $derived(mySeat?.colorIndex ?? (room ? Math.max(0, room.seats.findIndex((s) => s.id === viewerId)) % 5 : 0));

  const seatRows = $derived(
    room ? room.seats.map((seat, idx) => ({ seat, tok: seatTokenFor(seat, idx) })) : [],
  );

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
    void _uid;
    void _rk;
    if (!auth.loaded) return;
    if (!auth.user) {
      openAuthModal(`Pick a nickname or log in with Discord to enter room #${code}.`);
      return;
    }

    room = null;
    view = null;
    matchReport = null;
    events = [];
    chat = [];
    errorMsg = null;
    removedNotice = null;
    socket = new ManagedSocket<ServerRoomMessage>({
      path: `/ws/room/${code.toUpperCase()}`,
      onStatus: (s) => (wsStatus = s),
      onClose: (event) => {
        if (event.code === 4001 || event.code === 4002 || event.code === 4003) {
          if (!removedNotice) {
            removedNotice = {
              kind: event.code === 4002 ? "banned" : event.code === 4003 ? "ready_timeout" : "kicked",
              message:
                event.reason ||
                (event.code === 4002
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
          room = msg.room;
          viewerId = msg.viewerId;
          isSpectator = msg.isSpectator;
          view = (msg.view as ProjectedView | null) ?? null;
          matchReport = msg.matchReport ?? null;
          events = ((msg.events as GameEvent[] | undefined) ?? []).slice(-120);
          chat = msg.chat;
          errorMsg = null;
        } else if (msg.type === "events") {
          room = msg.room;
          view = (msg.view as ProjectedView | null) ?? null;
          if (msg.matchReport !== undefined) matchReport = msg.matchReport;
          events = [...events, ...(msg.events as GameEvent[])].slice(-120);
        } else if (msg.type === "chat_message") {
          chat = [...chat.slice(-79), msg.message];
        } else if (msg.type === "error") {
          if (msg.code === "kicked" || msg.code === "banned" || msg.code === "ready_timeout") {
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
    setupMode = room.mode;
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
        maxPlayers: setupMode === "showdown" ? 3 : setupMode === "team2v2" ? 4 : setupMaxPlayers,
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

  async function inviteFriend(toPlayerId: string): Promise<void> {
    inviteError = null;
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
  }

  async function openPlayerPreview(
    seat: RoomState["seats"][number],
    color: string,
    glyph: string,
    role?: "Host" | "Player" | "Spectator",
  ): Promise<void> {
    if (seat.isBot) return;
    previewOpen = true;
    previewLoading = true;
    previewError = null;
    previewData = null;
    previewColor = color;
    previewGlyph = glyph;
    previewRole = role ?? (seat.id === room?.hostId ? "Host" : "Player");
    try {
      const res = await fetch(`/api/players/${encodeURIComponent(seat.id)}/preview`);
      if (!res.ok) {
        previewError = "Could not load player profile.";
        return;
      }
      previewData = (await res.json()) as PlayerPreview;
    } catch {
      previewError = "Network error loading profile.";
    } finally {
      previewLoading = false;
    }
  }

  async function sendFriendRequestFromPreview(): Promise<void> {
    if (!previewData || friendBusy) return;
    friendBusy = true;
    previewError = null;
    try {
      if (previewData.relation === "incoming") {
        const res = await fetch("/api/friends/respond", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: previewData.id, accept: true }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => null)) as { error?: string } | null;
          previewError = d?.error ?? "Could not accept request.";
          return;
        }
        previewData = { ...previewData, relation: "friend" };
      } else if (previewData.relation === "none") {
        const res = await fetch("/api/friends/request", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ targetId: previewData.id }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => null)) as { error?: string } | null;
          previewError = d?.error ?? "Could not send request.";
          return;
        }
        const d = (await res.json().catch(() => ({}))) as { status?: string };
        previewData = { ...previewData, relation: d.status === "accepted" ? "friend" : "outgoing" };
      }
    } catch {
      previewError = "Network error.";
    } finally {
      friendBusy = false;
    }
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
  <div class="mx-auto max-w-4xl px-4 pt-2">
    <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-3 py-1.5 text-xs font-bold text-loss">
      <span>{errorMsg}</span>
      <button type="button" class="font-bold" onclick={() => (errorMsg = null)}>✕</button>
    </div>
  </div>
{/if}

{#if removedNotice}
  <div class="mx-auto max-w-md px-4 py-16">
    <div class="retro-shadow space-y-4 rounded-[var(--radius-card)] border-2 border-loss bg-paper p-6 text-center text-paper-ink">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-loss">
        {removedNotice.kind === "banned"
          ? "Banned from Room"
          : removedNotice.kind === "ready_timeout"
            ? "Not Ready in Time"
            : "Kicked from Room"}
      </div>
      <h1 class="font-display text-2xl font-bold">#{code.toUpperCase()}</h1>
      <p class="text-sm opacity-85">{removedNotice.message}</p>
      <div class="flex flex-wrap justify-center gap-2 pt-1">
        {#if removedNotice.kind !== "banned"}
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
  <div class="mx-auto max-w-5xl space-y-5 px-3 py-5 sm:px-6 sm:py-8">
    {#if !room}
      <div class="rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-10 text-center text-sm text-muted">
        {auth.user ? `Connecting to room #${code.toUpperCase()}…` : "Sign in above to enter the room."}
      </div>
    {:else}
      <div class="grid gap-5 lg:grid-cols-12">
        <!-- MAIN WAITING ROOM CARD (Clean list layout inspired by your screenshot!) -->
        <section class="lg:col-span-8">
          <div class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-line-strong border-l-4 border-l-[#6366f1] bg-surface">
            <!-- Top header bar -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/80 px-4 py-3">
              <div class="flex flex-wrap items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider">
                <span class="text-sm font-black text-foreground">#{room.code}</span>
                <span class="flex items-center gap-1 rounded border border-line-strong bg-surface px-1.5 py-0.5 text-[10px] text-muted">
                  {#if room.isPrivate}
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
                      <rect x="4" y="11" width="16" height="10" rx="2" />
                      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                    </svg>
                    <span>PRIVATE</span>
                  {:else}
                    <span>OPEN</span>
                  {/if}
                </span>
                <span class="rounded border border-line px-1.5 py-0.5 text-[10px] text-muted">
                  {room.mode.toUpperCase()}
                </span>
                {#if room.isDevSandbox}
                  <span class="rounded border border-loss px-1.5 py-0.5 text-[10px] text-loss">SANDBOX</span>
                {/if}
              </div>

              <div class="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                <span class="hidden sm:inline">Waiting for players…</span>
                <span class="text-foreground">{room.seats.length}/{room.maxPlayers}</span>
                <span class="h-2 w-2 rounded-full {wsStatus === 'open' ? 'bg-gain' : 'bg-amber-400'}" title={wsStatus}></span>
              </div>
            </div>

            <!-- Clean stacked Player List (NOT a grid!) -->
            <div class="space-y-2 p-4">
              {#each seatRows as { seat, tok } (seat.id)}
                <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-line bg-surface-2/60 px-3 py-2.5 transition-colors">
                  <button
                    type="button"
                    disabled={seat.isBot}
                    class="flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity {seat.isBot ? 'cursor-default' : 'cursor-pointer hover:opacity-85'}"
                    onclick={() => openPlayerPreview(seat, tok.color, tok.glyph)}
                  >
                    <!-- Color-framed large square avatar / token badge -->
                    <div
                      class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 text-lg font-black shadow-sm"
                      style="border-color: {tok.color}; background: color-mix(in srgb, {tok.color} 20%, transparent); color: {tok.color};"
                    >
                      {#if seat.avatarUrl}
                        <img src={seat.avatarUrl} alt={seat.name} class="h-full w-full rounded-[4px] object-cover" />
                      {:else}
                        {tok.glyph}
                      {/if}
                    </div>

                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="h-2.5 w-2.5 shrink-0 rounded-[3px]" style="background: {tok.color};"></span>
                        <span class="truncate text-sm font-extrabold {seat.isBot ? '' : 'underline-offset-2 hover:underline'}">{seat.name}</span>
                        {#if seat.id === viewerId}
                          <span class="rounded bg-surface px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-muted">You</span>
                        {/if}
                        {#if seat.isBot}
                          <span class="rounded border border-line-strong px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-muted">Bot</span>
                        {/if}
                      </div>
                      <div class="mt-0.5 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                        {#if seat.id === room.hostId}
                          <span class="text-amber-500">Host</span>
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
                        class="min-h-8 rounded-[var(--radius-control)] border border-amber-500/70 bg-amber-500/10 px-2.5 text-xs font-bold text-amber-500 hover:bg-amber-500/20"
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

              <!-- Empty dashed "+ Add player" list slots -->
              {#each emptySeatSlots as slotIdx (slotIdx)}
                <button
                  type="button"
                  disabled={!isHost}
                  class="flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border-2 border-dashed border-line-strong/60 bg-transparent px-3 py-2 text-xs font-bold text-muted transition-colors {isHost ? 'hover:border-accent hover:bg-accent/5 hover:text-foreground' : 'cursor-default opacity-60'}"
                  onclick={() => (isHost ? openInviteModal() : undefined)}
                >
                  <span class="text-lg leading-none">+</span>
                  <span>{isHost ? "Add player or invite friend" : "Open seat"}</span>
                </button>
              {/each}
            </div>

            <!-- "Your colour:" Swatch Picker -->
            {#if mySeat && !isSpectator}
              <div class="flex flex-wrap items-center justify-center gap-3 border-t border-line px-4 py-3">
                <span class="text-xs font-bold text-muted">Your colour:</span>
                <div class="flex items-center gap-2">
                  {#each colorSwatches as { tok, isMine, taken } (tok.index)}
                    <button
                      type="button"
                      disabled={taken}
                      aria-label={`Pick colour ${tok.index + 1}`}
                      class="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border-2 transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 {isMine
                        ? 'scale-105 border-white ring-2 ring-foreground'
                        : 'border-transparent hover:scale-105'}"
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
            <div class="space-y-3 border-t border-line bg-surface-2/60 p-4">
              <div class="flex flex-wrap items-center gap-2">
                {#if isHost}
                  <!-- Joined [Difficulty ⌄ | Add Bot] button matching screenshot -->
                  <div class="flex items-stretch">
                    <CustomSelect
                      label="Bot difficulty"
                      compact
                      variant="surface"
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
                      class="ml-1 min-h-9 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-xs font-bold hover:bg-surface-2 disabled:opacity-40"
                      onclick={() => sendLobby({ kind: "add_bot", difficulty: botDiff })}
                    >
                      + Add Bot
                    </button>
                  </div>

                  <button
                    type="button"
                    class="min-h-9 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-xs font-bold hover:bg-surface-2"
                    onclick={openInviteModal}
                  >
                    Invite Friends
                  </button>
                {/if}

                <button
                  type="button"
                  class="min-h-9 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-xs font-bold hover:bg-surface-2"
                  onclick={copyInvite}
                >
                  {copied ? "Copied!" : "Copy link"}
                </button>

                {#if isHost && !room.isDevSandbox}
                  <button
                    type="button"
                    class="min-h-9 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-xs font-bold hover:bg-surface-2"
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
                      class="min-h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3.5 text-xs font-bold hover:bg-surface-2"
                      onclick={openSetupModal}
                    >
                      ↻ Change setup
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="min-h-10 rounded-[var(--radius-control)] border-2 border-loss/60 bg-loss/5 px-3.5 text-xs font-bold text-loss hover:bg-loss/15"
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
                  <span class="font-mono text-[11px] font-bold text-muted">Waiting for host to start…</span>
                {/if}
              </div>
            </div>
          </div>
        </section>

        <!-- ROOM CHAT + SPECTATORS -->
        <aside class="space-y-4 lg:col-span-4">
          <div class="flex h-80 max-h-80 flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-line-strong bg-surface lg:h-[30rem] lg:max-h-[30rem]">
            <div class="shrink-0 border-b border-line bg-surface-2/80 px-4 py-2.5 font-display text-base font-bold">
              Room Chat
            </div>
            <div bind:this={lobbyChatEl} class="min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 py-3 text-xs">
              {#if chat.length === 0}
                <div class="text-muted">Say hi while waiting for players…</div>
              {:else}
                {#each chat as msg (msg.id)}
                  <div class="leading-snug {msg.system ? 'font-mono text-[11px] italic text-muted' : ''}">
                    {#if !msg.system}
                      <span class="font-bold text-accent">{msg.senderName}: </span>
                    {/if}
                    <span class="break-words">{msg.text}</span>
                  </div>
                {/each}
              {/if}
            </div>
            <form class="flex shrink-0 gap-2 border-t border-line p-2.5" onsubmit={sendChat}>
              <input
                type="text"
                maxlength="300"
                placeholder="Type a message..."
                bind:value={chatInput}
                class="min-h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-3 text-xs"
              />
              <button
                type="submit"
                class="min-h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-3.5 text-xs font-bold text-accent-ink"
              >
                Send
              </button>
            </form>
          </div>

          <!-- Separate Spectators List (collapsed by default on mobile to save space; open on desktop) -->
          <div class="overflow-hidden rounded-[var(--radius-card)] border-2 border-line-strong bg-surface">
            <button
              type="button"
              class="flex w-full items-center justify-between border-b border-line bg-surface-2/80 px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-muted lg:pointer-events-none"
              onclick={() => (mobileSpectatorsOpen = !mobileSpectatorsOpen)}
            >
              <span>Spectators</span>
              <span class="flex items-center gap-1.5 text-foreground">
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
              </span>
            </button>
            <div class="max-h-44 space-y-1.5 overflow-y-auto px-3.5 py-2.5 {mobileSpectatorsOpen ? 'block' : 'hidden'} lg:block">
              {#if !room.spectators || room.spectators.length === 0}
                <div class="text-xs text-muted">No spectators watching right now.</div>
              {:else}
                {#each room.spectators as spec (spec.id)}
                  <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2/60 px-2.5 py-1.5">
                    <button
                      type="button"
                      class="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold transition-opacity hover:opacity-85"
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
                      <span class="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface text-[10px] font-bold">
                        {#if spec.avatarUrl}
                          <img src={spec.avatarUrl} alt={spec.name} class="h-full w-full object-cover" />
                        {:else}
                          {spec.name.slice(0, 1).toUpperCase()}
                        {/if}
                      </span>
                      <span class="truncate">{spec.name}</span>
                      {#if spec.id === viewerId}
                        <span class="ml-1 rounded bg-surface px-1 py-0.5 font-mono text-[9px] uppercase text-muted">You</span>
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
                            class="min-h-7 rounded-[var(--radius-control)] border border-accent/70 bg-accent/10 px-2 font-mono text-[10px] font-bold text-accent hover:bg-accent/20"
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
    {/if}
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
              { value: "custom", label: "Custom", sub: "Your custom rules" },
            ]}
          />
        </div>

        {#if setupMode !== "showdown" && setupMode !== "team2v2"}
          <div class="flex items-center justify-between">
            <span>Max Seats</span>
            <div class="flex gap-1.5">
              {#each [2, 3, 4, 5] as n}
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
{#if previewOpen}
  <div
    class="gm-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) previewOpen = false;
    }}
  >
    <div class="gm-card-enter retro-shadow w-full max-w-xs space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="flex items-center justify-between border-b border-paper-rule pb-2">
        <span class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest opacity-65">
          Player Profile
        </span>
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center rounded border border-paper-rule text-xs font-bold"
          onclick={() => (previewOpen = false)}
        >
          ✕
        </button>
      </div>

      {#if previewLoading}
        <p class="py-6 text-center text-xs opacity-70">Loading profile…</p>
      {:else if previewError && !previewData}
        <div class="rounded border border-loss bg-loss/10 px-3 py-2 text-center text-xs font-bold text-loss">
          {previewError}
        </div>
      {:else if previewData}
        <div class="flex items-center gap-3.5">
          <div
            class="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border-2 text-2xl font-black shadow-sm"
            style="border-color: {previewColor}; background: color-mix(in srgb, {previewColor} 20%, white); color: {previewColor};"
          >
            {#if previewData.avatarUrl}
              <img src={previewData.avatarUrl} alt={previewData.handle} class="h-full w-full object-cover" />
            {:else}
              {previewGlyph}
            {/if}
          </div>
          <div class="min-w-0">
            <h3 class="truncate font-display text-xl font-bold leading-tight">{previewData.handle}</h3>
            <div class="mt-1 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold uppercase">
              <span class="rounded border border-paper-ink/40 bg-white px-1.5 py-0.5">
                {previewRole}
              </span>
              <span
                class="rounded px-1.5 py-0.5 {previewData.provider === 'discord'
                  ? 'bg-[#5865F2] text-white'
                  : 'border border-paper-rule bg-white/70 opacity-75'}"
              >
                {previewData.provider === "discord" ? "Discord" : "Guest"}
              </span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/70 p-2.5 text-center font-mono tabular-nums">
          <div>
            <div class="text-[9.5px] font-bold uppercase opacity-60">Level</div>
            <div class="text-base font-extrabold">{previewData.level}</div>
          </div>
          <div>
            <div class="text-[9.5px] font-bold uppercase opacity-60">Global XP</div>
            <div class="text-base font-extrabold">{previewData.globalXp.toLocaleString()}</div>
          </div>
          <div>
            <div class="text-[9.5px] font-bold uppercase opacity-60">Wins</div>
            <div class="text-base font-extrabold">{previewData.monopolyWins}/{previewData.monopolyPlayed}</div>
          </div>
        </div>

        {#if previewError}
          <div class="rounded border border-loss bg-loss/10 px-2.5 py-1.5 text-center text-xs font-bold text-loss">
            {previewError}
          </div>
        {/if}

        <div class="pt-0.5">
          {#if previewData.relation === "self"}
            <div class="rounded border border-paper-rule bg-white/60 py-2 text-center font-mono text-[11px] font-bold uppercase opacity-70">
              That's you
            </div>
          {:else if previewData.relation === "friend"}
            <div class="rounded border-2 border-gain/70 bg-gain/10 py-2 text-center text-xs font-bold text-gain">
              Already Friends ✓
            </div>
          {:else if previewData.relation === "outgoing"}
            <div class="rounded border border-paper-rule bg-white/75 py-2 text-center text-xs font-bold opacity-75">
              Friend Request Sent ✓
            </div>
          {:else if previewData.relation === "incoming"}
            <button
              type="button"
              disabled={friendBusy}
              class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white disabled:opacity-50"
              onclick={sendFriendRequestFromPreview}
            >
              {friendBusy ? "Accepting…" : "Accept Friend Request"}
            </button>
          {:else if previewData.relation === "none"}
            <button
              type="button"
              disabled={friendBusy}
              class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] text-xs font-bold text-white disabled:opacity-50"
              onclick={sendFriendRequestFromPreview}
            >
              {friendBusy ? "Sending…" : "+ Send Friend Request"}
            </button>
          {:else}
            <p class="text-center text-[11px] opacity-65">
              Friends require both players to sign in with Discord.
            </p>
          {/if}
        </div>
      {/if}
    </div>
  </div>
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

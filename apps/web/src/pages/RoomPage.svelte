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
    void _uid;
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
    socket = new ManagedSocket<ServerRoomMessage>({
      path: `/ws/room/${code.toUpperCase()}`,
      onStatus: (s) => (wsStatus = s),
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
          errorMsg = msg.message;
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

{#if room && (room.status === "playing" || room.status === "ended") && view}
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
                  <div class="flex min-w-0 items-center gap-3">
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
                        <span class="truncate text-sm font-extrabold">{seat.name}</span>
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
                  </div>

                  {#if isHost && seat.isBot}
                    <button
                      type="button"
                      class="min-h-8 shrink-0 rounded-[var(--radius-control)] border border-loss/60 px-2.5 text-xs font-bold text-loss hover:bg-loss/10"
                      onclick={() => sendLobby({ kind: "remove_bot", seatId: seat.id })}
                    >
                      Remove
                    </button>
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

        <!-- ROOM CHAT -->
        <aside class="lg:col-span-4">
          <div class="flex h-80 flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-line-strong bg-surface lg:h-full lg:min-h-[24rem]">
            <div class="border-b border-line bg-surface-2/80 px-4 py-2.5 font-display text-base font-bold">
              Room Chat
            </div>
            <div class="flex-1 space-y-2 overflow-y-auto px-3.5 py-3 text-xs">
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
            <form class="flex gap-2 border-t border-line p-2.5" onsubmit={sendChat}>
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

<script lang="ts">
  import type { GameEvent, GameState } from "@gamermon/monopoly-engine";
  import type { ChatMessage, MatchEndReport, RoomState, ServerRoomMessage } from "@gamermon/shared";
  import MonopolyTable from "../games/monopoly/MonopolyTable.svelte";
  import CustomSelect from "../components/CustomSelect.svelte";
  import { auth, openAuthModal } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import { ManagedSocket } from "../lib/wsClient.svelte.js";

  interface ProjectedView {
    state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard">;
    currentPlayerId: string;
    salaryActive: boolean;
    elapsedActiveMs: number;
    turnDeadlineMs: number | null;
    lastRevealedCard: { cardId: string; title: string; description: string; drawnByPlayerId: string | null } | null;
    eligibility: {
      upgradablePositions: number[];
      mortgageablePositions: number[];
      unmortgageablePositions: number[];
      sellablePositions: number[];
    };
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

  let socket: ManagedSocket<ServerRoomMessage> | null = null;
  const isHost = $derived(Boolean(room && viewerId && room.hostId === viewerId));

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
  <div class="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b-2 border-line-strong pb-4">
      <div>
        <div class="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-muted">
          <span class="rounded bg-surface-2 px-2 py-0.5 text-foreground">#{code.toUpperCase()}</span>
          <span>{wsStatus}</span>
          {#if room?.isDevSandbox}
            <span class="rounded border border-loss px-2 py-0.5 text-loss">Sandbox</span>
          {/if}
        </div>
        <h1 class="mt-1 font-display text-2xl font-bold sm:text-3xl">
          {room ? `Monopoly · ${room.mode.toUpperCase()}` : "Joining Room…"}
        </h1>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3.5 text-xs font-bold hover:bg-surface-2"
          onclick={copyInvite}
        >
          {copied ? "Copied link!" : "Copy Invite Link"}
        </button>
        <button
          type="button"
          class="min-h-10 rounded-[var(--radius-control)] border-2 border-line px-3.5 text-xs font-bold hover:border-line-strong"
          onclick={() => navigate("/games/monopoly")}
        >
          ← Lobby
        </button>
      </div>
    </header>

    {#if !room}
      <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-10 text-center text-sm text-muted">
        {auth.user ? `Connecting to room #${code.toUpperCase()}…` : "Sign in above to enter the room."}
      </div>
    {:else}
      <div class="grid gap-6 lg:grid-cols-12">
        <section class="space-y-4 lg:col-span-7">
          <div class="retro-shadow space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
            <div class="flex items-center justify-between border-b border-paper-rule pb-2">
              <h2 class="font-display text-xl font-bold">Seats ({room.seats.length}/{room.maxPlayers})</h2>
              {#if isSpectator}
                <span class="rounded border border-paper-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                  Spectating
                </span>
              {/if}
            </div>

            <div class="grid gap-2">
              {#each room.seats as seat (seat.id)}
                <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/60 px-3.5 py-2.5">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span class="h-2.5 w-2.5 shrink-0 rounded-full {seat.connected ? 'bg-gain' : 'bg-paper-rule'}"></span>
                    <span class="truncate text-sm font-bold">{seat.name}</span>
                    {#if seat.id === room.hostId}
                      <span class="rounded bg-paper-ink px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-paper">Host</span>
                    {/if}
                    {#if seat.isBot}
                      <span class="rounded border border-paper-ink px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">BOT</span>
                    {/if}
                  </div>
                  {#if isHost && seat.isBot}
                    <button
                      type="button"
                      class="min-h-8 rounded border border-loss px-2.5 text-xs font-bold text-loss hover:bg-loss/10"
                      onclick={() => sendLobby({ kind: "remove_bot", seatId: seat.id })}
                    >
                      Remove
                    </button>
                  {/if}
                </div>
              {/each}
            </div>

            {#if isHost}
              <div class="flex flex-col gap-3 border-t-2 border-paper-rule pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div class="flex gap-2">
                  <CustomSelect
                    label="Bot difficulty"
                    bind:value={botDiff}
                    options={[
                      { value: "easy", label: "Easy Bot", sub: "Relaxed pace, conservative bids" },
                      { value: "normal", label: "Normal Bot", sub: "Balanced trading & building" },
                      { value: "hard", label: "Hard Bot", sub: "Aggressive sets & auctions" },
                    ]}
                  />
                  <button
                    type="button"
                    disabled={room.seats.length >= room.maxPlayers}
                    class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink px-3.5 text-xs font-bold hover:bg-paper-rule/40 disabled:opacity-40"
                    onclick={() => sendLobby({ kind: "add_bot", difficulty: botDiff })}
                  >
                    + Add Bot
                  </button>
                </div>
                <button
                  type="button"
                  class="min-h-12 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-6 text-sm font-bold text-white hover:opacity-90"
                  onclick={() => sendLobby({ kind: "start_game" })}
                >
                  Start Game →
                </button>
              </div>
            {/if}
          </div>
        </section>

        <aside class="lg:col-span-5">
          <div class="flex h-96 flex-col rounded-[var(--radius-card)] border-2 border-line-strong bg-surface">
            <div class="border-b-2 border-line px-4 py-2.5 font-display text-base font-bold">Room Chat</div>
            <div class="flex-1 space-y-2 overflow-y-auto px-4 py-3 text-sm">
              {#each chat as msg (msg.id)}
                <div class="leading-snug {msg.system ? 'font-mono text-xs italic text-muted' : ''}">
                  {#if !msg.system}
                    <span class="font-bold text-accent">{msg.senderName}: </span>
                  {/if}
                  <span class="break-words">{msg.text}</span>
                </div>
              {/each}
            </div>
            <form class="flex gap-2 border-t-2 border-line p-3" onsubmit={sendChat}>
              <input
                type="text"
                maxlength="300"
                placeholder="Say something…"
                bind:value={chatInput}
                class="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-3 text-sm"
              />
              <button
                type="submit"
                class="min-h-11 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-4 text-sm font-bold text-accent-ink"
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

<script lang="ts">
  import {
    RoomCodeSchema,
    type BoardEdition,
    type ChatMessage,
    type CustomRulesInput,
    type RoomSummary,
    type ServerLobbyMessage,
  } from "@gamermon/shared";
  import CustomRulesFields from "../components/CustomRulesFields.svelte";
  import CustomSelect from "../components/CustomSelect.svelte";
  import { BOARD_EDITION_OPTIONS } from "../games/monopoly/art/boardEditions.js";
  import { getSeatToken } from "../games/monopoly/art/tokens.js";
  import { auth, openAuthModal } from "../lib/auth.svelte.js";
  import { prefs } from "../lib/preferences.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import { ManagedSocket } from "../lib/wsClient.svelte.js";

  type MobileTab = "rooms" | "create" | "chat";
  let mobileTab = $state<MobileTab>("rooms");

  let rooms = $state<RoomSummary[]>([]);
  let onlineCount = $state(0);
  let chat = $state<ChatMessage[]>([]);
  let wsStatus = $state<"connecting" | "open" | "closed">("connecting");
  let chatInput = $state("");
  let joinCode = $state("");
  let errorMsg = $state<string | null>(null);
  let creating = $state(false);

  // Room creation state
  let mode = $state<"classic" | "speed" | "showdown" | "team2v2" | "mobius" | "custom">("classic");
  let boardEdition = $state<BoardEdition>(prefs.edition);
  let isPrivate = $state(false);
  let maxPlayers = $state(4);
  let rerollChargesEnabled = $state(true);
  let rentTaxMode = $state<"soft" | "off" | "harsh">("soft");
  let requireFullSetToBuild = $state(false);
  let setCompletionBonusEnabled = $state(true);
  let advancedOpen = $state(false);
  let customRules = $state<CustomRulesInput>({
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

  const advancedSummary = $derived(
    [
      rerollChargesEnabled ? "Reroll On" : "Reroll Off",
      setCompletionBonusEnabled ? "Set +1" : "No Set Bonus",
      !requireFullSetToBuild ? "Logic 1" : "Full Set",
      rentTaxMode === "off" ? "Tax Off" : rentTaxMode === "harsh" ? "Tax Harsh" : "Tax Soft",
    ].join(" · "),
  );

  let socket: ManagedSocket<ServerLobbyMessage> | null = null;

  const MODES: Array<{ id: typeof mode; label: string; hint: string }> = [
    { id: "classic", label: "Classic", hint: "2–5p · 75s" },
    { id: "speed", label: "Speed", hint: "2–5p · 45s + Speed Die" },
    { id: "showdown", label: "Showdown", hint: "3p · Pre-dealt" },
    { id: "team2v2", label: "Teams 2v2", hint: "4p · Alternating" },
    { id: "mobius", label: "Möbius Citadel", hint: "4–8p · 3-Ring Spiral" },
    { id: "custom", label: "Custom", hint: "Your rules" },
  ];

  let lastLobbyMode = $state<typeof mode>("classic");
  $effect(() => {
    if (mode !== lastLobbyMode) {
      if (mode === "mobius") {
        if (maxPlayers < 4) maxPlayers = 6;
        if (rentTaxMode === "soft") rentTaxMode = "off";
      } else if (lastLobbyMode === "mobius") {
        if (maxPlayers > 5) maxPlayers = 5;
        if (rentTaxMode === "off") rentTaxMode = "soft";
      }
      lastLobbyMode = mode;
    }
  });

  function modeLabel(m: string): string {
    switch (m) {
      case "classic":
        return "Classic";
      case "speed":
        return "Speed";
      case "showdown":
        return "Showdown";
      case "team2v2":
        return "Teams 2v2";
      case "mobius":
        return "Möbius";
      case "custom":
        return "Custom";
      default:
        return m;
    }
  }

  function modeBadgeClass(m: string): string {
    switch (m) {
      case "speed":
        return "border-amber-700/45 bg-amber-200/80 text-amber-950";
      case "showdown":
        return "border-rose-700/45 bg-rose-200/80 text-rose-950";
      case "team2v2":
        return "border-sky-700/45 bg-sky-200/80 text-sky-950";
      case "mobius":
        return "border-purple-700/55 bg-purple-200/85 text-purple-950";
      case "custom":
        return "border-violet-700/45 bg-violet-200/80 text-violet-950";
      default:
        return "border-paper-ink bg-paper-ink text-paper";
    }
  }

  function formatRoomSettings(room: RoomSummary): string[] {
    const s = room.settings;
    if (!s) return [];
    const chips: string[] = [];
    if (room.mode !== "mobius" && s.boardEdition && s.boardEdition !== "modern") {
      chips.push(
        s.boardEdition === "mythology"
          ? "Mythology"
          : s.boardEdition === "xianxia"
            ? "Xianxia"
            : "Vintage",
      );
    }
    chips.push(
      s.requireFullSetToBuild ? "Full Set" : "Logic 1",
      s.setCompletionBonusEnabled ? "Set +1 Lv" : "No Set Bonus",
      s.rerollChargesEnabled ? "Reroll On" : "Reroll Off",
      s.rentTaxMode === "off"
        ? "Tax Off"
        : s.rentTaxMode === "harsh"
          ? "Tax Harsh"
          : "Tax Soft",
    );
    if (s.speedDieEnabled) chips.push("Speed Die");
    if (typeof s.startingCash === "number") {
      const k = s.startingCash / 1000;
      chips.push(`$${Number.isInteger(k) ? k : k.toFixed(1)}k Start`);
    }
    if (typeof s.turnTimerSeconds === "number") {
      chips.push(`${s.turnTimerSeconds}s Turn`);
    }
    if (s.fieldDestructionCard) chips.push("Field Destruction");
    return chips;
  }

  function emptySlotIndices(room: RoomSummary): number[] {
    if (room.status !== "lobby") return [];
    const count = Math.max(0, room.maxPlayers - room.playerCount);
    return Array.from({ length: count }, (_, i) => i);
  }

  $effect(() => {
    // Reconnect when user signs in/changes nickname so lobby chat stops showing "Visitor".
    const _uid = auth.user?.id ?? "anon";
    const _handle = auth.user?.handle ?? "Visitor";
    void _uid;
    void _handle;
    if (!auth.loaded) return;
    socket = new ManagedSocket<ServerLobbyMessage>({
      path: "/ws/lobby",
      onStatus: (s) => (wsStatus = s),
      onMessage: (msg) => {
        if (msg.type === "rooms") {
          rooms = msg.rooms;
          onlineCount = msg.onlineCount;
          if (msg.chat) chat = msg.chat;
        } else if (msg.type === "chat_message") {
          chat = [...chat.slice(-59), msg.message];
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

  async function handleCreate(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    errorMsg = null;
    if (!auth.user) {
      openAuthModal("Pick a nickname or log in with Discord to create a room.");
      return;
    }
    creating = true;
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          gameId: "monopoly",
          isPrivate,
          maxPlayers:
            mode === "showdown"
              ? 3
              : mode === "team2v2"
                ? 4
                : mode === "mobius"
                  ? Math.min(8, Math.max(4, maxPlayers))
                  : Math.min(5, Math.max(2, maxPlayers)),
          mode,
          boardEdition,
          rerollChargesEnabled,
          rentTaxMode,
          requireFullSetToBuild,
          setCompletionBonusEnabled,
          ...(mode === "custom" ? { customRules } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { code?: string; joinUrl?: string; error?: string }
        | null;
      if (!res.ok || !data?.joinUrl) {
        errorMsg = data?.error ?? "Could not create room.";
        return;
      }
      navigate(data.joinUrl);
    } catch {
      errorMsg = "Server unavailable. Run Wrangler dev to host live rooms.";
    } finally {
      creating = false;
    }
  }

  function joinRoomByCode(code: string): void {
    errorMsg = null;
    const parsed = RoomCodeSchema.safeParse(code);
    if (!parsed.success) {
      errorMsg = "Enter a valid 6-character room code.";
      return;
    }
    if (!auth.user) {
      openAuthModal(`Pick a nickname or sign in with Discord to join #${parsed.data}.`);
      return;
    }
    navigate(`/games/monopoly/play/${parsed.data}`);
  }

  function sendChat(e: SubmitEvent): void {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    if (!auth.user) {
      openAuthModal("Pick a nickname to chat in the lobby.");
      return;
    }
    if (socket?.send({ type: "chat", text })) {
      chatInput = "";
    }
  }
</script>

<div class="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
  <!-- Header -->
  <header class="flex flex-col gap-3 border-b-2 border-line-strong pb-4 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <div class="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
        <span
          class="h-2 w-2 rounded-full {wsStatus === 'open'
            ? 'bg-gain'
            : wsStatus === 'connecting'
              ? 'bg-amber-400'
              : 'bg-loss'}"
        ></span>
        <span>
          {wsStatus === "open" ? `${onlineCount} online` : wsStatus === "connecting" ? "Connecting…" : "Offline"}
        </span>
      </div>
      <h1 class="mt-1 font-display text-3xl font-bold sm:text-4xl">Monopoly Lobby</h1>
    </div>

    <!-- Quick join code -->
    <form
      class="flex w-full gap-2 sm:w-auto"
      onsubmit={(e) => {
        e.preventDefault();
        joinRoomByCode(joinCode);
      }}
    >
      <input
        type="text"
        maxlength="6"
        placeholder="#CODE"
        aria-label="Join room by code"
        bind:value={joinCode}
        class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 font-mono text-sm font-bold uppercase tracking-widest sm:w-36"
      />
      <button
        type="submit"
        class="min-h-11 shrink-0 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-4 text-sm font-bold hover:bg-accent hover:text-accent-ink"
      >
        Join
      </button>
    </form>
  </header>

  {#if errorMsg}
    <div class="rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-4 py-2.5 text-sm font-bold text-loss">
      {errorMsg}
    </div>
  {/if}

  <!-- Mobile segmented tabs -->
  <div class="grid grid-cols-3 gap-2 lg:hidden" role="tablist">
    {#each [{ id: "rooms", label: `Rooms (${rooms.length})` }, { id: "create", label: "Create" }, { id: "chat", label: "Chat" }] as tab}
      <button
        type="button"
        role="tab"
        aria-selected={mobileTab === tab.id}
        class="min-h-11 rounded-[var(--radius-control)] border-2 text-xs font-bold transition-colors {mobileTab ===
        tab.id
          ? 'border-line-strong bg-accent text-accent-ink'
          : 'border-line bg-surface text-foreground'}"
        onclick={() => (mobileTab = tab.id as MobileTab)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  <!-- Main responsive grid -->
  <div class="grid gap-6 lg:grid-cols-12">
    <!-- Left column: Create Game + Open Rooms -->
    <div class="space-y-6 lg:col-span-8">
      <!-- Create Game Card -->
      <section class="{mobileTab === 'create' ? 'block' : 'hidden'} lg:block">
        <form
          onsubmit={handleCreate}
          class="retro-shadow space-y-5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink sm:p-6"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b-2 border-paper-rule pb-3">
            <h2 class="font-display text-2xl font-bold">New Game</h2>
            <div class="flex overflow-hidden rounded-[var(--radius-control)] border-2 border-paper-ink">
              <button
                type="button"
                class="min-h-9 px-3 text-xs font-bold {!isPrivate ? 'bg-paper-ink text-paper' : 'bg-transparent'}"
                onclick={() => (isPrivate = false)}
              >
                Open
              </button>
              <button
                type="button"
                class="min-h-9 px-3 text-xs font-bold {isPrivate ? 'bg-paper-ink text-paper' : 'bg-transparent'}"
                onclick={() => (isPrivate = true)}
              >
                Private
              </button>
            </div>
          </div>

          <!-- Mode pills -->
          <div>
            <div class="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider opacity-70">Mode</div>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {#each MODES as m}
                <button
                  type="button"
                  class="min-h-12 rounded-[var(--radius-control)] border-2 px-2 py-1.5 text-left transition-colors {mode ===
                  m.id
                    ? 'border-paper-ink bg-paper-ink text-paper'
                    : 'border-paper-rule hover:border-paper-ink'}"
                  onclick={() => (mode = m.id)}
                >
                  <div class="text-xs font-bold leading-tight">{m.label}</div>
                  <div class="text-[10px] opacity-75">{m.hint}</div>
                </button>
              {/each}
            </div>
          </div>

          <!-- Host Board Theme picker (Classic 40-tile modes) -->
          {#if mode !== "mobius"}
            <div>
              <div class="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider opacity-70">Board Theme</div>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {#each BOARD_EDITION_OPTIONS as ed (ed.id)}
                  <button
                    type="button"
                    class="min-h-11 rounded-[var(--radius-control)] border-2 px-2 py-1.5 text-left transition-colors {boardEdition ===
                    ed.id
                      ? 'border-paper-ink bg-paper-ink text-paper'
                      : 'border-paper-rule bg-white/60 hover:border-paper-ink'}"
                    onclick={() => (boardEdition = ed.id)}
                  >
                    <div class="text-xs font-bold leading-tight">{ed.shortLabel}</div>
                    <div class="truncate text-[9.5px] opacity-75">{ed.hint}</div>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <!-- Full Custom Rules Builder (visible when Custom mode is selected) -->
          {#if mode === "custom"}
            <CustomRulesFields bind:rules={customRules} />
          {/if}

          <!-- Collapsed Advanced Settings (keeps New Game clean by default) -->
          <div class="rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/40">
            <button
              type="button"
              aria-expanded={advancedOpen}
              class="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold hover:bg-white/60"
              onclick={() => (advancedOpen = !advancedOpen)}
            >
              <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="font-mono text-[11px] font-extrabold uppercase tracking-wider">Advanced settings</span>
                <span class="truncate font-mono text-[10px] font-normal opacity-65">{advancedSummary}</span>
              </span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="shrink-0 transition-transform {advancedOpen ? 'rotate-180' : ''}"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            {#if advancedOpen}
              <div class="grid gap-3 border-t border-paper-rule p-3 sm:grid-cols-2">
                <label class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-3 py-2 text-xs font-bold">
                  <span>Reroll Charges (⚡ max 1)</span>
                  <input type="checkbox" bind:checked={rerollChargesEnabled} class="h-4 w-4 accent-paper-ink" />
                </label>
                <label class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-3 py-2 text-xs font-bold">
                  <span>+1 Level Set Bonus</span>
                  <input type="checkbox" bind:checked={setCompletionBonusEnabled} class="h-4 w-4 accent-paper-ink" />
                </label>
                <label class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-3 py-2 text-xs font-bold">
                  <span>Logic 1 (No Set Needed)</span>
                  <input
                    type="checkbox"
                    checked={!requireFullSetToBuild}
                    onchange={(e) => (requireFullSetToBuild = !(e.currentTarget as HTMLInputElement).checked)}
                    class="h-4 w-4 accent-paper-ink"
                  />
                </label>
                <div class="flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-3 py-2 text-xs font-bold">
                  <span>Rent Tax</span>
                  <CustomSelect
                    label="Rent Tax"
                    align="right"
                    compact
                    bind:value={rentTaxMode}
                    options={[
                      { value: "soft", label: "Soft (15%→50%)", sub: "Gentle ramp after 60m Classic / 45m Speed" },
                      { value: "off", label: "Off (0%)", sub: "No rent tax — pure player-to-player payouts" },
                      { value: "harsh", label: "Harsh (50%→99%)", sub: "Fast late-game cash sink" },
                    ]}
                  />
                </div>
              </div>
            {/if}
          </div>

          <!-- Max players + CTA -->
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {#if mode !== "showdown" && mode !== "team2v2"}
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="mr-0.5 font-mono text-[11px] font-bold uppercase tracking-wider opacity-70">Seats</span>
                {#each mode === "mobius" ? [4, 5, 6, 7, 8] : [2, 3, 4, 5] as n}
                  <button
                    type="button"
                    class="h-10 w-10 rounded-[var(--radius-control)] border-2 font-mono text-sm font-bold {maxPlayers ===
                    n
                      ? 'border-paper-ink bg-paper-ink text-paper'
                      : 'border-paper-rule'}"
                    onclick={() => (maxPlayers = n)}
                  >
                    {n}
                  </button>
                {/each}
              </div>
            {:else}
              <span class="font-mono text-xs font-bold opacity-75">
                {mode === "showdown" ? "Fixed 3 players" : "Fixed 4 players (2v2)"}
              </span>
            {/if}

            <button
              type="submit"
              disabled={creating}
              class="min-h-12 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-6 text-sm font-bold text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create Game →"}
            </button>
          </div>
        </form>
      </section>

      <!-- Open Rooms list -->
      <section class="space-y-3 {mobileTab === 'rooms' ? 'block' : 'hidden'} lg:block">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-xl font-bold">Open Rooms</h2>
          <span class="font-mono text-xs text-muted">{rooms.length} listed</span>
        </div>

        {#if rooms.length === 0}
          <div class="rounded-[var(--radius-card)] border-2 border-dashed border-line-strong bg-surface p-8 text-center">
            <p class="font-display text-lg font-bold">No open rooms yet</p>
            <p class="mt-1 text-sm text-muted">
              Create a table and invite friends with a <code>#CODE</code> link — or add AI bots inside!
            </p>
          </div>
        {:else}
          <div class="grid gap-3.5">
            {#each rooms as room (room.code)}
              <article class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
                <!-- Card Header: Code + Mode + Status + Join CTA -->
                <div class="flex flex-wrap items-center justify-between gap-2.5 border-b-2 border-paper-rule px-4 py-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="rounded-[var(--radius-control)] border border-paper-ink/25 bg-white px-2 py-0.5 font-mono text-xs font-extrabold tracking-widest text-paper-ink">
                      #{room.code}
                    </span>
                    <span class="rounded-[var(--radius-control)] border px-2 py-0.5 font-mono text-[10.5px] font-extrabold uppercase tracking-wider {modeBadgeClass(room.mode)}">
                      {modeLabel(room.mode)}
                    </span>
                    <span class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider {room.status === 'lobby'
                      ? 'border-gain/50 bg-gain/12 text-gain'
                      : 'border-amber-700/40 bg-amber-300/40 text-amber-950'}">
                      <span class="h-1.5 w-1.5 rounded-full {room.status === 'lobby' ? 'bg-gain' : 'bg-amber-600'}"></span>
                      {room.status === "lobby" ? "Waiting" : "In Progress"}
                    </span>
                  </div>

                  <div class="flex items-center gap-2.5">
                    <div class="text-right font-mono text-[11px] font-bold tabular-nums text-paper-ink/75">
                      <span>{room.playerCount}/{room.maxPlayers} seats</span>
                      {#if (room.spectatorCount ?? 0) > 0}
                        <span class="ml-1.5 opacity-75">· {room.spectatorCount} watching</span>
                      {/if}
                    </div>
                    <button
                      type="button"
                      class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink px-4 text-xs font-bold transition-opacity hover:opacity-90 {room.status === 'lobby'
                        ? 'bg-gain text-white'
                        : 'bg-paper-ink text-paper'}"
                      onclick={() => joinRoomByCode(room.code)}
                    >
                      {room.status === "lobby" ? "Join →" : "Watch"}
                    </button>
                  </div>
                </div>

                <!-- Players Grid / Seat Chips -->
                <div class="space-y-2.5 px-4 py-3">
                  <div class="flex flex-wrap items-center gap-2">
                    {#if room.players && room.players.length > 0}
                      {#each room.players as player, idx (`${room.code}-${idx}-${player.name}`)}
                        <div class="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-paper-ink/30 bg-white/85 py-0.5 pl-1 pr-2.5 text-xs font-bold text-paper-ink">
                          {#if player.avatarUrl}
                            <img
                              src={player.avatarUrl}
                              alt={player.name}
                              class="h-6 w-6 shrink-0 rounded-full object-cover ring-2"
                              style="--tw-ring-color: {getSeatToken(player.colorIndex).color};"
                            />
                          {:else}
                            <span
                              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-paper-ink/40 font-mono text-[10px] font-black"
                              style="background: {getSeatToken(player.colorIndex).color}; color: {getSeatToken(player.colorIndex).ink};"
                            >
                              {getSeatToken(player.colorIndex).glyph}
                            </span>
                          {/if}
                          <span class="max-w-[9rem] truncate">{player.name}</span>
                          {#if player.isHost}
                            <span class="rounded bg-amber-300 px-1 py-0.5 font-mono text-[8.5px] font-extrabold uppercase leading-none text-amber-950">
                              Host
                            </span>
                          {/if}
                          {#if player.isBot}
                            <span class="rounded border border-paper-rule bg-paper-rule/30 px-1 py-0.5 font-mono text-[8.5px] font-extrabold uppercase leading-none text-paper-ink/75">
                              Bot
                            </span>
                          {/if}
                        </div>
                      {/each}
                      {#each emptySlotIndices(room) as slotIdx (`${room.code}-empty-${slotIdx}`)}
                        <span class="inline-flex min-h-8 items-center rounded-full border border-dashed border-paper-ink/30 bg-paper-rule/15 px-3 font-mono text-[10px] font-bold uppercase tracking-wider text-paper-ink/50">
                          Open seat
                        </span>
                      {/each}
                    {:else}
                      <span class="text-sm font-semibold">
                        Host: <span class="font-bold">{room.hostName}</span>
                      </span>
                    {/if}
                  </div>

                  <!-- Rules & Settings Chips -->
                  {#if room.settings}
                    <div class="flex flex-wrap items-center gap-1.5 border-t border-paper-rule/70 pt-2">
                      <span class="mr-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-widest text-paper-ink/55">
                        Rules:
                      </span>
                      {#each formatRoomSettings(room) as chip (chip)}
                        <span class="rounded-[var(--radius-control)] border border-paper-rule bg-white/65 px-2 py-0.5 font-mono text-[10px] font-bold text-paper-ink/85">
                          {chip}
                        </span>
                      {/each}
                    </div>
                  {/if}
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </section>
    </div>

    <!-- Right column: Lobby Chat -->
    <aside class="lg:col-span-4 {mobileTab === 'chat' ? 'block' : 'hidden'} lg:block">
      <div class="flex h-[28rem] flex-col rounded-[var(--radius-card)] border-2 border-line-strong bg-surface lg:h-[36rem]">
        <div class="flex items-center justify-between border-b-2 border-line px-4 py-3">
          <h2 class="font-display text-lg font-bold">Lobby Chat</h2>
          <span class="font-mono text-[11px] font-bold text-muted">{onlineCount} online</span>
        </div>

        <div class="flex-1 space-y-2 overflow-y-auto px-4 py-3 text-sm">
          {#if chat.length === 0}
            <p class="py-8 text-center text-xs text-muted">Say hi to players in the lobby.</p>
          {:else}
            {#each chat as msg (msg.id)}
              <div class="leading-snug">
                <span class="font-bold text-accent">{msg.senderName}</span>
                <span class="text-muted">: </span>
                <span class="break-words">{msg.text}</span>
              </div>
            {/each}
          {/if}
        </div>

        <form class="flex gap-2 border-t-2 border-line p-3" onsubmit={sendChat}>
          <input
            type="text"
            maxlength="300"
            placeholder="Message lobby…"
            bind:value={chatInput}
            class="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-3 text-sm focus-visible:border-line-strong focus-visible:outline-none"
          />
          <button
            type="submit"
            class="min-h-11 shrink-0 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-4 text-sm font-bold text-accent-ink"
          >
            Send
          </button>
        </form>
      </div>
    </aside>
  </div>
</div>

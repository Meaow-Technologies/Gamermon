<script lang="ts">
  import { untrack } from "svelte";
  import {
    CHANCE_CARDS,
    getRentTaxRate,
    type GameEvent,
    type GameState,
  } from "@gamermon/monopoly-engine";
  import type { ChatMessage, RoomState } from "@gamermon/shared";
  import { prefs, setEdition, toggleTheme } from "../../lib/preferences.svelte.js";
  import "./art/animations.css";
  import { fmtCash, fmtClock, getSpaceByPos } from "./art/boardData-helper.js";
  import { playSfx } from "./art/sound.js";
  import { getSeatToken } from "./art/tokens.js";
  import DeedCard from "./DeedCard.svelte";
  import DiceFace from "./art/DiceFace.svelte";
  import ManagePanel from "./ManagePanel.svelte";
  import MonopolyBoard from "./MonopolyBoard.svelte";
  import { MonopolyMotion } from "./motion.svelte.js";
  import PhaseCard from "./PhaseCard.svelte";
  import PropertiesPanel from "./PropertiesPanel.svelte";
  import RulesPanel from "./RulesPanel.svelte";
  import TradePanel from "./TradePanel.svelte";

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

  type CenterOverlay =
    | { kind: "none" }
    | { kind: "deed"; position: number }
    | { kind: "properties" }
    | { kind: "manage"; tab: "build" | "sell" | "mortgage" | "unmortgage" }
    | { kind: "trade" }
    | { kind: "rules" }
    | { kind: "log" }
    | { kind: "surrender" }
    | { kind: "sandbox" };

  let {
    room,
    projected,
    events,
    chat,
    viewerId,
    isSpectator,
    clockOffsetMs,
    onAction,
    onLobbyAction,
    onSandboxAction,
    onSendChat,
  }: {
    room: RoomState;
    projected: ProjectedView;
    events: GameEvent[];
    chat: ChatMessage[];
    viewerId: string;
    isSpectator: boolean;
    clockOffsetMs: number;
    onAction: (action: Record<string, unknown>) => void;
    onLobbyAction: (action: Record<string, unknown>) => void;
    onSandboxAction: (command: Record<string, unknown>) => void;
    onSendChat: (text: string) => void;
  } = $props();

  const gs = $derived(projected.state);
  const isHost = $derived(room.hostId === viewerId);
  const isMyTurn = $derived(!isSpectator && gs.phase.kind !== "game_over" && projected.currentPlayerId === viewerId);
  const me = $derived(gs.players.find((p) => p.id === viewerId));

  let overlay = $state<CenterOverlay>({ kind: "none" });
  let mobileSheetOpen = $state(false);
  let stripMode = $state<"events" | "chat">("events");
  let chatInput = $state("");
  let sfxEnabled = $state(true);
  let offerProps = $state<number[]>([]);
  let requestProps = $state<number[]>([]);
  let tradeTargetId = $state("");

  // Sandbox form state
  let sbCardId = $state("shared_cash_gift");
  let sbCash = $state(25000);
  let sbTile = $state(20);

  // Smooth local clock synced to server time (zero WS timer spam!)
  let nowMs = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => {
      nowMs = Date.now() + clockOffsetMs;
    }, 300);
    return () => clearInterval(id);
  });

  // Mirror "● Your turn!" into browser tab title + chime once on turn start; restore on unmount.
  let lastTurnId = "";
  $effect(() => {
    if (typeof document === "undefined") return;
    document.title = isMyTurn ? "● Your turn! — Gamermon" : "Gamermon — Monopoly";
    if (isMyTurn && lastTurnId !== `${gs.round}-${projected.currentPlayerId}-${gs.phase.kind}`) {
      if (gs.phase.kind === "pre_roll" || gs.phase.kind === "jail_turn") {
        playSfx("turn", sfxEnabled);
      }
    }
    lastTurnId = `${gs.round}-${projected.currentPlayerId}-${gs.phase.kind}`;
    return () => {
      document.title = "Gamermon — Multiplayer Board & Party Games";
    };
  });

  // Auto-surface urgent phases ONCE when entering them (never slam shut deeds/rules opened mid-auction!).
  let lastUrgentKey = "";
  $effect(() => {
    const kind = gs.phase.kind;
    const isUrgent = kind === "auction" || kind === "reroll_decision" || kind === "mystery_choice";
    const key = isUrgent ? `${gs.round}-${kind}-${projected.currentPlayerId}` : "";
    if (isUrgent && key !== lastUrgentKey) {
      overlay = { kind: "none" };
    }
    lastUrgentKey = key;
  });

  // Dedicated 60fps gameplay animation controller (hydration-safe, leak-free)
  const motion = new MonopolyMotion();
  $effect(() => () => motion.destroy());

  function seatColorFor(playerId: string): string {
    const idx = gs.players.findIndex((p) => p.id === playerId);
    return getSeatToken(idx >= 0 ? idx : 0).color;
  }

  $effect(() => {
    const evs = events;
    const pls = gs.players;
    untrack(() => motion.ingest(evs, pls, seatColorFor));
  });

  // Live sound cues on latest game events
  let lastSeqSeen = 0;
  $effect(() => {
    const newest = events[events.length - 1];
    if (!newest || newest.seq <= lastSeqSeen) return;
    lastSeqSeen = newest.seq;
    if (newest.type === "dice_rolled" || newest.type === "reroll_used") playSfx("dice", sfxEnabled);
    else if (newest.type === "property_bought" || newest.type === "auction_won") playSfx("buy", sfxEnabled);
    else if (newest.type === "rent_paid" || newest.type === "tax_paid") playSfx("rent", sfxEnabled);
    else if (newest.type === "building_built" || newest.type === "set_bonus_awarded") playSfx("build", sfxEnabled);
    else if (newest.type === "chance_drawn") playSfx("mystery", sfxEnabled);
    else if (newest.type === "auction_bid") playSfx("auction", sfxEnabled);
  });

  // Live right-rail badges + precomputed player cards (O(P + properties) once per update)
  const propCountsByOwner = $derived.by(() => {
    const map = new Map<string, number>();
    for (const p of Object.values(gs.properties)) {
      if (p.ownerId) map.set(p.ownerId, (map.get(p.ownerId) ?? 0) + 1);
    }
    return map;
  });
  const playerCards = $derived(
    gs.players.map((p, idx) => {
      const isActive = p.id === projected.currentPlayerId && !p.bankrupt;
      return {
        p,
        tok: getSeatToken(idx),
        isActive,
        propCount: propCountsByOwner.get(p.id) ?? 0,
        timerLeft: isActive && projected.turnDeadlineMs ? Math.max(0, projected.turnDeadlineMs - nowMs) : null,
      };
    }),
  );
  const myOwnedCount = $derived(propCountsByOwner.get(viewerId) ?? 0);
  const myMortgages = $derived(
    Object.values(gs.properties).filter((p) => p.ownerId === viewerId && p.mortgaged),
  );
  const hasUrgentMortgage = $derived(
    myMortgages.some((p) => (p.mortgageRoundsLeft ?? 99) <= 2),
  );
  const incomingTradesCount = $derived(
    gs.pendingTrades.filter((t) => t.toPlayerId === viewerId).length,
  );

  // Economy status text
  const elapsedMin = $derived(projected.elapsedActiveMs / 60_000);
  const rentTaxRate = $derived(getRentTaxRate(gs.rules, elapsedMin));
  const salaryRemainingMs = $derived(Math.max(0, gs.rules.salaryStopMinutes * 60_000 - projected.elapsedActiveMs));

  // Highlighted tiles on board (Mystery targets or Triple jump)
  const highlightedPositions = $derived.by(() => {
    if (gs.phase.kind === "mystery_choice" && gs.phase.playerId === viewerId) {
      return gs.phase.eligiblePositions;
    }
    if (gs.phase.kind === "speed_triple_choice" && gs.phase.playerId === viewerId) {
      return Array.from({ length: 40 }, (_, i) => i);
    }
    return [];
  });

  function openOverlay(next: CenterOverlay): void {
    const same = overlay.kind === next.kind && next.kind !== "deed" && next.kind !== "manage";
    if (same && mobileSheetOpen) {
      overlay = { kind: "none" };
      mobileSheetOpen = false;
      return;
    }
    overlay = same ? { kind: "none" } : next;
    mobileSheetOpen = !same;
  }

  function handleTileClick(pos: number): void {
    // 1. Interactive Mystery choice target
    if (gs.phase.kind === "mystery_choice" && gs.phase.playerId === viewerId && gs.phase.eligiblePositions.includes(pos)) {
      onAction({ kind: "mystery_choice", position: pos });
      return;
    }
    // 2. Speed Die triple jump target
    if (gs.phase.kind === "speed_triple_choice" && gs.phase.playerId === viewerId) {
      onAction({ kind: "triple_choice", position: pos });
      return;
    }
    // 3. Click-board-to-trade when Trade Builder is open (auto-switches target opponent cleanly!)
    if (overlay.kind === "trade") {
      const prop = gs.properties[pos];
      if (prop?.ownerId === viewerId) {
        offerProps = offerProps.includes(pos) ? offerProps.filter((x) => x !== pos) : [...offerProps, pos];
        return;
      }
      if (prop?.ownerId && prop.ownerId !== viewerId) {
        if (tradeTargetId && tradeTargetId !== prop.ownerId) {
          tradeTargetId = prop.ownerId;
          requestProps = [pos];
        } else {
          tradeTargetId = prop.ownerId;
          requestProps = requestProps.includes(pos)
            ? requestProps.filter((x) => x !== pos)
            : [...requestProps, pos];
        }
        return;
      }
    }
    // 4. Default: inspect crisp paper deed inside center stage
    overlay = { kind: "deed", position: pos };
    mobileSheetOpen = true;
  }

  function submitChat(e: SubmitEvent): void {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    onSendChat(text);
    chatInput = "";
  }
</script>

<div class="mx-auto flex w-full max-w-[1440px] flex-col gap-2 px-2 pb-20 pt-2 lg:h-[calc(100dvh-4rem)] lg:flex-row lg:items-center lg:justify-center lg:gap-3 lg:px-4 lg:pb-2">
  <!-- LEFT RAIL: Players + Primary Turn Flow + Economy + Utility -->
  <aside class="flex w-full flex-col gap-2 lg:max-h-full lg:w-56 lg:shrink-0 lg:overflow-y-auto xl:w-64">
    <!-- Mobile horizontal player strip / Desktop vertical cards -->
    <div class="flex gap-2 overflow-x-auto pb-1 pt-2.5 lg:flex-col lg:overflow-visible lg:pb-0 lg:pt-1">
      {#each playerCards as { p, tok, isActive, propCount, timerLeft } (p.id)}
        <div
          class="relative min-w-[9.5rem] shrink-0 rounded-[var(--radius-control)] border-2 bg-surface p-2.5 transition-colors lg:min-w-0 {isActive
            ? 'border-accent ring-1 ring-accent'
            : 'border-line-strong'} {p.bankrupt ? 'opacity-45 grayscale' : ''} {motion.cardFlash[p.id]?.tone === 'gain'
            ? 'gm-flash-gain'
            : motion.cardFlash[p.id]?.tone === 'loss'
              ? 'gm-flash-loss'
              : ''}"
        >
          <!-- Floating +$ / -$ / ⚡ popups -->
          {#if motion.cashFloats[p.id]?.length}
            <div class="pointer-events-none absolute right-1 top-0.5 z-20 flex flex-col items-end gap-0.5 lg:-top-2">
              {#each motion.cashFloats[p.id]! as f (f.id)}
                <span
                  class="gm-cash-float rounded border border-white/60 px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none shadow-sm tabular-nums {f.tone ===
                  'gain'
                    ? 'bg-gain text-white'
                    : f.tone === 'loss'
                      ? 'bg-loss text-white'
                      : 'bg-amber-300 text-paper-ink'}"
                >
                  {f.label}
                </span>
              {/each}
            </div>
          {/if}
          <div class="flex items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-1.5">
              <span
                class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white text-[10px] font-bold"
                style="background: {tok.color}; color: {tok.ink};"
              >
                {tok.glyph}
              </span>
              <span class="truncate text-xs font-bold">{p.name}</span>
            </div>
            {#if p.id === viewerId}
              <span class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[9px] font-bold text-muted">YOU</span>
            {:else if p.isBot}
              <span class="rounded bg-surface-2 px-1 py-0.5 font-mono text-[9px] font-bold text-muted">BOT</span>
            {/if}
          </div>

          <div class="mt-1.5 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span class="text-sm font-extrabold">{p.bankrupt ? "OUT" : fmtCash(p.cash)}</span>
            <span class="flex items-center gap-1 text-[10px] text-muted">
              {#if p.rerollCharges > 0}
                <span class="font-bold text-amber-400" title="Reroll Charge ready">⚡</span>
              {/if}
              <span>{propCount}p</span>
              {#if timerLeft !== null}
                <span class="font-bold {timerLeft < 15000 ? 'text-loss' : 'text-foreground'}">
                  {Math.ceil(timerLeft / 1000)}s
                </span>
              {/if}
            </span>
          </div>

          {#if p.inJail || p.consecutiveTimeouts > 0 || p.team !== null}
            <div class="mt-1 flex flex-wrap gap-1 font-mono text-[9px] font-bold uppercase">
              {#if p.inJail}<span class="rounded bg-amber-500/20 px-1 text-amber-400">Jail</span>{/if}
              {#if p.consecutiveTimeouts > 0}
                <span class="rounded bg-loss/20 px-1 text-loss">Miss {p.consecutiveTimeouts}/{gs.rules.maxConsecutiveTimeouts}</span>
              {/if}
              {#if p.team !== null}
                <span class="rounded bg-surface-2 px-1 text-muted">Team {p.team === 0 ? "A" : "B"}</span>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>

    <!-- Mobile pause vote alert + compact utility bar -->
    {#if gs.pauseVote}
      <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 border-amber-400 bg-amber-100 px-3 py-1.5 text-xs font-bold text-paper-ink lg:hidden">
        <span>Pause vote ({gs.pauseVote.approvals.length} approved)</span>
        {#if !isSpectator && !gs.pauseVote.approvals.includes(viewerId)}
          <div class="flex gap-1.5">
            <button type="button" class="min-h-8 rounded bg-gain px-2.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: true })}>Yes</button>
            <button type="button" class="min-h-8 rounded bg-loss px-2.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: false })}>No</button>
          </div>
        {/if}
      </div>
    {/if}

    <!-- Desktop economy & utility controls -->
    <div class="hidden space-y-2 lg:block">
      <div class="rounded-[var(--radius-control)] border-2 border-line bg-surface px-3 py-2 text-center font-mono text-[11px]">
        <div class="font-bold uppercase tracking-wider text-muted">{gs.rules.mode} · Round {gs.round}</div>
        <div class="mt-0.5 font-bold tabular-nums">
          {#if projected.salaryActive}
            GO salary ends in {fmtClock(salaryRemainingMs)}
          {:else if gs.rules.rentTaxMode === "off"}
            Rent tax: OFF
          {:else}
            Rent tax: {Math.round(rentTaxRate * 100)}%
          {/if}
        </div>
      </div>

      {#if !isSpectator && !gs.paused && gs.phase.kind !== "game_over"}
        <button
          type="button"
          class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface text-xs font-bold hover:bg-surface-2"
          onclick={() => onAction({ kind: "request_pause" })}
        >
          ⏸ Request Pause
        </button>
      {/if}

      <div class="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          class="min-h-9 rounded-[var(--radius-control)] border-2 border-line bg-surface text-[11px] font-bold hover:border-line-strong"
          title="Toggle sound effects"
          onclick={() => (sfxEnabled = !sfxEnabled)}
        >
          {sfxEnabled ? "SFX On" : "Muted"}
        </button>
        <button
          type="button"
          class="min-h-9 rounded-[var(--radius-control)] border-2 border-line bg-surface text-[11px] font-bold hover:border-line-strong"
          title="Switch Modern / 90s Vintage board"
          onclick={() => setEdition(prefs.edition === "modern" ? "vintage" : "modern")}
        >
          {prefs.edition === "vintage" ? "90s" : "Mod"}
        </button>
        <button
          type="button"
          class="min-h-9 rounded-[var(--radius-control)] border-2 border-line bg-surface text-[11px] font-bold hover:border-line-strong"
          title="Toggle Light / Dark"
          onclick={toggleTheme}
        >
          {prefs.theme === "dark" ? "Dark" : "Light"}
        </button>
      </div>
    </div>
  </aside>

  <!-- CENTER: 11×11 Board + Non-overlapping layered center stage -->
  <section class="w-full max-w-[min(100%,calc(100dvh-5rem))] flex-1 lg:max-w-[min(calc(100dvh-4.75rem),48rem)] xl:max-w-[min(calc(100dvh-4.75rem),53rem)]">
    <MonopolyBoard
      players={gs.players}
      properties={gs.properties}
      currentPlayerId={projected.currentPlayerId}
      {highlightedPositions}
      selectedPositions={[...offerProps, ...requestProps]}
      visualPositions={motion.visualPositions}
      hopTicks={motion.hopTicks}
      tileFx={motion.tileFx}
      shaking={motion.boardShaking}
      onTileClick={handleTileClick}
    >
      {#snippet center()}
        <!-- Public Drama Banner Ribbon (desktop + mobile, never blocks input) -->
        {#if motion.banner}
          {#key motion.banner.id}
            <div class="pointer-events-none absolute inset-x-3 top-2 z-30 flex justify-center lg:top-[5.9rem]">
              <div
                class="gm-toast-pop rounded-[var(--radius-control)] border-2 border-paper-ink px-3 py-1 text-center shadow-lg {motion
                  .banner.tone === 'gold'
                  ? 'bg-amber-300 text-paper-ink'
                  : motion.banner.tone === 'gain'
                    ? 'bg-gain text-white'
                    : motion.banner.tone === 'loss'
                      ? 'bg-loss text-white'
                      : 'bg-accent text-accent-ink'}"
              >
                <div class="font-display text-xs font-extrabold tracking-wide uppercase sm:text-sm">
                  {motion.banner.text}
                </div>
                {#if motion.banner.sub}
                  <div class="font-mono text-[9px] font-bold opacity-90 sm:text-[10px]">
                    {motion.banner.sub}
                  </div>
                {/if}
              </div>
            </div>
          {/key}
        {/if}

        <!-- 3D Flipping Public Mystery Card Reveal -->
        {#if motion.mysteryReveal}
          {#key motion.mysteryReveal.id}
            <button
              type="button"
              class="gm-mystery-flip absolute inset-x-4 top-2 z-40 mx-auto max-w-xs rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-3 text-center text-paper-ink shadow-2xl lg:top-[5.6rem]"
              onclick={() => motion.dismissMysteryReveal()}
              title="Tap to dismiss"
            >
              <div class="font-mono text-[9px] font-extrabold uppercase tracking-widest text-accent">
                ? Mystery · {motion.mysteryReveal.drawerName}
              </div>
              <div class="mt-0.5 font-display text-sm font-bold leading-tight sm:text-base">
                {motion.mysteryReveal.title}
              </div>
              <p class="mt-1 text-[10px] leading-snug opacity-80 sm:text-[11px]">
                {motion.mysteryReveal.description}
              </p>
            </button>
          {/key}
        {/if}
        <!-- Desktop full non-overlapping layered center stage -->
        <div class="hidden h-full flex-col gap-2 p-3 lg:flex">
          <!-- Top strip: compact live feed (last 2 events / chat) + toggle -->
          <div class="flex shrink-0 items-start justify-between gap-2 rounded-[var(--radius-control)] border border-white/15 bg-black/30 px-2.5 py-1.5 text-[11px] leading-snug text-white">
            <div class="min-w-0 flex-1 space-y-0.5">
              {#if stripMode === "events"}
                {#if events.length === 0}
                  <div class="truncate opacity-75">The board is ready.</div>
                {:else}
                  {#each events.slice(-2) as ev, i (ev.seq)}
                    <div class="truncate {i === events.slice(-2).length - 1 ? 'font-semibold text-white' : 'text-[10px] opacity-65'}">
                      {ev.message}
                    </div>
                  {/each}
                {/if}
              {:else if chat.length === 0}
                <div class="truncate opacity-75">No chat messages yet.</div>
              {:else}
                {#each chat.slice(-2) as msg (msg.id)}
                  <div class="truncate"><strong class="text-sky-300">{msg.senderName}:</strong> {msg.text}</div>
                {/each}
              {/if}
            </div>
            <button
              type="button"
              class="shrink-0 rounded border border-white/30 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase hover:bg-white/15"
              onclick={() => (stripMode = stripMode === "events" ? "chat" : "events")}
            >
              {stripMode === "events" ? "Events" : "Chat"}
            </button>
          </div>

          <!-- Always-visible Animated Dice Tray (so rolls visibly tumble even when landing on a Buy/Chance/Auction!) -->
          {#if gs.lastRoll && overlay.kind === "none" && gs.phase.kind !== "reroll_decision"}
            <div class="flex shrink-0 items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-white/10 bg-black/25 px-3 py-1.5">
              <div class="flex items-center gap-1.5">
                <DiceFace value={gs.lastRoll.die1} size={34} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={0} />
                <DiceFace value={gs.lastRoll.die2} size={34} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={55} />
                {#if gs.lastRoll.speedDie}
                  <DiceFace value={gs.lastRoll.speedDie} speed size={34} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={110} />
                {/if}
              </div>
              <div class="font-mono text-[11px] font-bold text-white/90 tabular-nums">
                {#if motion.diceRolling}
                  <span class="text-amber-300">ROLLING…</span>
                {:else}
                  <span>Total {gs.lastRoll.total}</span>
                  {#if gs.lastRoll.isTriple}
                    <span class="ml-1.5 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] text-paper-ink">TRIPLE!</span>
                  {:else if gs.lastRoll.isDoubles}
                    <span class="ml-1.5 rounded bg-sky-400 px-1.5 py-0.5 text-[9px] text-slate-950">DOUBLES!</span>
                  {/if}
                {/if}
              </div>
            </div>
          {/if}

          <!-- Pause vote alert bar (never overlaps stage) -->
          {#if gs.pauseVote}
            <div class="flex shrink-0 items-center justify-between gap-2 rounded border-2 border-amber-400 bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-paper-ink">
              <span>Pause vote ({gs.pauseVote.approvals.length} approved)</span>
              {#if !isSpectator && !gs.pauseVote.approvals.includes(viewerId)}
                <div class="flex gap-1.5">
                  <button type="button" class="rounded bg-gain px-2 py-0.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: true })}>Yes</button>
                  <button type="button" class="rounded bg-loss px-2 py-0.5 text-white" onclick={() => onAction({ kind: "vote_pause", approve: false })}>No</button>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Main Stage: EXACTLY ONE framed paper card at a time -->
          <div class="flex min-h-0 flex-1 items-center justify-center">
            {#if overlay.kind === "deed"}
              {#key `deed-${overlay.position}`}
                <div class="gm-card-enter h-full w-full">
                  <DeedCard
                    space={getSpaceByPos(overlay.position)}
                    properties={gs.properties}
                    players={gs.players}
                    rules={gs.rules}
                    {viewerId}
                    canBuild={projected.eligibility.upgradablePositions.includes(overlay.position)}
                    canSell={projected.eligibility.sellablePositions.includes(overlay.position)}
                    canMortgage={projected.eligibility.mortgageablePositions.includes(overlay.position)}
                    canUnmortgage={projected.eligibility.unmortgageablePositions.includes(overlay.position)}
                    {onAction}
                    onClose={() => (overlay = { kind: "none" })}
                  />
                </div>
              {/key}
            {:else if overlay.kind === "properties"}
              <div class="gm-card-enter h-full w-full">
                <PropertiesPanel
                  {viewerId}
                  properties={gs.properties}
                  onInspect={(pos) => (overlay = { kind: "deed", position: pos })}
                  onClose={() => (overlay = { kind: "none" })}
                />
              </div>
            {:else if overlay.kind === "manage"}
              <div class="gm-card-enter h-full w-full">
                <ManagePanel
                  initialTab={overlay.tab}
                  {viewerId}
                  properties={gs.properties}
                  rules={gs.rules}
                  upgradablePositions={projected.eligibility.upgradablePositions}
                  sellablePositions={projected.eligibility.sellablePositions}
                  mortgageablePositions={projected.eligibility.mortgageablePositions}
                  unmortgageablePositions={projected.eligibility.unmortgageablePositions}
                  {onAction}
                  onClose={() => (overlay = { kind: "none" })}
                />
              </div>
            {:else if overlay.kind === "trade"}
              <div class="gm-card-enter h-full w-full">
                <TradePanel
                  {viewerId}
                  players={gs.players}
                  properties={gs.properties}
                  pendingTrades={gs.pendingTrades}
                  bind:offerProps
                  bind:requestProps
                  bind:targetId={tradeTargetId}
                  {onAction}
                  onClose={() => (overlay = { kind: "none" })}
                />
              </div>
            {:else if overlay.kind === "surrender"}
              <div class="gm-card-enter flex h-full w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-loss bg-paper p-5 text-center text-paper-ink">
                <h3 class="font-display text-xl font-bold text-loss">Surrender Match?</h3>
                <p class="text-xs opacity-80">You'll go bankrupt immediately and forfeit remaining turns.</p>
                <div class="flex gap-2">
                  <button type="button" class="min-h-10 rounded border-2 border-paper-ink bg-loss px-4 text-xs font-bold text-white" onclick={() => { onAction({ kind: "surrender" }); overlay = { kind: "none" }; }}>Confirm Surrender</button>
                  <button type="button" class="min-h-10 rounded border-2 border-paper-ink bg-white px-4 text-xs font-bold" onclick={() => (overlay = { kind: "none" })}>Cancel</button>
                </div>
              </div>
            {:else if overlay.kind === "rules"}
              <div class="gm-card-enter h-full w-full">
                <RulesPanel rules={gs.rules} onClose={() => (overlay = { kind: "none" })} />
              </div>
            {:else if overlay.kind === "log"}
              <div class="gm-card-enter flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
                <div class="flex items-center justify-between border-b-2 border-paper-rule px-3.5 py-2.5">
                  <h3 class="font-display text-lg font-bold">Game Log &amp; Chat</h3>
                  <button type="button" class="flex h-8 w-8 items-center justify-center rounded border-2 border-paper-rule text-xs font-bold" onclick={() => (overlay = { kind: "none" })}>✕</button>
                </div>
                <div class="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
                  {#each events.slice(-40).reverse() as ev (ev.seq)}
                    <div class="border-b border-paper-rule/50 pb-1">{ev.message}</div>
                  {/each}
                </div>
              </div>
            {:else if overlay.kind === "sandbox" && room.isDevSandbox}
              <div class="gm-card-enter flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-loss bg-paper text-paper-ink">
                <div class="flex items-center justify-between border-b-2 border-paper-rule px-3 py-2">
                  <h3 class="font-display text-base font-bold text-loss">Sandbox God-Controls</h3>
                  <button type="button" class="h-7 w-7 rounded border border-paper-rule text-xs font-bold" onclick={() => (overlay = { kind: "none" })}>✕</button>
                </div>
                <div class="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
                  <div class="flex gap-1.5">
                    <select bind:value={sbCardId} class="min-h-8 flex-1 rounded border border-paper-ink bg-white px-2 text-xs">
                      {#each Object.values(CHANCE_CARDS) as c}
                        <option value={c.id}>{c.title}</option>
                      {/each}
                    </select>
                    <button type="button" class="min-h-8 rounded border border-paper-ink bg-paper-ink px-2.5 font-bold text-paper" onclick={() => onSandboxAction({ cmd: "force_mystery", cardId: sbCardId })}>Stack Top</button>
                  </div>
                  <div class="flex gap-1.5">
                    <input type="number" bind:value={sbCash} class="min-h-8 flex-1 rounded border border-paper-ink bg-white px-2 font-mono text-xs" />
                    <button type="button" class="min-h-8 rounded border border-paper-ink bg-gain px-2.5 font-bold text-white" onclick={() => onSandboxAction({ cmd: "set_cash", playerId: projected.currentPlayerId, cash: Number(sbCash) })}>Set Cash</button>
                  </div>
                  <div class="flex gap-1.5">
                    <input type="number" min="0" max="39" bind:value={sbTile} class="min-h-8 w-16 rounded border border-paper-ink bg-white px-2 font-mono text-xs" />
                    <button type="button" class="min-h-8 flex-1 rounded border border-paper-ink bg-accent px-2.5 font-bold text-accent-ink" onclick={() => onSandboxAction({ cmd: "teleport", playerId: projected.currentPlayerId, position: Number(sbTile) })}>Teleport Current</button>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button type="button" class="min-h-8 rounded border border-paper-ink bg-amber-300 font-bold" onclick={() => onSandboxAction({ cmd: "grant_reroll", playerId: projected.currentPlayerId })}>Give ⚡ Reroll</button>
                    <button type="button" class="min-h-8 rounded border border-paper-ink bg-white font-bold" onclick={() => onSandboxAction({ cmd: "end_go_salary" })}>End GO Salary</button>
                  </div>
                </div>
              </div>
            {:else}
              <PhaseCard
                state={gs}
                {viewerId}
                {isSpectator}
                {isHost}
                {nowMs}
                lastRevealedCard={projected.lastRevealedCard}
                diceRolling={motion.diceRolling}
                diceSettleKey={motion.diceSettleKey}
                {onAction}
                {onLobbyAction}
                onOpenManage={(tab) => (overlay = { kind: "manage", tab })}
              />
            {/if}
          </div>

          <!-- Bottom strip: NEVER covered chat input -->
          <form class="flex shrink-0 gap-1.5" onsubmit={submitChat}>
            <input
              type="text"
              maxlength="300"
              placeholder="Chat with the table…"
              bind:value={chatInput}
              class="min-h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-white/25 bg-black/35 px-2.5 text-xs text-white placeholder:text-white/50 focus-visible:border-accent focus-visible:outline-none"
            />
            <button
              type="submit"
              class="min-h-9 shrink-0 rounded-[var(--radius-control)] border border-white/30 bg-accent px-3 text-xs font-bold text-accent-ink"
            >
              Send
            </button>
          </form>
        </div>

        <!-- Mobile compact board cavity (full interactive cards live in bottom sheet!) -->
        <div class="flex h-full flex-col items-center justify-center gap-1.5 p-2 text-center text-white lg:hidden">
          <div class="font-mono text-[10px] font-bold uppercase tracking-wider opacity-80">
            {gs.rules.mode} · R{gs.round}
          </div>
          <div class="rounded border-2 border-paper-ink bg-paper px-3 py-1.5 text-xs font-bold text-paper-ink">
            {gs.phase.kind === "game_over"
              ? "Match Complete"
              : isMyTurn
                ? "● Your turn!"
                : `${gs.players[gs.currentPlayerIndex]?.name ?? ""}'s turn`}
          </div>
          {#if gs.lastRoll}
            <div class="flex items-center justify-center gap-1 pt-0.5">
              <DiceFace value={gs.lastRoll.die1} size={26} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={0} />
              <DiceFace value={gs.lastRoll.die2} size={26} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={55} />
              {#if gs.lastRoll.speedDie}
                <DiceFace value={gs.lastRoll.speedDie} speed size={26} rolling={motion.diceRolling} settleKey={motion.diceSettleKey} delayMs={110} />
              {/if}
            </div>
          {/if}
          <button
            type="button"
            class="mt-1 min-h-8 rounded border border-white/40 bg-accent px-3 text-[11px] font-bold text-accent-ink"
            onclick={() => {
              overlay = { kind: "none" };
              mobileSheetOpen = true;
            }}
          >
            Open Action Card
          </button>
        </div>
      {/snippet}
    </MonopolyBoard>
    <!-- Inline Mobile Quick-Action Bar (play Roll/Buy/End Turn without needing a sheet!) -->
    <div class="mt-3 space-y-2 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface p-2.5 lg:hidden">
      <div class="flex items-center justify-between gap-2 text-[11px]">
        <span class="truncate text-muted">{events[events.length - 1]?.message ?? "The board is ready."}</span>
        <span class="shrink-0 font-mono text-[10px] font-bold text-foreground">R{gs.round}</span>
      </div>

      {#if isMyTurn && gs.phase.kind === "pre_roll"}
        <button
          type="button"
          class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink text-sm font-bold text-paper active:scale-[0.98]"
          onclick={() => onAction({ kind: "roll" })}
        >
          Roll Dice
        </button>
      {:else if isMyTurn && gs.phase.kind === "post_roll"}
        <button
          type="button"
          class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-sm font-bold text-white active:scale-[0.98]"
          onclick={() => onAction({ kind: "end_turn" })}
        >
          {gs.extraTurnGranted ? "Roll Again (Doubles)" : "End Turn"}
        </button>
      {:else if !isSpectator && gs.phase.kind === "buy_decision" && gs.phase.playerId === viewerId}
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={(me?.cash ?? 0) < gs.phase.price}
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white disabled:opacity-40"
            onclick={() => onAction({ kind: "buy" })}
          >
            Buy {fmtCash(gs.phase.price)}
          </button>
          <button
            type="button"
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper text-xs font-bold text-paper-ink"
            onclick={() => onAction({ kind: "decline" })}
          >
            Auction
          </button>
        </div>
      {:else}
        <button
          type="button"
          class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-accent text-xs font-bold text-accent-ink"
          onclick={() => {
            overlay = { kind: "none" };
            mobileSheetOpen = true;
          }}
        >
          {gs.phase.kind === "game_over"
            ? "View Match Results"
            : gs.phase.kind === "auction"
              ? "🔨 Open Live Auction"
              : gs.phase.kind === "reroll_decision"
                ? "⚡ Keep or Reroll!"
                : gs.phase.kind === "mystery_choice"
                  ? "? Pick Mystery Target"
                  : gs.phase.kind === "debt"
                    ? "Resolve Debt"
                    : isMyTurn
                      ? "Open Turn Options"
                      : `View ${gs.players[gs.currentPlayerIndex]?.name ?? "Table"}`}
        </button>
      {/if}
    </div>
  </section>

  <!-- RIGHT ACTION RAIL (Desktop): Always-visible tools & live badges -->
  <aside class="hidden w-48 shrink-0 flex-col gap-2 lg:flex xl:w-56">
    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'properties'
        ? 'border-accent bg-accent text-accent-ink'
        : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "properties" })}
    >
      <span>Properties</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">{myOwnedCount}</span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'manage' && overlay.tab === 'build'
        ? 'border-accent bg-accent text-accent-ink'
        : projected.eligibility.upgradablePositions.length > 0
          ? 'border-gain bg-gain/15 text-foreground hover:bg-gain/25'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "manage", tab: "build" })}
    >
      <span>Build / Sell</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {projected.eligibility.upgradablePositions.length}
      </span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'manage' && overlay.tab === 'mortgage'
        ? 'border-accent bg-accent text-accent-ink'
        : hasUrgentMortgage
          ? 'border-loss bg-loss/20 text-foreground animate-pulse'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "manage", tab: "mortgage" })}
    >
      <span>Mortgage</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {myMortgages.length}
      </span>
    </button>

    <button
      type="button"
      class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 px-3.5 text-sm font-bold transition-colors {overlay.kind === 'trade'
        ? 'border-accent bg-accent text-accent-ink'
        : incomingTradesCount > 0
          ? 'border-amber-400 bg-amber-400/20 text-foreground'
          : 'border-line-strong bg-surface hover:bg-surface-2'}"
      onclick={() => openOverlay({ kind: "trade" })}
    >
      <span>⇄ Trade</span>
      <span class="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs tabular-nums">
        {incomingTradesCount}
      </span>
    </button>

    <div class="my-1 border-t border-line"></div>

    <button
      type="button"
      class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-line bg-surface px-3.5 text-left text-xs font-bold hover:border-line-strong"
      onclick={() => openOverlay({ kind: "rules" })}
    >
      Rules Reference
    </button>
    <button
      type="button"
      class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-line bg-surface px-3.5 text-left text-xs font-bold hover:border-line-strong"
      onclick={() => openOverlay({ kind: "log" })}
    >
      Event Log ({events.length})
    </button>
    {#if room.isDevSandbox}
      <button
        type="button"
        class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-3.5 text-left text-xs font-bold text-loss hover:bg-loss/20"
        onclick={() => openOverlay({ kind: "sandbox" })}
      >
        Sandbox Tools
      </button>
    {/if}
    {#if !isSpectator && me && !me.bankrupt && gs.phase.kind !== "game_over"}
      <button
        type="button"
        class="mt-2 min-h-9 w-full rounded-[var(--radius-control)] border border-loss/50 px-3 text-xs font-bold text-loss hover:bg-loss/10"
        onclick={() => openOverlay({ kind: "surrender" })}
      >
        Surrender
      </button>
    {/if}
  </aside>
</div>

<!-- MOBILE INLINE ACTION CARD + BOTTOM SHEET + STICKY BOTTOM DOCK -->
{#if mobileSheetOpen}
  <div
    class="gm-backdrop-in fixed inset-0 z-40 flex items-end bg-black/55 p-2 pb-[4.25rem] lg:hidden"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) mobileSheetOpen = false;
    }}
  >
    <div class="gm-sheet-up flex max-h-[68dvh] w-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-paper shadow-2xl">
      <button
        type="button"
        aria-label="Close sheet"
        class="flex shrink-0 items-center justify-center bg-paper py-1.5"
        onclick={() => (mobileSheetOpen = false)}
      >
        <span class="h-1 w-10 rounded-full bg-paper-ink/30"></span>
      </button>
      <div class="min-h-0 flex-1 overflow-y-auto">
      {#if overlay.kind === "deed"}
        <DeedCard
          space={getSpaceByPos(overlay.position)}
          properties={gs.properties}
          players={gs.players}
          rules={gs.rules}
          {viewerId}
          canBuild={projected.eligibility.upgradablePositions.includes(overlay.position)}
          canSell={projected.eligibility.sellablePositions.includes(overlay.position)}
          canMortgage={projected.eligibility.mortgageablePositions.includes(overlay.position)}
          canUnmortgage={projected.eligibility.unmortgageablePositions.includes(overlay.position)}
          {onAction}
          onClose={() => (mobileSheetOpen = false)}
        />
      {:else if overlay.kind === "properties"}
        <PropertiesPanel
          {viewerId}
          properties={gs.properties}
          onInspect={(pos) => (overlay = { kind: "deed", position: pos })}
          onClose={() => (mobileSheetOpen = false)}
        />
      {:else if overlay.kind === "manage"}
        <ManagePanel
          initialTab={overlay.tab}
          {viewerId}
          properties={gs.properties}
          rules={gs.rules}
          upgradablePositions={projected.eligibility.upgradablePositions}
          sellablePositions={projected.eligibility.sellablePositions}
          mortgageablePositions={projected.eligibility.mortgageablePositions}
          unmortgageablePositions={projected.eligibility.unmortgageablePositions}
          {onAction}
          onClose={() => (mobileSheetOpen = false)}
        />
      {:else if overlay.kind === "trade"}
        <TradePanel
          {viewerId}
          players={gs.players}
          properties={gs.properties}
          pendingTrades={gs.pendingTrades}
          bind:offerProps
          bind:requestProps
          bind:targetId={tradeTargetId}
          {onAction}
          onClose={() => (mobileSheetOpen = false)}
        />
      {:else if overlay.kind === "surrender"}
        <div class="flex h-full flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-loss bg-paper p-5 text-center text-paper-ink">
          <h3 class="font-display text-xl font-bold text-loss">Surrender Match?</h3>
          <p class="text-xs opacity-80">You'll go bankrupt immediately and forfeit remaining turns.</p>
          <div class="flex gap-2">
            <button type="button" class="min-h-10 rounded border-2 border-paper-ink bg-loss px-4 text-xs font-bold text-white" onclick={() => { onAction({ kind: "surrender" }); overlay = { kind: "none" }; mobileSheetOpen = false; }}>Confirm Surrender</button>
            <button type="button" class="min-h-10 rounded border-2 border-paper-ink bg-white px-4 text-xs font-bold" onclick={() => (mobileSheetOpen = false)}>Cancel</button>
          </div>
        </div>
      {:else if overlay.kind === "rules"}
        <RulesPanel rules={gs.rules} onClose={() => (mobileSheetOpen = false)} />
      {:else if overlay.kind === "log"}
        <div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
          <div class="flex items-center justify-between border-b-2 border-paper-rule px-3.5 py-2.5">
            <h3 class="font-display text-lg font-bold">Chat &amp; Log</h3>
            <div class="flex items-center gap-1.5">
              <button type="button" class="min-h-8 rounded border border-paper-rule px-2 text-[10px] font-bold" onclick={() => setEdition(prefs.edition === "modern" ? "vintage" : "modern")}>{prefs.edition === "vintage" ? "90s" : "Mod"}</button>
              <button type="button" class="min-h-8 rounded border border-paper-rule px-2 text-[10px] font-bold" onclick={() => (sfxEnabled = !sfxEnabled)}>{sfxEnabled ? "SFX" : "Mute"}</button>
              <button type="button" class="min-h-8 rounded border border-paper-rule px-2 text-[10px] font-bold" onclick={() => (overlay = { kind: "rules" })}>Rules</button>
              <button type="button" class="h-8 w-8 rounded border-2 border-paper-rule text-xs font-bold" onclick={() => (mobileSheetOpen = false)}>✕</button>
            </div>
          </div>
          {#if !isSpectator && me && !me.bankrupt && gs.phase.kind !== "game_over"}
            <div class="flex gap-2 border-b border-paper-rule bg-paper-rule/20 px-3 py-1.5">
              {#if !gs.paused}
                <button type="button" class="min-h-8 flex-1 rounded border border-paper-ink bg-white text-[11px] font-bold" onclick={() => onAction({ kind: "request_pause" })}>⏸ Pause</button>
              {/if}
              <button type="button" class="min-h-8 flex-1 rounded border border-loss bg-loss/10 text-[11px] font-bold text-loss" onclick={() => (overlay = { kind: "surrender" })}>Surrender</button>
            </div>
          {/if}
          <div class="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
            {#each events.slice(-20).reverse() as ev (ev.seq)}
              <div class="border-b border-paper-rule/40 pb-1">{ev.message}</div>
            {/each}
            {#each chat.slice(-20) as msg (msg.id)}
              <div><strong>{msg.senderName}:</strong> {msg.text}</div>
            {/each}
          </div>
          <form class="flex gap-2 border-t border-paper-rule p-2.5" onsubmit={submitChat}>
            <input type="text" maxlength="300" placeholder="Message…" bind:value={chatInput} class="min-h-10 flex-1 rounded border-2 border-paper-ink bg-white px-2.5 text-xs" />
            <button type="submit" class="min-h-10 rounded border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper">Send</button>
          </form>
        </div>
      {:else}
        <PhaseCard
          state={gs}
          {viewerId}
          {isSpectator}
          {isHost}
          {nowMs}
          lastRevealedCard={projected.lastRevealedCard}
          diceRolling={motion.diceRolling}
          diceSettleKey={motion.diceSettleKey}
          {onAction}
          {onLobbyAction}
          onOpenManage={(tab) => (overlay = { kind: "manage", tab })}
        />
      {/if}
      </div>
    </div>
  </div>
{/if}

<nav
  aria-label="Game tools"
  class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t-2 border-line-strong bg-surface/95 backdrop-blur lg:hidden"
>
  <button
    type="button"
    class="flex min-h-14 flex-col items-center justify-center text-[10px] font-bold"
    onclick={() => openOverlay({ kind: "properties" })}
  >
    <span class="font-mono text-xs">{myOwnedCount}</span>
    <span>Props</span>
  </button>
  <button
    type="button"
    class="flex min-h-14 flex-col items-center justify-center text-[10px] font-bold {projected.eligibility.upgradablePositions.length > 0 ? 'text-gain' : ''}"
    onclick={() => openOverlay({ kind: "manage", tab: "build" })}
  >
    <span class="font-mono text-xs">{projected.eligibility.upgradablePositions.length}</span>
    <span>Build</span>
  </button>
  <button
    type="button"
    class="flex min-h-14 flex-col items-center justify-center text-[10px] font-bold {hasUrgentMortgage ? 'text-loss' : ''}"
    onclick={() => openOverlay({ kind: "manage", tab: "mortgage" })}
  >
    <span class="font-mono text-xs">{myMortgages.length}</span>
    <span>Mort</span>
  </button>
  <button
    type="button"
    class="flex min-h-14 flex-col items-center justify-center text-[10px] font-bold {incomingTradesCount > 0 ? 'text-amber-400' : ''}"
    onclick={() => openOverlay({ kind: "trade" })}
  >
    <span class="font-mono text-xs">{incomingTradesCount}</span>
    <span>Trade</span>
  </button>
  <button
    type="button"
    class="flex min-h-14 flex-col items-center justify-center text-[10px] font-bold"
    onclick={() => openOverlay({ kind: "log" })}
  >
    <span class="font-mono text-xs">≡</span>
    <span>Chat</span>
  </button>
</nav>

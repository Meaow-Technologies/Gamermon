<script lang="ts">
  import {
    CHANCE_CARDS,
    getCompany,
    getNetWorth,
    type GameState,
  } from "@gamermon/monopoly-engine";
  import { fmtCash, fmtClock } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import DiceFace from "./art/DiceFace.svelte";

  let {
    state: gs,
    viewerId,
    isSpectator,
    isHost,
    nowMs,
    lastRevealedCard,
    diceRolling = false,
    diceSettleKey = 0,
    onAction,
    onLobbyAction,
    onOpenManage,
  }: {
    state: Omit<GameState, "diceBag" | "chanceDeck" | "chanceDiscard">;
    viewerId: string;
    isSpectator: boolean;
    isHost: boolean;
    nowMs: number;
    lastRevealedCard: { cardId: string; title: string; description: string } | null;
    diceRolling?: boolean;
    diceSettleKey?: number;
    onAction: (action: Record<string, unknown>) => void;
    onLobbyAction: (action: Record<string, unknown>) => void;
    onOpenManage: (tab: "sell" | "mortgage") => void;
  } = $props();

  const phase = $derived(gs.phase);
  const current = $derived(gs.players[gs.currentPlayerIndex]!);
  const me = $derived(gs.players.find((p) => p.id === viewerId));
  const isMyTurn = $derived(!isSpectator && current.id === viewerId);

  let casinoPicks = $state<number[]>([3]);
  let customBid = $state<number>(0);

  $effect(() => {
    if (phase.kind === "auction") {
      const minInc = Math.min(...phase.increments);
      const minNext = phase.hasBid ? phase.currentBid + minInc : phase.openingBid;
      if (customBid < minNext) customBid = minNext;
    }
  });

  function toggleCasinoPick(n: number): void {
    if (casinoPicks.includes(n)) {
      if (casinoPicks.length > 1) casinoPicks = casinoPicks.filter((x) => x !== n);
    } else if (casinoPicks.length < 3) {
      casinoPicks = [...casinoPicks, n].sort((a, b) => a - b);
    }
  }

  const standings = $derived(
    [...gs.players].sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return getNetWorth(b, gs.properties) - getNetWorth(a, gs.properties);
    }),
  );

  // Derived phase helpers (keeps template completely free of deprecated @const tags)
  const rerollView = $derived(
    phase.kind === "reroll_decision"
      ? {
          isActor: !isSpectator && phase.playerId === viewerId,
          leftMs: Math.max(0, phase.deadlineMs - nowMs),
          phase,
        }
      : null,
  );

  const buyView = $derived(
    phase.kind === "buy_decision"
      ? {
          company: getCompany(phase.position),
          isActor: !isSpectator && phase.playerId === viewerId,
          canAfford: (me?.cash ?? 0) >= phase.price,
          opening: Math.max(1, Math.round(phase.price * gs.rules.auctionOpeningPriceRatio)),
          phase,
        }
      : null,
  );

  const auctionView = $derived.by(() => {
    if (phase.kind !== "auction") return null;
    const bidderId = phase.eligibleOrder[phase.currentBidderIndex];
    const minNext = phase.hasBid ? phase.currentBid + Math.min(...phase.increments) : phase.openingBid;
    return {
      company: getCompany(phase.position),
      bidderName: gs.players.find((p) => p.id === bidderId)?.name ?? "—",
      highestName: gs.players.find((p) => p.id === phase.highestBidderId)?.name ?? "?",
      isMyBid: !isSpectator && bidderId === viewerId,
      leftMs: phase.deadlineMs ? Math.max(0, phase.deadlineMs - nowMs) : 0,
      minNext,
      incrementButtons: phase.increments.map((inc) => ({
        inc,
        total: phase.currentBid + inc,
        affordable: (me?.cash ?? 0) >= phase.currentBid + inc,
      })),
      phase,
    };
  });

  const casinoView = $derived(
    phase.kind === "casino"
      ? {
          isActor: !isSpectator && phase.playerId === viewerId,
          canAfford: (me?.cash ?? 0) >= phase.betAmount,
          phase,
        }
      : null,
  );

  const mysteryView = $derived(
    phase.kind === "mystery_choice"
      ? {
          card: CHANCE_CARDS[phase.cardId],
          isActor: !isSpectator && phase.playerId === viewerId,
          playerOptions: phase.eligiblePlayerIds.map((id) => ({
            id,
            name: gs.players.find((p) => p.id === id)?.name ?? "?",
          })),
          positionOptions: phase.eligiblePositions.map((pos) => ({
            pos,
            name: getCompany(pos).name,
            level: gs.properties[pos]?.buildingLevel ?? 0,
          })),
          phase,
        }
      : null,
  );

  const debtView = $derived(
    phase.kind === "debt"
      ? {
          debtorCash: gs.players.find((p) => p.id === phase.debtorId)?.cash ?? 0,
          isDebtor: !isSpectator && phase.debtorId === viewerId,
          leftMs: phase.deadlineMs ? Math.max(0, phase.deadlineMs - nowMs) : 0,
          phase,
        }
      : null,
  );

  // Changes only when a distinct phase card is dealt (keeps pre_roll -> post_roll continuous so dice never restart mid-tumble)
  const cardTransitionKey = $derived(
    gs.paused
      ? "paused"
      : phase.kind === "pre_roll" || phase.kind === "post_roll" || phase.kind === "jail_turn"
        ? `turn-${gs.currentPlayerIndex}`
        : phase.kind === "buy_decision"
          ? `buy-${phase.position}`
          : phase.kind === "auction"
            ? `auction-${phase.position}`
            : phase.kind === "mystery_choice"
              ? `mystery-${phase.cardId}`
              : phase.kind === "debt"
                ? `debt-${phase.debtorId}-${phase.amountOwed}`
                : phase.kind === "game_over"
                  ? "game_over"
                  : `${phase.kind}-${gs.currentPlayerIndex}`,
  );
</script>

<div class="retro-shadow flex h-full flex-col justify-center gap-3 overflow-y-auto rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-3.5 text-center text-paper-ink sm:p-5">
  {#key cardTransitionKey}
  <div class="gm-phase-content-in space-y-3">
  {#if gs.paused}
    <div class="space-y-2.5">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-amber-700">
        Game Paused
      </div>
      <p class="text-sm font-semibold">
        Waiting for all active players to confirm resume ({gs.resumeConfirmations.length} ready).
      </p>
      {#if !isSpectator && !gs.resumeConfirmations.includes(viewerId)}
        <button type="button" class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-4 text-sm font-bold text-white" onclick={() => onAction({ kind: "confirm_resume" })}>
          Ready to Resume
        </button>
      {/if}
    </div>
  {:else if phase.kind === "game_over"}
    <div class="space-y-3">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-gain">Match Complete</div>
      <h2 class="font-display text-2xl font-bold">{standings[0]?.name ?? "Winner"} wins!</h2>
      <div class="space-y-1 text-left font-mono text-xs tabular-nums">
        {#each standings as p, i (p.id)}
          <div class="flex items-center justify-between rounded border border-paper-rule bg-white/70 px-2.5 py-1.5 {i === 0 ? 'border-gain font-bold' : ''}">
            <span>#{i + 1} {p.name}</span>
            <span>{p.bankrupt ? "Bankrupt" : fmtCash(getNetWorth(p, gs.properties))}</span>
          </div>
        {/each}
      </div>
      {#if isHost}
        <button type="button" class="min-h-11 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-sm font-bold text-paper" onclick={() => onLobbyAction({ kind: "rematch" })}>
          Return to Lobby for Rematch
        </button>
      {/if}
    </div>
  {:else if rerollView}
    <div class="space-y-3">
      <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-amber-700">
        ⚡ Push Your Luck · {fmtClock(rerollView.leftMs)}
      </div>
      <div class="flex items-center justify-center gap-2">
        <DiceFace value={rerollView.phase.roll.die1} size={46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={0} />
        <DiceFace value={rerollView.phase.roll.die2} size={46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={55} />
        {#if rerollView.phase.roll.speedDie}
          <DiceFace value={rerollView.phase.roll.speedDie} speed size={46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={110} />
        {/if}
      </div>
      <h3 class="font-display text-xl font-bold">
        {#if rerollView.phase.isJailRoll}
          {rerollView.phase.roll.isDoubles
            ? `Doubles (${rerollView.phase.roll.die1}+${rerollView.phase.roll.die2})!`
            : `Rolled ${rerollView.phase.roll.die1}+${rerollView.phase.roll.die2} (No Doubles)`}
        {:else}
          Rolled {rerollView.phase.roll.total}!
        {/if}
      </h3>
      {#if rerollView.isActor}
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-3 text-sm font-bold text-white" onclick={() => onAction({ kind: "accept_roll" })}>
            {#if rerollView.phase.isJailRoll}
              {rerollView.phase.roll.isDoubles ? "Escape!" : "Keep (Stay)"}
            {:else}
              Move ({rerollView.phase.roll.total})
            {/if}
          </button>
          <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-3 text-sm font-bold text-paper-ink" onclick={() => onAction({ kind: "use_reroll" })}>
            Reroll (-1 ⚡)
          </button>
        </div>
      {:else}
        <p class="text-xs opacity-75">Waiting for {current.name} to keep or reroll…</p>
      {/if}
    </div>
  {:else if buyView}
    <div class="space-y-3">
      <div class="mx-auto inline-flex items-center gap-1.5 rounded border border-paper-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white" style="background: var(--sector-{buyView.company.group})">
        {buyView.company.profile.sector}
      </div>
      <div class="flex justify-center"><CompanyEmblem space={buyView.company} size={46} /></div>
      <div>
        <h3 class="font-display text-2xl font-bold leading-tight">{buyView.company.name}</h3>
        <div class="mt-0.5 font-mono text-2xl font-extrabold tabular-nums">{fmtCash(buyView.phase.price)}</div>
        <p class="text-[11px] opacity-70">Declining opens auction at {fmtCash(buyView.opening)} (10%)</p>
      </div>
      {#if buyView.isActor}
        <div class="grid grid-cols-2 gap-2">
          <button type="button" disabled={!buyView.canAfford} class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-3 text-sm font-bold text-white disabled:opacity-40" onclick={() => onAction({ kind: "buy" })}>
            Buy {fmtCash(buyView.phase.price)}
          </button>
          <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-sm font-bold" onclick={() => onAction({ kind: "decline" })}>
            Decline (Auction)
          </button>
        </div>
      {:else}
        <p class="text-xs opacity-75">Waiting for {current.name} to buy or auction…</p>
      {/if}
    </div>
  {:else if auctionView}
    <div class="space-y-2.5">
      <div class="flex items-center justify-between font-mono text-[10px] font-bold uppercase">
        <span class="rounded bg-amber-300 px-2 py-0.5">🔨 Auction</span>
        <span class="tabular-nums text-loss">{fmtClock(auctionView.leftMs)}</span>
      </div>
      <h3 class="font-display text-xl font-bold leading-tight">{auctionView.company.name}</h3>
      <div class="font-mono text-2xl font-extrabold tabular-nums">{fmtCash(auctionView.phase.currentBid)}</div>
      <div class="text-[11px] opacity-80">
        {auctionView.phase.hasBid ? `Highest: ${auctionView.highestName}` : `Opening bid: ${fmtCash(auctionView.phase.openingBid)}`}
        · Turn: <strong>{auctionView.bidderName}</strong>
      </div>
      {#if auctionView.isMyBid}
        {#if !auctionView.phase.hasBid}
          <button type="button" disabled={(me?.cash ?? 0) < auctionView.phase.openingBid} class="min-h-10 w-full rounded border-2 border-paper-ink bg-gain text-xs font-bold text-white disabled:opacity-40" onclick={() => onAction({ kind: "auction_bid", amount: auctionView.phase.openingBid })}>
            Bid opening {fmtCash(auctionView.phase.openingBid)}
          </button>
        {/if}
        <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {#each auctionView.incrementButtons as b (b.inc)}
            <button type="button" disabled={!b.affordable} class="min-h-10 rounded border-2 border-paper-ink bg-white font-mono text-[11px] font-bold hover:bg-paper-rule/40 disabled:opacity-40" onclick={() => onAction({ kind: "auction_bid", increment: b.inc })}>
              +${b.inc} ({fmtCash(b.total)})
            </button>
          {/each}
        </div>
        <div class="flex gap-1.5">
          <input type="number" min={auctionView.minNext} max={me?.cash ?? 0} bind:value={customBid} placeholder="Custom $" class="min-h-9 min-w-0 flex-1 rounded border-2 border-paper-ink bg-white px-2 font-mono text-xs tabular-nums" />
          <button type="button" disabled={Number(customBid) < auctionView.minNext || Number(customBid) > (me?.cash ?? 0)} class="min-h-9 rounded border-2 border-paper-ink bg-accent px-3 text-xs font-bold text-accent-ink disabled:opacity-40" onclick={() => onAction({ kind: "auction_bid", amount: Number(customBid) })}>
            Bid
          </button>
          <button type="button" class="min-h-9 rounded border-2 border-paper-ink bg-loss px-3 text-xs font-bold text-white" onclick={() => onAction({ kind: "auction_pass" })}>
            Pass
          </button>
        </div>
      {/if}
    </div>
  {:else if casinoView}
    <div class="space-y-3">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-purple-700">
        🎰 Casino · Jackpot {fmtCash(gs.casinoJackpot)}
      </div>
      <p class="text-xs opacity-80">
        Bet {fmtCash(casinoView.phase.betAmount)} · Pick 1–3 numbers (1–6). Pays {6 / casinoPicks.length}× on match + 1-in-20 jackpot!
      </p>
      <div class="grid grid-cols-6 gap-1.5">
        {#each [1, 2, 3, 4, 5, 6] as n (n)}
          <button type="button" disabled={!casinoView.isActor} class="min-h-10 rounded border-2 font-mono text-sm font-bold {casinoPicks.includes(n) ? 'border-paper-ink bg-purple-700 text-white' : 'border-paper-rule bg-white'}" onclick={() => toggleCasinoPick(n)}>
            {n}
          </button>
        {/each}
      </div>
      {#if casinoView.isActor}
        <div class="grid grid-cols-2 gap-2">
          <button type="button" disabled={!casinoView.canAfford} class="min-h-11 rounded border-2 border-paper-ink bg-purple-700 text-sm font-bold text-white disabled:opacity-40" onclick={() => onAction({ kind: "casino_play", picks: casinoPicks })}>
            Play {fmtCash(casinoView.phase.betAmount)}
          </button>
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-white text-sm font-bold" onclick={() => onAction({ kind: "casino_skip" })}>
            Skip
          </button>
        </div>
      {/if}
    </div>
  {:else if mysteryView}
    <div class="space-y-2.5">
      <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-accent">
        ? Mystery Card · Public Reveal
      </div>
      <h3 class="font-display text-xl font-bold leading-tight">{mysteryView.card.title}</h3>
      <p class="text-xs opacity-80">{mysteryView.card.description}</p>
      {#if mysteryView.isActor}
        {#if mysteryView.phase.cardId === "shared_cash_gift"}
          <div class="flex flex-wrap justify-center gap-2 pt-1">
            {#each mysteryView.playerOptions as opt (opt.id)}
              <button type="button" class="min-h-10 rounded border-2 border-paper-ink bg-gain px-3 text-xs font-bold text-white" onclick={() => onAction({ kind: "mystery_choice", targetPlayerId: opt.id })}>
                Gift with {opt.name}
              </button>
            {/each}
          </div>
        {:else}
          <p class="font-mono text-[10px] font-bold text-amber-800">Tap a glowing tile on the board, or pick below:</p>
          <div class="flex max-h-28 flex-wrap justify-center gap-1.5 overflow-y-auto">
            {#each mysteryView.positionOptions as opt (opt.pos)}
              <button type="button" class="min-h-9 rounded border-2 border-paper-ink bg-white px-2.5 text-xs font-bold hover:bg-amber-200" onclick={() => onAction({ kind: "mystery_choice", position: opt.pos })}>
                {opt.name} (Lv {opt.level})
              </button>
            {/each}
          </div>
        {/if}
      {:else}
        <p class="text-xs opacity-70">Waiting for {current.name} to choose a target…</p>
      {/if}
    </div>
  {:else if phase.kind === "speed_bus_choice"}
    <div class="space-y-3">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-indigo-700">Speed Die: BUS!</div>
      <p class="text-xs opacity-80">Choose how many steps to move:</p>
      {#if !isSpectator && phase.playerId === viewerId}
        <div class="grid grid-cols-3 gap-2">
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-white font-mono text-sm font-bold" onclick={() => onAction({ kind: "bus_choice", choice: "die1" })}>{phase.die1}</button>
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-white font-mono text-sm font-bold" onclick={() => onAction({ kind: "bus_choice", choice: "die2" })}>{phase.die2}</button>
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-gain font-mono text-sm font-bold text-white" onclick={() => onAction({ kind: "bus_choice", choice: "sum" })}>{phase.die1 + phase.die2}</button>
        </div>
      {/if}
    </div>
  {:else if phase.kind === "speed_triple_choice"}
    <div class="space-y-2">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-indigo-700">TRIPLE! Jump Anywhere</div>
      <p class="text-xs opacity-80">
        {!isSpectator && phase.playerId === viewerId
          ? "Click any tile on the board to teleport straight there."
          : `Waiting for ${current.name} to choose a destination tile…`}
      </p>
    </div>
  {:else if debtView}
    <div class="space-y-2.5">
      <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest text-loss">
        Debt Due · {fmtClock(debtView.leftMs)}
      </div>
      <h3 class="font-display text-2xl font-bold tabular-nums">{fmtCash(debtView.phase.amountOwed)}</h3>
      <p class="text-xs opacity-80">{debtView.phase.reason}</p>
      {#if debtView.isDebtor}
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" disabled={debtView.debtorCash < debtView.phase.amountOwed} class="min-h-11 rounded border-2 border-paper-ink bg-gain px-4 text-sm font-bold text-white disabled:opacity-40" onclick={() => onAction({ kind: "pay_debt" })}>
            Pay Debt
          </button>
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-amber-300 px-3 text-xs font-bold" onclick={() => onOpenManage("sell")}>
            Sell / Mortgage
          </button>
        </div>
      {/if}
    </div>
  {:else}
    <div class="space-y-3">
      {#if gs.lastRoll}
        <div class="flex items-center justify-center gap-2">
          <DiceFace value={gs.lastRoll.die1} size={44} rolling={diceRolling} settleKey={diceSettleKey} delayMs={0} />
          <DiceFace value={gs.lastRoll.die2} size={44} rolling={diceRolling} settleKey={diceSettleKey} delayMs={55} />
          {#if gs.lastRoll.speedDie}
            <DiceFace value={gs.lastRoll.speedDie} speed size={44} rolling={diceRolling} settleKey={diceSettleKey} delayMs={110} />
          {/if}
        </div>
      {/if}

      <div>
        <h3 class="font-display text-2xl font-bold leading-tight">
          {isMyTurn ? "Your turn!" : `${current.name}'s turn`}
        </h3>
        <p class="mt-0.5 text-xs opacity-75">
          {#if phase.kind === "jail_turn"}
            In Jail (attempt {current.jailAttempts + 1}/3) — roll doubles, pay {fmtCash(gs.rules.jailFine)}, or use card.
          {:else if phase.kind === "post_roll"}
            {gs.extraTurnGranted ? "Doubles earned an extra roll!" : "Finish managing or end your turn."}
          {:else}
            Roll the dice to keep your empire growing.
          {/if}
        </p>
      </div>

      {#if isMyTurn}
        <div class="flex flex-wrap justify-center gap-2">
          {#if phase.kind === "pre_roll" || phase.kind === "jail_turn"}
            <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-6 text-sm font-bold text-paper hover:opacity-90" onclick={() => onAction({ kind: "roll" })}>
              Roll Dice
            </button>
            {#if phase.kind === "jail_turn"}
              <button type="button" disabled={current.cash < gs.rules.jailFine} class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold disabled:opacity-40" onclick={() => onAction({ kind: "pay_jail_fine" })}>
                Pay {fmtCash(gs.rules.jailFine)}
              </button>
              {#if current.getOutOfJailFreeCards > 0}
                <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-3 text-xs font-bold" onclick={() => onAction({ kind: "use_jail_card" })}>
                  Use Card
                </button>
              {/if}
            {/if}
          {:else if phase.kind === "post_roll"}
            <button type="button" class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-6 text-sm font-bold text-white hover:opacity-90" onclick={() => onAction({ kind: "end_turn" })}>
              {gs.extraTurnGranted ? "Roll Again" : "End Turn"}
            </button>
          {/if}
        </div>
      {/if}

      {#if lastRevealedCard}
        <div class="mx-auto max-w-xs rounded border border-paper-rule bg-white/60 px-2.5 py-1.5 text-[10px] opacity-80">
          <strong>Last Mystery:</strong> {lastRevealedCard.title}
        </div>
      {/if}
    </div>
  {/if}
  </div>
  {/key}
</div>

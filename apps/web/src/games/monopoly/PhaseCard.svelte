<script lang="ts">
  import {
    advanceBy,
    calculateRent,
    CHANCE_CARDS,
    formatAuctionMood,
    getCompany,
    getNetWorth,
    getSpace,
    type GameState,
    type PublicAuctionView,
    type PublicSealedAuctionView,
  } from "@gamermon/monopoly-engine";
  import { assetUrl } from "../../lib/assetUrl.js";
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
    publicAuctionView = null,
    publicSealedAuctionView = null,
    diceRolling = false,
    diceSettleKey = 0,
    compact = false,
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
    publicAuctionView?: PublicAuctionView | null;
    publicSealedAuctionView?: PublicSealedAuctionView | null;
    diceRolling?: boolean;
    diceSettleKey?: number;
    compact?: boolean;
    onAction: (action: Record<string, unknown>) => void;
    onLobbyAction: (action: Record<string, unknown>) => void;
    onOpenManage: (tab: "sell" | "mortgage") => void;
  } = $props();

  const layout = $derived(gs.rules.boardLayout ?? "classic40");
  const phase = $derived(gs.phase);
  const current = $derived(gs.players[gs.currentPlayerIndex]!);
  const me = $derived(gs.players.find((p) => p.id === viewerId));
  const isMyTurn = $derived(!isSpectator && current.id === viewerId);

  let casinoPicks = $state<number[]>([3]);
  let customBid = $state<string | number | null>("");
  let sealedBid = $state<string | number | null>("");
  let lastAuctionKey = $state<string>("");
  let lastSealedKey = $state<string>("");

  /** Safely parses Svelte 5 `<input type="number">` values (which may be string, number, or null). */
  function parseBidInput(raw: string | number | null | undefined): { isBlank: boolean; value: number } {
    if (raw === null || raw === undefined) return { isBlank: true, value: NaN };
    const s = String(raw).trim();
    if (s === "") return { isBlank: true, value: NaN };
    return { isBlank: false, value: Number(s) };
  }

  $effect(() => {
    if (phase.kind === "auction") {
      const key = `${phase.position}-${phase.bidCount}`;
      if (key !== lastAuctionKey) {
        lastAuctionKey = key;
        customBid = "";
      }
    } else if (lastAuctionKey !== "") {
      lastAuctionKey = "";
      customBid = "";
    }
    if (phase.kind === "sealed_auction") {
      const skey = `${phase.position}-${phase.openingBid}`;
      if (skey !== lastSealedKey) {
        lastSealedKey = skey;
        sealedBid = "";
      }
    } else if (lastSealedKey !== "") {
      lastSealedKey = "";
      sealedBid = "";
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
      return getNetWorth(b, gs.properties, layout) - getNetWorth(a, gs.properties, layout);
    }),
  );

  // Derived phase helpers (keeps template completely free of deprecated @const tags)
  const rerollView = $derived.by(() => {
    if (phase.kind !== "reroll_decision") return null;
    const isActor = !isSpectator && phase.playerId === viewerId;
    const leftMs = Math.max(0, phase.deadlineMs - nowMs);

    const buildDestPreview = () => {
      if (phase.isJailRoll && !phase.roll.isDoubles) {
        return { kind: "note" as const, headline: "Stay in Jail", detail: `No doubles (${phase.roll.die1}+${phase.roll.die2})` };
      }
      if (!phase.isJailRoll && phase.roll.isTriple && phase.roll.speedDie !== null) {
        return { kind: "note" as const, headline: "TRIPLE!", detail: "Teleport to any tile on the board" };
      }
      if (!phase.isJailRoll && phase.roll.speedDie === "bus") {
        return {
          kind: "note" as const,
          headline: "BUS!",
          detail: `Pick ${phase.roll.die1}, ${phase.roll.die2}, or ${phase.roll.total} steps`,
        };
      }
      const moved = advanceBy(current.position, phase.roll.total, layout);
      const sp = getSpace(moved.position, layout);
      if (sp.kind === "company") {
        const prop = gs.properties[sp.position];
        const owner = prop?.ownerId ? gs.players.find((p) => p.id === prop.ownerId) : null;
        const isSelf = owner?.id === current.id;
        const isOpponent = Boolean(owner && !isSelf);
        const mortgaged = Boolean(prop?.mortgaged);
        const ownerInJail = Boolean(owner?.inJail);
        const rent =
          owner && !isSelf && !mortgaged && !ownerInJail
            ? calculateRent(sp.position, gs.properties, phase.roll.total, layout)
            : 0;
        const isTeammate = Boolean(
          owner && !isSelf && current.team !== null && owner.team !== null && owner.team === current.team,
        );
        return {
          kind: "tile" as const,
          space: sp,
          passedGo: moved.passedGo,
          escapedJail: phase.isJailRoll && phase.roll.isDoubles,
          ownerName: !owner ? "Unowned" : isSelf ? "You" : owner.name,
          isUnowned: !owner,
          isSelf,
          isOpponent: isOpponent && !isTeammate,
          isTeammate,
          mortgaged,
          ownerInJail,
          rent,
          price: sp.price,
        };
      }
      const specialNote =
        sp.kind === "tax"
          ? `Pay ${fmtCash(sp.amount)} tax`
          : sp.kind === "chance"
            ? "Draw a public Mystery card"
            : sp.kind === "casino"
              ? `Casino (jackpot ${fmtCash(gs.casinoJackpot)})`
              : sp.kind === "go_to_jail"
                ? "Sent straight to Jail!"
                : sp.kind === "warp_gate"
                  ? sp.targetRing === 0
                    ? `Diagonal Escape → GO (+${fmtCash(gs.rules.diagonalEscapeBonus ?? 3500)} while salary active)!`
                    : sp.targetRing === 1
                      ? "Gate to Mythic Ring (tiles 32–51)"
                      : "Gate to Inner Core (tiles 52–62)"
                  : sp.kind === "go"
                    ? "Land on GO"
                    : "Just visiting";
      return {
        kind: "tile" as const,
        space: sp,
        passedGo: moved.passedGo,
        escapedJail: phase.isJailRoll && phase.roll.isDoubles,
        ownerName: specialNote,
        isUnowned: false,
        isSelf: false,
        isOpponent: false,
        isTeammate: false,
        mortgaged: false,
        ownerInJail: false,
        rent: 0,
        price: 0,
      };
    };

    return {
      isActor,
      leftMs,
      dest: buildDestPreview(),
      phase,
    };
  });

  const buyView = $derived(
    phase.kind === "buy_decision"
      ? {
          company: getCompany(phase.position, layout),
          isActor: !isSpectator && phase.playerId === viewerId,
          canAfford: (me?.cash ?? 0) >= phase.price,
          opening: Math.max(1, Math.round(phase.price * gs.rules.auctionOpeningPriceRatio)),
          phase,
        }
      : null,
  );

  const auctionView = $derived.by(() => {
    if (phase.kind !== "auction") return null;
    const minNext = phase.hasBid ? phase.currentBid + phase.minIncrement : phase.openingBid;
    const currentLabel = publicAuctionView?.isMyTurn
      ? `You (${publicAuctionView.currentMask ?? "Anonymous"})`
      : publicAuctionView?.teammateCurrentName
        ? `${publicAuctionView.teammateCurrentName} (${publicAuctionView.currentMask ?? "Teammate"})`
        : (publicAuctionView?.currentMask ?? "Anonymous Bidder");
    const highestLabel = publicAuctionView?.youAreHighest
      ? `You (${publicAuctionView.highestMask ?? "Anonymous"})`
      : publicAuctionView?.teammateHighestName
        ? `${publicAuctionView.teammateHighestName} (${publicAuctionView.highestMask ?? "Teammate"})`
        : (publicAuctionView?.highestMask ?? "Anonymous Bidder");
    const custom = parseBidInput(customBid);
    const parsedCustom = custom.value;
    const customValid =
      !custom.isBlank &&
      Number.isInteger(parsedCustom) &&
      parsedCustom >= minNext &&
      parsedCustom <= (me?.cash ?? 0);
    return {
      company: getCompany(phase.position, layout),
      currentLabel,
      highestLabel,
      moodLabel: formatAuctionMood(phase.economyMood),
      openPct: Math.round(phase.openingRatio * 100),
      isMyBid: !isSpectator && Boolean(publicAuctionView?.isMyTurn),
      youAreHighest: Boolean(publicAuctionView?.youAreHighest),
      participants: publicAuctionView?.participants ?? [],
      leftMs: phase.deadlineMs ? Math.max(0, phase.deadlineMs - nowMs) : 0,
      minNext,
      isBlankCustom: custom.isBlank,
      parsedCustom,
      customValid,
      canBidMin: (me?.cash ?? 0) >= minNext,
      phase,
    };
  });

  const sealedView = $derived.by(() => {
    if (phase.kind !== "sealed_auction") return null;
    const sb = parseBidInput(sealedBid);
    const isBlank = sb.isBlank;
    const parsed = sb.value;
    const valid =
      !isBlank &&
      Number.isInteger(parsed) &&
      parsed >= phase.openingBid &&
      parsed <= (me?.cash ?? 0);
    return {
      company: getCompany(phase.position, layout),
      moodLabel: formatAuctionMood(phase.economyMood),
      openPct: Math.round(phase.openingRatio * 100),
      leftMs: phase.deadlineMs ? Math.max(0, phase.deadlineMs - nowMs) : 0,
      isEligible: !isSpectator && Boolean(publicSealedAuctionView?.isEligible),
      youSubmitted: Boolean(publicSealedAuctionView?.youSubmitted),
      yourBid: publicSealedAuctionView?.yourBid ?? null,
      submittedCount: publicSealedAuctionView?.submittedCount ?? 0,
      totalCount: publicSealedAuctionView?.totalCount ?? 0,
      participants: publicSealedAuctionView?.participants ?? [],
      isBlank,
      parsed,
      valid,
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
            name: getCompany(pos, layout).name,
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

<div
  class="mx-auto flex w-full flex-col justify-center overflow-y-auto rounded-[6px] border-2 border-paper-ink bg-paper text-center text-paper-ink {compact
    ? 'max-h-full max-w-[19.5rem] gap-2 p-3'
    : phase.kind === 'auction' || phase.kind === 'sealed_auction'
      ? 'h-full gap-4 p-5 sm:p-6 lg:h-auto lg:max-h-[94%] lg:max-w-[36rem]'
      : 'h-full gap-3.5 p-5 sm:p-6 lg:h-auto lg:max-h-full lg:max-w-[28.5rem]'}"
  style="box-shadow: 0 0 28px -8px rgba(251,191,36,0.22), 0 18px 36px rgba(0,0,0,0.42);"
>
  {#key cardTransitionKey}
  <div class="gm-phase-content-in {compact ? 'space-y-1.5' : 'space-y-3'}">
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
            <span>{p.bankrupt ? "Bankrupt" : fmtCash(getNetWorth(p, gs.properties, layout))}</span>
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
    <div class={compact ? "space-y-2" : "space-y-3"}>
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest text-amber-700">
        ⚡ Push Your Luck · {fmtClock(rerollView.leftMs)}
      </div>
      <div class="flex flex-wrap items-center justify-center gap-2">
        <DiceFace value={rerollView.phase.roll.die1} size={compact ? 36 : 46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={0} />
        <DiceFace value={rerollView.phase.roll.die2} size={compact ? 36 : 46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={55} />
        {#if rerollView.phase.roll.extraDice?.length}
          {#each rerollView.phase.roll.extraDice as extraDie, eIdx (`ex-${eIdx}`)}
            <DiceFace value={extraDie} size={compact ? 36 : 46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={110 + eIdx * 55} />
          {/each}
        {/if}
        {#if rerollView.phase.roll.speedDie}
          <DiceFace value={rerollView.phase.roll.speedDie} speed size={compact ? 36 : 46} rolling={diceRolling} settleKey={diceSettleKey} delayMs={110} />
        {/if}
      </div>
      <h3 class="font-display font-bold {compact ? 'text-base' : 'text-xl'}">
        {#if rerollView.phase.isJailRoll}
          {rerollView.phase.roll.isDoubles
            ? `Doubles (${rerollView.phase.roll.die1}+${rerollView.phase.roll.die2})!`
            : `Rolled ${rerollView.phase.roll.die1}+${rerollView.phase.roll.die2} (No Doubles)`}
        {:else}
          Rolled {rerollView.phase.roll.total}!
        {/if}
      </h3>

      <!-- Destination preview for keeping original roll -->
      {#if rerollView.dest.kind === "tile"}
        <div
          class="flex items-center gap-2.5 rounded-[var(--radius-control)] border-2 px-3 py-2 text-left {rerollView.dest.isOpponent && rerollView.dest.rent > 0
            ? 'border-loss/80 bg-loss/10'
            : 'border-paper-rule bg-white/80'}"
        >
          <div class="flex h-10 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1">
            <CompanyEmblem space={rerollView.dest.space} size={compact ? 26 : 34} />
          </div>
          <div class="min-w-0 flex-1 leading-tight">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="truncate font-display text-sm font-bold">{rerollView.dest.space.name}</span>
              {#if rerollView.dest.passedGo}
                <span class="rounded bg-gain px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-white">+GO</span>
              {/if}
              {#if rerollView.dest.escapedJail}
                <span class="rounded bg-amber-300 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-paper-ink">Escape</span>
              {/if}
            </div>
            <div class="mt-0.5 font-mono text-[11px] font-semibold">
              {#if rerollView.dest.space.kind === "company"}
                <span class="opacity-75">Owner:</span>
                <strong class={rerollView.dest.isOpponent ? "text-loss" : rerollView.dest.isSelf ? "text-gain" : ""}>
                  {rerollView.dest.ownerName}
                </strong>
                {#if rerollView.dest.isUnowned}
                  <span class="ml-1 opacity-70">· {fmtCash(rerollView.dest.price)}</span>
                {:else if rerollView.dest.isOpponent && rerollView.dest.rent > 0}
                  <span class="ml-1 font-extrabold text-loss">· Rent {fmtCash(rerollView.dest.rent)}</span>
                {:else if rerollView.dest.mortgaged}
                  <span class="ml-1 opacity-65">· Mortgaged ($0 rent)</span>
                {:else if rerollView.dest.ownerInJail && rerollView.dest.isOpponent}
                  <span class="ml-1 opacity-65">· Owner in Jail ($0)</span>
                {:else if rerollView.dest.isTeammate}
                  <span class="ml-1 text-sky-700">· Teammate ($0)</span>
                {/if}
              {:else}
                <span class={rerollView.dest.space.kind === "tax" || rerollView.dest.space.kind === "go_to_jail" ? "font-bold text-loss" : "opacity-80"}>
                  {rerollView.dest.ownerName}
                </span>
              {/if}
            </div>
          </div>
        </div>
      {:else}
        <div class="rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-3 py-2 text-xs">
          <strong>{rerollView.dest.headline}</strong> — {rerollView.dest.detail}
        </div>
      {/if}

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
    <div class={compact ? "space-y-1.5" : "space-y-3"}>
      <div class="mx-auto inline-flex items-center gap-1.5 rounded border border-paper-ink px-2 py-0.5 font-mono font-bold uppercase text-white {compact ? 'text-[8.5px]' : 'text-[10px]'}" style="background: var(--sector-{buyView.company.group})">
        {buyView.company.profile.sector}
      </div>
      <div class="mx-auto flex items-center justify-center rounded-[var(--radius-control)] border border-paper-rule bg-white shadow-sm {compact ? 'h-11 w-22 p-1.5' : 'h-16 w-28 border-2 p-2'}">
        <CompanyEmblem space={buyView.company} size={compact ? 36 : 52} />
      </div>
      <div>
        <h3 class="font-display font-bold leading-tight {compact ? 'text-base' : 'text-2xl'}">{buyView.company.name}</h3>
        <div class="mt-0.5 font-mono font-extrabold tabular-nums {compact ? 'text-lg' : 'text-2xl'}">{fmtCash(buyView.phase.price)}</div>
        {#if !compact}
          <p class="text-[11px] opacity-70">Declining opens an anonymous economy-scaled auction</p>
        {/if}
      </div>
      {#if buyView.isActor}
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" disabled={!buyView.canAfford} class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain font-bold text-white disabled:opacity-40 {compact ? 'min-h-9 px-2 text-xs' : 'min-h-11 px-3 text-sm'}" onclick={() => onAction({ kind: "buy" })}>
            {compact ? "Buy" : `Buy ${fmtCash(buyView.phase.price)}`}
          </button>
          <button type="button" class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-white font-bold {compact ? 'min-h-9 px-2 text-[11px]' : 'min-h-11 px-3 text-sm'}" onclick={() => onAction({ kind: "decline" })}>
            {compact ? "Auction" : "Decline (Auction)"}
          </button>
        </div>
      {:else}
        <p class="text-[11px] opacity-75">Waiting for {current.name}…</p>
      {/if}
    </div>
  {:else if auctionView}
    <div class={compact ? "space-y-2" : "space-y-3.5"}>
      <div class="flex flex-wrap items-center justify-between gap-2 font-mono font-bold uppercase {compact ? 'text-[9.5px]' : 'text-xs'}">
        <span class="rounded border border-paper-ink/40 bg-paper-ink px-2.5 py-0.5 text-amber-300">
          🎭 Anonymous Auction
        </span>
        <span class="rounded border border-paper-rule bg-white/85 px-2.5 py-0.5 text-paper-ink">
          {auctionView.moodLabel} · {auctionView.openPct}%
        </span>
        <span class="rounded bg-loss/15 px-2 py-0.5 tabular-nums text-loss">{fmtClock(auctionView.leftMs)}</span>
      </div>

      <div class="flex items-center justify-center gap-4 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/70 p-3">
        <div class="flex items-center justify-center rounded-[var(--radius-control)] border border-paper-rule bg-white p-2 shadow-sm {compact ? 'h-12 w-20' : 'h-16 w-28'}">
          <CompanyEmblem space={auctionView.company} size={compact ? 32 : 52} />
        </div>
        <div class="min-w-0 text-left">
          <h3 class="truncate font-display font-bold leading-tight {compact ? 'text-lg' : 'text-2xl'}">{auctionView.company.name}</h3>
          <div class="font-mono font-extrabold tabular-nums leading-none {compact ? 'text-xl' : 'text-3xl'}">
            {fmtCash(auctionView.phase.currentBid)}
          </div>
          <div class="mt-1 font-mono text-[11px] opacity-75">
            List {fmtCash(auctionView.company.price)} · Min step +{fmtCash(auctionView.phase.minIncrement)}
          </div>
        </div>
      </div>

      <!-- Structured Pseudonyms Body with Glowing Edge Highlight on Active Bidder -->
      {#if auctionView.participants.length > 0}
        <div class="space-y-1.5 text-left">
          <div class="flex items-center justify-between font-mono text-[10px] font-extrabold uppercase tracking-wider opacity-65">
            <span>Masked Bidders</span>
            <span>{auctionView.phase.hasBid ? `Leading: ${auctionView.highestLabel}` : `Opening ${fmtCash(auctionView.phase.openingBid)}`}</span>
          </div>
          <div class="grid gap-2 {compact ? 'grid-cols-1' : 'grid-cols-2'}">
            {#each auctionView.participants as part (part.label)}
              <div
                class="relative overflow-hidden rounded-[var(--radius-control)] border-2 px-3 py-2 text-xs transition-colors {part.passed
                  ? 'border-paper-rule/60 bg-paper-rule/20 opacity-50'
                  : part.isCurrent
                    ? 'gm-bidder-active border-amber-500 bg-amber-100/95'
                    : part.isTeammate
                      ? 'border-sky-500/80 bg-sky-100/85'
                      : part.isSelf
                        ? 'border-gain/80 bg-gain/12'
                        : 'border-paper-rule bg-white/85'}"
              >
                {#if part.isCurrent && !part.passed}
                  <span class="gm-bidder-glow pointer-events-none absolute inset-0 rounded-[4px]" aria-hidden="true"></span>
                {/if}
                <div class="relative z-10 flex items-center justify-between gap-2">
                  <span class="min-w-0 truncate font-bold {part.passed ? 'line-through' : ''}">
                    {part.isHighest ? "👑 " : part.isCurrent && !part.passed ? "▶ " : ""}{part.label}
                  </span>
                  <span class="shrink-0 font-mono text-[9.5px] font-extrabold uppercase {part.isCurrent && !part.passed ? 'text-amber-800' : part.isHighest ? 'text-gain' : 'opacity-60'}">
                    {#if part.passed}
                      Pass
                    {:else if part.isCurrent}
                      Bidding
                    {:else if part.isHighest}
                      Lead
                    {:else if part.isTeammate}
                      Ally
                    {:else if part.isSelf}
                      You
                    {:else}
                      In
                    {/if}
                  </span>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}

      {#if auctionView.isMyBid}
        <div class="space-y-2">
          <input
            type="number"
            inputmode="numeric"
            min={auctionView.minNext}
            max={me?.cash ?? 0}
            bind:value={customBid}
            placeholder="Custom bid (blank = {fmtCash(auctionView.minNext)})"
            class="w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 font-mono font-bold tabular-nums placeholder:opacity-55 {compact ? 'min-h-9 text-xs' : 'min-h-11 text-sm'}"
          />
          {#if !auctionView.isBlankCustom && !auctionView.customValid}
            <p class="text-left font-mono text-[11px] font-bold text-loss">
              Enter a whole bid between {fmtCash(auctionView.minNext)} and {fmtCash(me?.cash ?? 0)}.
            </p>
          {/if}
          <div class="flex gap-2">
            <button
              type="button"
              disabled={auctionView.isBlankCustom ? !auctionView.canBidMin : !auctionView.customValid}
              class="min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-4 font-mono font-bold text-white disabled:opacity-40 {compact ? 'min-h-10 text-xs' : 'min-h-12 text-sm'}"
              onclick={() => {
                const amount = auctionView.isBlankCustom ? auctionView.minNext : auctionView.parsedCustom;
                onAction({ kind: "auction_bid", amount });
              }}
            >
              {#if !auctionView.isBlankCustom && auctionView.customValid}
                Bid {fmtCash(auctionView.parsedCustom)}
              {:else if !auctionView.isBlankCustom}
                Invalid Bid
              {:else if auctionView.phase.hasBid}
                Bid {fmtCash(auctionView.minNext)} (+{fmtCash(auctionView.phase.minIncrement)} min)
              {:else}
                Bid Opening {fmtCash(auctionView.minNext)}
              {/if}
            </button>
            <button
              type="button"
              class="shrink-0 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss px-5 font-bold text-white {compact ? 'min-h-10 text-xs' : 'min-h-12 text-sm'}"
              onclick={() => onAction({ kind: "auction_pass" })}
            >
              Pass
            </button>
          </div>
        </div>
      {:else if !compact}
        <p class="text-xs font-semibold opacity-75">Waiting for <strong>{auctionView.currentLabel}</strong> to place a bid…</p>
      {/if}
    </div>
  {:else if sealedView}
    <div class={compact ? "space-y-2" : "space-y-3.5"}>
      <div class="flex flex-wrap items-center justify-between gap-2 font-mono font-bold uppercase {compact ? 'text-[9.5px]' : 'text-xs'}">
        <span class="rounded border border-paper-ink/40 bg-purple-700 px-2.5 py-0.5 text-white">
          🤫 Surprise Auction
        </span>
        <span class="rounded border border-paper-rule bg-white/85 px-2.5 py-0.5 text-paper-ink">
          {sealedView.submittedCount}/{sealedView.totalCount} Locked
        </span>
        <span class="rounded bg-loss/15 px-2 py-0.5 tabular-nums text-loss">{fmtClock(sealedView.leftMs)}</span>
      </div>

      <div class="flex items-center justify-center gap-4 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/70 p-3">
        <div class="flex items-center justify-center rounded-[var(--radius-control)] border border-paper-rule bg-white p-2 shadow-sm {compact ? 'h-12 w-20' : 'h-16 w-28'}">
          <CompanyEmblem space={sealedView.company} size={compact ? 32 : 52} />
        </div>
        <div class="min-w-0 text-left">
          <h3 class="truncate font-display font-bold leading-tight {compact ? 'text-lg' : 'text-2xl'}">{sealedView.company.name}</h3>
          <div class="font-mono font-extrabold tabular-nums leading-tight {compact ? 'text-sm' : 'text-lg'}">
            One secret bid · Highest wins
          </div>
          <div class="mt-0.5 font-mono text-[11px] opacity-75">
            List {fmtCash(sealedView.company.price)} · {sealedView.moodLabel}
          </div>
        </div>
      </div>

      <!-- Spacious Masked Bidders Status Grid -->
      {#if sealedView.participants.length > 0}
        <div class="grid gap-2 text-left {compact ? 'grid-cols-1' : 'grid-cols-2'}">
          {#each sealedView.participants as part (part.label)}
            <div
              class="relative overflow-hidden rounded-[var(--radius-control)] border-2 px-3 py-2 text-xs {part.submitted
                ? 'border-gain/80 bg-gain/12 text-gain'
                : 'gm-bidder-active border-purple-500 bg-purple-100/80 text-paper-ink'}"
            >
              {#if !part.submitted}
                <span class="gm-bidder-glow-purple pointer-events-none absolute inset-0 rounded-[4px]" aria-hidden="true"></span>
              {/if}
              <div class="relative z-10 flex items-center justify-between gap-2">
                <span class="min-w-0 truncate font-bold">{part.label}</span>
                <span class="shrink-0 font-mono text-[9.5px] font-extrabold uppercase">
                  {part.submitted ? "✓ Locked" : "… Thinking"}
                </span>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      {#if !sealedView.isEligible}
        <p class="text-xs opacity-75">Spectating secret sealed bids…</p>
      {:else if sealedView.youSubmitted}
        <div class="rounded-[var(--radius-control)] border-2 border-gain/70 bg-gain/12 px-3.5 py-2.5 font-mono text-xs font-bold text-gain">
          {#if sealedView.yourBid === "pass"}
            Passed — waiting for reveal…
          {:else if typeof sealedView.yourBid === "number"}
            Secret bid locked ({fmtCash(sealedView.yourBid)}) — waiting for reveal!
          {:else}
            Locked in — waiting for reveal!
          {/if}
        </div>
      {:else}
        <div class="space-y-2.5">
          <input
            type="number"
            inputmode="numeric"
            min={sealedView.phase.openingBid}
            max={me?.cash ?? 0}
            bind:value={sealedBid}
            placeholder="Secret bid (leave blank to pass)"
            class="w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 font-mono font-bold tabular-nums placeholder:opacity-55 {compact ? 'min-h-10 text-xs' : 'min-h-12 text-sm'}"
          />
          {#if !sealedView.isBlank && !sealedView.valid}
            <p class="text-left font-mono text-[11px] font-bold text-loss">
              Enter a bid between {fmtCash(sealedView.phase.openingBid)} and {fmtCash(me?.cash ?? 0)}, or clear it to pass.
            </p>
          {/if}
          <button
            type="button"
            disabled={!sealedView.isBlank && !sealedView.valid}
            class="w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-purple-700 font-display font-bold text-white disabled:opacity-40 {compact ? 'min-h-10 text-sm' : 'min-h-12 text-base'}"
            onclick={() => {
              if (sealedView.isBlank) {
                onAction({ kind: "sealed_bid", pass: true });
              } else {
                onAction({ kind: "sealed_bid", amount: sealedView.parsed });
              }
            }}
          >
            {sealedView.isBlank
              ? "Lock (Pass)"
              : sealedView.valid
                ? `Lock Secret Bid ${fmtCash(sealedView.parsed)}`
                : "Lock"}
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
        {#if mysteryView.phase.cardId === "shared_cash_gift" || mysteryView.phase.cardId === "cast_out_rim" || mysteryView.phase.cardId === "nebula_swap"}
          <div class="flex flex-wrap justify-center gap-2 pt-1">
            {#each mysteryView.playerOptions as opt (opt.id)}
              <button
                type="button"
                class="min-h-10 rounded border-2 border-paper-ink px-3 text-xs font-bold {mysteryView.phase.cardId === 'cast_out_rim'
                  ? 'bg-loss text-white'
                  : mysteryView.phase.cardId === 'nebula_swap'
                    ? 'bg-purple-700 text-white'
                    : 'bg-gain text-white'}"
                onclick={() => onAction({ kind: "mystery_choice", targetPlayerId: opt.id })}
              >
                {#if mysteryView.phase.cardId === "cast_out_rim"}
                  Exile {opt.name}
                {:else if mysteryView.phase.cardId === "nebula_swap"}
                  Swap with {opt.name}
                {:else}
                  Gift with {opt.name}
                {/if}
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
      <!-- Animated crying sticker during debt crisis (visible to everyone!) -->
      <div class="relative mx-auto w-32 overflow-hidden rounded-[8px] border-2 border-loss bg-[#120b0c] shadow-md sm:w-36">
        <div class="aspect-[4/3] w-full overflow-hidden">
          <img
            src={assetUrl("/memes/bankrupt-sob.webp")}
            alt="Crying over debt"
            class="gm-debt-sob h-full w-full object-cover object-center"
          />
        </div>
        <span class="gm-debt-tear pointer-events-none absolute left-3 top-1 text-base" aria-hidden="true">💧</span>
        <span class="gm-debt-tear gm-debt-tear-2 pointer-events-none absolute right-3 top-1 text-base" aria-hidden="true">💧</span>
      </div>
      <h3 class="font-display text-2xl font-bold tabular-nums">{fmtCash(debtView.phase.amountOwed)}</h3>
      <p class="text-xs opacity-80">{debtView.phase.reason}</p>
      {#if debtView.isDebtor}
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" disabled={debtView.debtorCash < debtView.phase.amountOwed} class="min-h-11 rounded border-2 border-paper-ink bg-gain px-4 text-sm font-bold text-white disabled:opacity-40" onclick={() => onAction({ kind: "pay_debt" })}>
            Pay Debt
          </button>
          <button type="button" class="min-h-11 rounded border-2 border-paper-ink bg-black px-3.5 text-xs font-bold text-white" onclick={() => onOpenManage("sell")}>
            Sell / Mortgage
          </button>
        </div>
      {:else}
        <p class="font-mono text-[11px] font-bold text-loss">
          {gs.players.find((p) => p.id === debtView.phase.debtorId)?.name ?? "Player"} is scrambling to raise cash…
        </p>
      {/if}
    </div>
  {:else}
    <div class={compact ? "space-y-2" : "space-y-3"}>
      <div>
        <h3 class="font-display font-bold leading-tight {compact ? 'text-lg' : 'text-2xl'}">
          {isMyTurn ? "Your turn!" : `${current.name}'s turn`}
        </h3>
        <p class="mt-0.5 opacity-75 {compact ? 'text-[10.5px] leading-snug' : 'text-xs'}">
          {#if phase.kind === "jail_turn"}
            In Jail ({current.jailAttempts + 1}/3) — doubles, pay {fmtCash(gs.rules.jailFine)}, or card.
          {:else if phase.kind === "post_roll"}
            {gs.extraTurnGranted ? "Doubles earned an extra roll!" : "Finish managing or end your turn."}
          {:else}
            Roll the dice to keep your empire growing.
          {/if}
        </p>
      </div>

      {#if isMyTurn}
        <div class="flex flex-wrap justify-center gap-1.5">
          {#if phase.kind === "pre_roll" || phase.kind === "jail_turn"}
            <button type="button" class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink font-bold text-paper hover:opacity-90 {compact ? 'min-h-9 w-full px-4 text-xs' : 'min-h-11 px-6 text-sm'}" onclick={() => onAction({ kind: "roll" })}>
              Roll Dice{gs.rules.diceEscalationEnabled ? ` (${(gs.diceEra ?? 1) + 1}d6)` : ""}
            </button>
            {#if phase.kind === "jail_turn"}
              <button type="button" disabled={current.cash < gs.rules.jailFine} class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-white font-bold disabled:opacity-40 {compact ? 'min-h-8 px-2.5 text-[10.5px]' : 'min-h-11 px-3 text-xs'}" onclick={() => onAction({ kind: "pay_jail_fine" })}>
                Pay {fmtCash(gs.rules.jailFine)}
              </button>
              {#if current.getOutOfJailFreeCards > 0}
                <button type="button" class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 font-bold {compact ? 'min-h-8 px-2.5 text-[10.5px]' : 'min-h-11 px-3 text-xs'}" onclick={() => onAction({ kind: "use_jail_card" })}>
                  Use Card
                </button>
              {/if}
            {/if}
          {:else if phase.kind === "post_roll"}
            <button type="button" class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain font-bold text-white hover:opacity-90 {compact ? 'min-h-9 w-full px-4 text-xs' : 'min-h-11 px-6 text-sm'}" onclick={() => onAction({ kind: "end_turn" })}>
              {gs.extraTurnGranted ? "Roll Again" : "End Turn"}
            </button>
          {/if}
        </div>
      {/if}

      {#if lastRevealedCard && !compact}
        <div class="mx-auto max-w-xs rounded border border-paper-rule bg-white/60 px-2.5 py-1.5 text-[10px] opacity-80">
          <strong>Last Mystery:</strong> {lastRevealedCard.title}
        </div>
      {/if}
    </div>
  {/if}
  </div>
  {/key}
</div>

<style>
  @keyframes gmGlowPulse {
    0%, 100% { opacity: 0.32; }
    50% { opacity: 0.92; }
  }
  .gm-bidder-active {
    box-shadow: 0 0 18px -2px rgba(245, 158, 11, 0.55);
  }
  .gm-bidder-glow {
    box-shadow: inset 0 0 0 2px #f59e0b, 0 0 16px rgba(251, 191, 36, 0.72);
    animation: gmGlowPulse 1.35s ease-in-out infinite;
    will-change: opacity;
  }
  .gm-bidder-glow-purple {
    box-shadow: inset 0 0 0 2px #a855f7, 0 0 14px rgba(192, 132, 252, 0.6);
    animation: gmGlowPulse 1.6s ease-in-out infinite;
    will-change: opacity;
  }
  @keyframes gmDebtSob {
    0%, 100% { transform: scale(1) rotate(0deg); }
    25% { transform: scale(1.03) rotate(-1.5deg); }
    75% { transform: scale(1.02) rotate(1.5deg); }
  }
  .gm-debt-sob {
    animation: gmDebtSob 0.85s ease-in-out infinite;
    will-change: transform;
  }
  @keyframes gmDebtTear {
    0% { opacity: 0; transform: translate3d(0, 0, 0) scale(0.7); }
    30% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(0, 56px, 0) scale(1); }
  }
  .gm-debt-tear {
    animation: gmDebtTear 1.1s ease-in infinite;
    will-change: transform, opacity;
  }
  .gm-debt-tear-2 {
    animation-delay: 0.45s;
  }
</style>

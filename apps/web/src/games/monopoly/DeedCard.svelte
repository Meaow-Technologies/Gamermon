<script lang="ts">
  import type { BoardEdition } from "@gamermon/shared";
  import { getGroupsFor, getMaxBuildLevel, getUnmortgageCost, groupHasMortgage, ownsFullGroup } from "@gamermon/monopoly-engine";
  import type { PlayerState, PropertyState, RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar, type BoardSpace } from "./art/boardData.js";
  import { getThemedSkin, resolveThemedGroupName, resolveThemedSpace } from "./art/boardEditions.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";

  let {
    space: rawSpace,
    edition = "modern",
    properties,
    players,
    rules,
    viewerId,
    seatColorIndexById = {},
    isSpectator = false,
    canBuild = false,
    canSell = false,
    canMortgage = false,
    canUnmortgage = false,
    onAction,
    onTradeProperty,
    onClose,
  }: {
    space: BoardSpace;
    edition?: BoardEdition;
    properties: Record<number, PropertyState>;
    players: PlayerState[];
    rules: RulesConfig;
    viewerId: string;
    seatColorIndexById?: Record<string, number>;
    isSpectator?: boolean;
    canBuild?: boolean;
    canSell?: boolean;
    canMortgage?: boolean;
    canUnmortgage?: boolean;
    onAction?: (action: Record<string, unknown>) => void;
    onTradeProperty?: (position: number, ownerId: string) => void;
    onClose: () => void;
  } = $props();

  const layout = $derived(rules.boardLayout ?? "classic40");
  const space = $derived(layout === "classic40" ? resolveThemedSpace(rawSpace, edition) : rawSpace);
  const themedSkin = $derived(
    layout === "classic40" && rawSpace.kind === "company" ? getThemedSkin(rawSpace.position, edition) : null,
  );
  const groups = $derived(getGroupsFor(layout));
  const property = $derived(space.kind === "company" ? properties[space.position] : undefined);
  const ownerIdx = $derived(
    property?.ownerId ? players.findIndex((p) => p.id === property.ownerId) : -1,
  );
  const owner = $derived(ownerIdx >= 0 ? players[ownerIdx] : null);
  const ownerToken = $derived(ownerIdx >= 0 ? getSeatToken(seatColorIndexById[owner!.id] ?? ownerIdx) : null);
  const isYellowHeader = $derived(space.kind === "company" && space.group === "marketplaces");

  const sectorCap = $derived.by(() => {
    if (space.kind !== "company" || !property?.ownerId) return 0;
    return getMaxBuildLevel(properties, property.ownerId, space.group, rules);
  });

  const rentRows = $derived.by(() => {
    if (space.kind !== "company" || !space.rentTable) return [];
    const base = space.rentTable[0];
    return [
      { idx: 0, label: "Base rent", rent: base, stars: 0, corp: false },
      { idx: -1, label: "Full set, bare", rent: base * 2, stars: 0, corp: false },
      { idx: 1, label: "1 branch", rent: space.rentTable[1], stars: 1, corp: false },
      { idx: 2, label: "2 branches", rent: space.rentTable[2], stars: 2, corp: false },
      { idx: 3, label: "3 branches", rent: space.rentTable[3], stars: 3, corp: false },
      { idx: 4, label: "4 branches", rent: space.rentTable[4], stars: 4, corp: false },
      { idx: 5, label: "Corporation", rent: space.rentTable[5], stars: 0, corp: true },
    ];
  });

  const activeRentRowIdx = $derived.by(() => {
    if (space.kind !== "company" || !owner || property?.mortgaged) return null;
    if (
      property?.buildingLevel === 0 &&
      ownsFullGroup(properties, owner.id, space.group, layout) &&
      !groupHasMortgage(properties, space.group, layout)
    ) {
      return -1;
    }
    return property?.buildingLevel ?? 0;
  });

  const canShowTrade = $derived(
    Boolean(!isSpectator && space.kind === "company" && property?.ownerId && onTradeProperty),
  );
</script>

<!-- Compact, crisp, sector-glowing paper deed card (anchors right next to its tile!) -->
<div
  class="flex max-h-full w-full min-w-[14rem] max-w-[17.25rem] flex-col overflow-hidden rounded-[6px] border-2 border-paper-ink bg-paper text-paper-ink sm:min-w-[16.25rem]"
  style={space.kind === "company"
    ? `box-shadow: 0 0 0 1px color-mix(in srgb, ${getSectorVar(space.group)} 55%, transparent), 0 0 26px -4px color-mix(in srgb, ${getSectorVar(space.group)} 45%, transparent), 0 16px 34px rgba(0,0,0,0.5);`
    : "box-shadow: 0 0 24px -6px rgba(56,189,248,0.35), 0 16px 34px rgba(0,0,0,0.5);"}
>
  {#if space.kind === "company"}
    <!-- Colored Header -->
    <div
      class="relative shrink-0 px-3.5 py-2 text-center {isYellowHeader ? 'text-slate-950' : 'text-white'}"
      style="background: {getSectorVar(space.group)}"
    >
      <button
        type="button"
        class="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold transition-colors {isYellowHeader
          ? 'border-black/25 bg-black/10 hover:bg-black/20'
          : 'border-white/40 bg-black/20 hover:bg-black/40'}"
        aria-label="Close deed"
        onclick={onClose}
      >
        ✕
      </button>
      <div class="truncate px-7 font-mono text-[9px] font-extrabold uppercase tracking-[0.13em] opacity-90">
        {layout === "classic40"
          ? resolveThemedGroupName(space.group, groups[space.group].name, edition)
          : groups[space.group].name}
      </div>
      <h3 class="mt-0.5 truncate px-5 font-display text-lg font-black uppercase tracking-tight leading-tight">
        {space.name}
      </h3>
    </div>

    <!-- Crisp Bright White Logo Showcase -->
    <div class="flex shrink-0 flex-col items-center justify-center gap-0.5 border-b border-paper-rule bg-white px-3 py-2">
      <div class="flex h-10 w-28 items-center justify-center">
        <CompanyEmblem {space} logoFileOverride={themedSkin?.logoFile ?? null} size={38} />
      </div>
      <div class="flex flex-wrap items-center justify-center gap-1 text-[9.5px] font-semibold text-slate-500">
        {#if space.profile.founded > 0}
          <span>Est. {space.profile.founded}</span>
          <span>·</span>
        {/if}
        <span>{space.profile.sector}</span>
      </div>
    </div>

    <!-- Scrollable compact rent & cost body -->
    <div class="flex-1 space-y-2 overflow-y-auto px-3.5 py-2.5 text-[12.5px]">
      {#if owner && ownerToken}
        <div class="flex items-center justify-between gap-2 text-xs">
          <span class="font-mono text-[10px] font-bold uppercase opacity-65">Owner</span>
          <span
            class="inline-flex items-center gap-1.5 rounded-full border border-paper-ink/25 px-2.5 py-0.5 text-[11px] font-bold shadow-sm"
            style="background: {ownerToken.color}; color: {ownerToken.ink};"
          >
            <span>{ownerToken.glyph}</span>
            <span class="max-w-[8rem] truncate">{owner.name}</span>
          </span>
        </div>
      {/if}

      {#if property?.mortgaged}
        <div class="rounded border border-loss bg-loss/10 px-2.5 py-1 text-center font-mono text-[11px] font-bold text-loss">
          Mortgaged · {property.mortgageRoundsLeft ?? 0}r left
        </div>
      {/if}

      <!-- Rent Ladder (bigger, super readable with stars!) -->
      {#if space.rentTable}
        <div class="space-y-1 font-mono tabular-nums">
          {#each rentRows as row (row.label)}
            <div
              class="flex items-center justify-between rounded px-1.5 py-0.5 text-[12.5px] {activeRentRowIdx === row.idx
                ? 'bg-paper-ink font-extrabold text-paper'
                : 'text-paper-ink/90'}"
            >
              <span class="flex items-center gap-1 font-sans text-[12.5px]">
                {#if row.corp}
                  <span class="text-sm leading-none text-amber-500">★</span>
                  <span class="font-semibold">Corporation</span>
                {:else if row.stars > 0}
                  <span class="tracking-tighter text-emerald-600">{"★".repeat(row.stars)}</span>
                {:else}
                  <span>{row.label}</span>
                {/if}
              </span>
              <span class="font-extrabold">{fmtCash(row.rent)}</span>
            </div>
          {/each}
        </div>
      {:else if space.group === "finance"}
        <div class="space-y-1 font-mono text-[12.5px] tabular-nums">
          <div class="flex justify-between"><span>1 Finance owned</span><span class="font-extrabold">$250</span></div>
          <div class="flex justify-between"><span>2 Finance owned</span><span class="font-extrabold">$500</span></div>
          <div class="flex justify-between"><span>3 Finance owned</span><span class="font-extrabold">$1,000</span></div>
          <div class="flex justify-between"><span>4 Finance owned</span><span class="font-extrabold">$2,000</span></div>
        </div>
      {:else if space.group === "mythic_gates"}
        <div class="space-y-1 font-mono text-[12.5px] tabular-nums">
          <div class="flex justify-between"><span>1 World Gate owned</span><span class="font-extrabold">$1,000</span></div>
          <div class="flex justify-between"><span>2 World Gates owned</span><span class="font-extrabold">$3,000</span></div>
        </div>
      {:else}
        <div class="space-y-1 font-mono text-[12.5px]">
          <div class="flex justify-between"><span>1 Industry owned</span><span class="font-extrabold">100× dice</span></div>
          <div class="flex justify-between"><span>2 Industry owned</span><span class="font-extrabold">250× dice</span></div>
        </div>
      {/if}

      <!-- Costs summary -->
      <div class="space-y-1 border-t border-paper-rule pt-2 font-mono text-[12px] tabular-nums">
        <div class="flex justify-between"><span class="font-sans opacity-75">Property cost</span><span class="font-extrabold">{fmtCash(space.price)}</span></div>
        <div class="flex justify-between"><span class="font-sans opacity-75">Mortgage value</span><span class="font-extrabold">{fmtCash(space.mortgageValue)}</span></div>
        <div class="flex justify-between"><span class="font-sans opacity-75">Unmortgage cost</span><span class="font-extrabold">{fmtCash(getUnmortgageCost(space))}</span></div>
        {#if space.buildCost !== null}
          <div class="flex justify-between">
            <span class="font-sans opacity-75">
              Build cost
              {#if owner && !rules.requireFullSetToBuild}
                <span class="text-[10px] opacity-70">(cap {sectorCap === 5 ? "C" : `Lv ${sectorCap}`})</span>
              {/if}
            </span>
            <span class="font-extrabold">{fmtCash(space.buildCost)}</span>
          </div>
        {/if}
      </div>

      <!-- Owner management actions -->
      {#if property?.ownerId === viewerId && onAction && (canBuild || canSell || canMortgage || canUnmortgage)}
        <div class="flex flex-wrap gap-1.5 border-t border-paper-rule pt-2.5">
          {#if canBuild}
            <button
              type="button"
              class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-2.5 text-xs font-bold text-white hover:opacity-90"
              onclick={() => onAction({ kind: "build", position: space.position })}
            >
              Build {fmtCash(space.buildCost ?? 0)}
            </button>
          {/if}
          {#if canSell}
            <button
              type="button"
              class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold hover:bg-paper-rule/30"
              onclick={() => onAction({ kind: "sell", position: space.position })}
            >
              Sell
            </button>
          {/if}
          {#if canMortgage}
            <button
              type="button"
              class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-2.5 text-xs font-bold hover:opacity-90"
              onclick={() => onAction({ kind: "mortgage", position: space.position })}
            >
              Mortgage +{fmtCash(space.mortgageValue)}
            </button>
          {/if}
          {#if canUnmortgage}
            <button
              type="button"
              class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-accent px-2.5 text-xs font-bold text-accent-ink hover:opacity-90"
              onclick={() => onAction({ kind: "unmortgage", position: space.position })}
            >
              Redeem {fmtCash(getUnmortgageCost(space))}
            </button>
          {/if}
        </div>
      {/if}

      <!-- Trade This Property CTA (works for both YOUR properties and OPPONENTS' properties!) -->
      {#if canShowTrade && property?.ownerId}
        <button
          type="button"
          class="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper transition-opacity hover:opacity-90"
          onclick={() => onTradeProperty?.(space.position, property.ownerId!)}
        >
          ⇄ Trade this property
        </button>
      {/if}
    </div>
  {:else}
    <div class="relative flex items-center justify-center border-b-2 border-paper-rule px-4 py-3">
      <h3 class="font-display text-lg font-extrabold">{space.name}</h3>
      <button
        type="button"
        class="absolute right-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-paper-rule text-xs font-bold hover:border-paper-ink"
        aria-label="Close card"
        onclick={onClose}
      >
        ✕
      </button>
    </div>
    <div class="flex flex-col items-center justify-center gap-3 p-5 text-center">
      <div class="flex h-16 w-16 items-center justify-center">
        <CompanyEmblem {space} size={56} />
      </div>
      <p class="text-[13px] leading-relaxed opacity-85">
        {#if space.kind === "go"}
          Pass GO to collect {fmtCash(rules.goSalary)} salary (+{fmtCash(rules.goLandingBonus)} exact landing bonus) and earn a Reroll Charge while salary is active.
        {:else if space.kind === "casino"}
          Bet {fmtCash(rules.casinoBetAmount)}, pick 1–3 numbers (1–6) for 6× / 3× / 2× payout plus a 1-in-{rules.casinoJackpotOdds} shot at the progressive jackpot.
        {:else if space.kind === "chance"}
          {#if rules.boardLayout === "mobius64"}
            Draw from the 31-card Möbius Tarot deck (publicly revealed!). Includes ring shortcuts, exile to Outer Rim, Nebula swaps, Cataclysm, Potlatch Pact, and Surprise Auction.
          {:else}
            Draw from the 24-card Mystery deck (25 in Showdown, publicly revealed to everyone!). Includes cash gifts, free upgrades, demolitions, and Surprise Auction.
          {/if}
        {:else if space.kind === "tax"}
          Pay {fmtCash(space.amount)} to the bank.
        {:else if space.kind === "jail"}
          Just visiting — or locked up! Owners in Jail collect $0 rent.
        {:else if space.kind === "warp_gate"}
          {#if space.targetRing === 0}
            Diagonal Escape Seam! Passing from the Inner Core across #63 back to GO awards +{fmtCash(rules.diagonalEscapeBonus ?? 3500)} while GO salary is active.
          {:else if space.targetRing === 1}
            Threshold to the Mythic Ring (tiles 32–51): Xianxia sects, pantheons, and World Gates lie ahead.
          {:else}
            Threshold to the Inner Core (tiles 52–62): Absolute Nebulas &amp; Primordial Thrones await.
          {/if}
        {:else}
          Go straight to Jail without collecting GO salary.
        {/if}
      </p>
    </div>
  {/if}
</div>

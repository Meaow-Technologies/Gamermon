<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PlayerState, PropertyState } from "@gamermon/monopoly-engine";
  import { BOARD_SPACES, fmtCash, getGridCoords } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";
  import type { TileFx } from "./motion.svelte.js";

  let {
    players,
    properties,
    currentPlayerId,
    highlightedPositions = [],
    selectedPositions = [],
    visualPositions = {},
    hopTicks = {},
    tileFx = {},
    shaking = false,
    onTileClick,
    center,
  }: {
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    currentPlayerId: string;
    highlightedPositions?: number[];
    selectedPositions?: number[];
    visualPositions?: Record<string, number>;
    hopTicks?: Record<string, { id: number; slam: boolean }>;
    tileFx?: Record<number, TileFx>;
    shaking?: boolean;
    onTileClick: (position: number) => void;
    center?: Snippet;
  } = $props();

  const highlightSet = $derived(new Set(highlightedPositions));
  const selectedSet = $derived(new Set(selectedPositions));

  const seatIndexById = $derived(new Map(players.map((p, idx) => [p.id, idx])));

  const tokensByPos = $derived.by(() => {
    const map = new Map<
      number,
      Array<{ player: PlayerState; tok: ReturnType<typeof getSeatToken>; hopId: number; slam: boolean }>
    >();
    players.forEach((p, idx) => {
      if (p.bankrupt) return;
      const pos = visualPositions[p.id] ?? p.position;
      const hop = hopTicks[p.id];
      const list = map.get(pos) ?? [];
      list.push({ player: p, tok: getSeatToken(idx), hopId: hop?.id ?? 0, slam: hop?.slam ?? false });
      map.set(pos, list);
    });
    return map;
  });

  const tiles = $derived(
    BOARD_SPACES.map((space) => {
      const coords = getGridCoords(space.position);
      const prop = space.kind === "company" ? properties[space.position] : undefined;
      const ownerIdx = prop?.ownerId ? (seatIndexById.get(prop.ownerId) ?? -1) : -1;
      const fx = tileFx[space.position];
      const bandTextDark = space.kind === "company" && space.group === "marketplaces";
      return {
        space,
        coords,
        prop,
        fx,
        bandTextDark,
        fxClass:
          fx?.kind === "buy"
            ? "gm-tile-fx-buy"
            : fx?.kind === "build"
              ? "gm-tile-fx-build"
              : fx?.kind === "bonus"
                ? "gm-tile-fx-bonus"
                : fx?.kind === "demolish"
                  ? "gm-tile-fx-demolish"
                  : "",
        ownerToken: ownerIdx >= 0 ? getSeatToken(ownerIdx) : null,
        tokensHere: tokensByPos.get(space.position) ?? [],
        isHighlighted: highlightSet.has(space.position),
        isSelected: selectedSet.has(space.position),
      };
    }),
  );
</script>

<div
  class="retro-shadow relative w-full rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-1 sm:p-1.5 {shaking
    ? 'gm-board-shake'
    : ''}"
>
  <div class="grid aspect-square w-full grid-cols-[repeat(11,minmax(0,1fr))] grid-rows-[repeat(11,minmax(0,1fr))] gap-[1.5px] rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[1.5px] sm:gap-[2px] sm:p-[2px]">
    {#each tiles as tile (tile.space.position)}
      <button
        type="button"
        style="grid-row: {tile.coords.row}; grid-column: {tile.coords.col}; {tile.ownerToken
          ? `box-shadow: inset 0 0 0 2px ${tile.ownerToken.color}; background: color-mix(in srgb, ${tile.ownerToken.color} 10%, var(--tile-bg));`
          : ''}"
        class="group relative flex h-full min-h-0 w-full min-w-0 items-center justify-center rounded-[2px] border {tile.space.kind ===
        'chance'
          ? 'bg-slate-900/85 border-white/10'
          : tile.space.kind === 'tax'
            ? 'bg-slate-900/90 border-white/10'
            : 'bg-[var(--tile-bg)] border-[var(--tile-border)]'} text-[var(--tile-ink)] transition-[filter,box-shadow,opacity] hover:z-10 hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {tile.fxClass} {tile.tokensHere
          .length > 0
          ? 'z-10'
          : ''} {tile.isHighlighted
          ? 'z-10 ring-2 ring-amber-400 brightness-105'
          : tile.isSelected
            ? 'z-10 ring-2 ring-gain'
            : ''} {tile.prop?.mortgaged ? 'opacity-65 grayscale-[40%]' : ''}"
        title="{tile.space.name}{tile.space.kind === 'company' ? ` — ${fmtCash(tile.space.price)}` : ''}"
        onclick={() => onTileClick(tile.space.position)}
      >
        <!-- Outer Color Band with Price Printed Inside (Clean spacious layout like reference!) -->
        {#if tile.space.kind === "company"}
          <div
            class="absolute flex items-center justify-center font-mono font-extrabold leading-none tabular-nums {tile.bandTextDark
              ? 'text-slate-950'
              : 'text-white'} {tile.coords.edge === 'top'
              ? 'inset-x-0 top-0 h-[25%] text-[6.5px] sm:text-[8.5px] lg:text-[9.5px]'
              : tile.coords.edge === 'bottom'
                ? 'inset-x-0 bottom-0 h-[25%] text-[6.5px] sm:text-[8.5px] lg:text-[9.5px]'
                : tile.coords.edge === 'left'
                  ? 'inset-y-0 left-0 w-[25%] text-[6.5px] sm:text-[8.5px] lg:text-[9.5px]'
                  : 'inset-y-0 right-0 w-[25%] text-[6.5px] sm:text-[8.5px] lg:text-[9.5px]'}"
            style="background: var(--sector-{tile.space.group});"
          >
            <span
              class="hidden md:inline {tile.coords.edge === 'left'
                ? '-rotate-90 whitespace-nowrap'
                : tile.coords.edge === 'right'
                  ? 'rotate-90 whitespace-nowrap'
                  : ''}"
            >
              {tile.prop?.mortgaged ? `M·${tile.prop.mortgageRoundsLeft ?? 0}r` : fmtCash(tile.space.price)}
            </span>
            {#if tile.prop && tile.prop.buildingLevel === 5}
              {#key tile.prop.buildingLevel}
                <span class="gm-level-badge-pop absolute right-[1px] top-[1px] rounded-[2px] bg-black/70 px-[2.5px] text-[6px] font-black text-amber-300 sm:text-[8px]">C</span>
              {/key}
            {:else if tile.prop && tile.prop.buildingLevel > 0}
              {#key tile.prop.buildingLevel}
                <span class="gm-level-badge-pop absolute right-[1px] top-[1px] rounded-[2px] bg-black/65 px-[2.5px] text-[6px] font-black text-white sm:text-[8px]">{tile.prop.buildingLevel}</span>
              {/key}
            {/if}
          </div>
        {/if}

        <!-- Spacious Real-Life Company Logo Body -->
        <div
          class="flex h-full w-full flex-col items-center justify-center overflow-hidden p-[2px] sm:p-[4px] {tile.space.kind === 'company'
            ? tile.coords.edge === 'top'
              ? 'pt-[28%]'
              : tile.coords.edge === 'bottom'
                ? 'pb-[28%]'
                : tile.coords.edge === 'left'
                  ? 'pl-[28%]'
                  : 'pr-[28%]'
            : ''}"
        >
          {#if tile.space.kind === "company"}
            <div class="flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden p-[1px] sm:p-[2.5px]">
              <CompanyEmblem space={tile.space} />
            </div>
          {:else if tile.space.kind === "tax"}
            <div class="flex max-w-full flex-col items-center justify-center overflow-hidden text-center leading-none">
              <span class="hidden text-[7px] font-extrabold uppercase tracking-tight text-white sm:block lg:text-[9px]">
                {tile.space.position === 4 ? "Income" : "Luxury"}
              </span>
              <span class="text-[5.5px] font-extrabold uppercase text-white sm:hidden">
                {tile.space.position === 4 ? "INC" : "LUX"}
              </span>
              <span class="hidden text-[6px] font-bold uppercase text-white/85 sm:block sm:text-[7.5px]">Tax</span>
              <span class="font-mono text-[5.5px] font-extrabold text-rose-400 tabular-nums sm:text-[7.5px] lg:text-[9px]">
                <span class="sm:hidden">{tile.space.position === 4 ? "$2k" : "$1k"}</span>
                <span class="hidden sm:inline">{fmtCash(tile.space.amount)}</span>
              </span>
            </div>
          {:else if tile.space.kind === "chance"}
            <CompanyEmblem space={tile.space} size={28} />
          {:else}
            <div class="flex h-full w-full items-center justify-center p-[2px]">
              <CompanyEmblem space={tile.space} size={46} />
            </div>
          {/if}
        </div>

        <!-- Owner seat dot (opposite the color band edge when owned) -->
        {#if tile.ownerToken}
          <span
            class="absolute flex h-2.5 w-2.5 items-center justify-center rounded-full border border-white text-[5.5px] font-bold leading-none shadow-sm sm:h-3.5 sm:w-3.5 sm:text-[7.5px] {tile.coords.edge === 'left'
              ? 'bottom-[1px] right-[1px]'
              : 'bottom-[1px] left-[1px]'}"
            style="background: {tile.ownerToken.color}; color: {tile.ownerToken.ink};"
          >
            {tile.ownerToken.glyph}
          </span>
        {/if}

        <!-- Mortgage pill (mobile visible) -->
        {#if tile.prop?.mortgaged}
          <span class="absolute right-[1px] top-[1px] rounded-[2px] bg-loss px-[2px] font-mono text-[6px] font-bold leading-none text-white sm:text-[7px]">
            M
          </span>
        {/if}

        <!-- Highlight pulse for Mystery/Triple targets -->
        {#if tile.isHighlighted}
          <span class="pointer-events-none absolute inset-0 animate-pulse border-2 border-amber-400"></span>
        {/if}

        <!-- Clipped expanding shockwave ripple -->
        {#if tile.fx}
          {#key tile.fx.id}
            <span class="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]">
              <span
                class="gm-tile-ripple absolute inset-1 rounded-full border-2"
                style="border-color: {tile.fx.color};"
              ></span>
            </span>
          {/key}
        {/if}

        <!-- Active player tokens sitting prominently on the tile (unclipped hop arc!) -->
        {#if tile.tokensHere.length > 0}
          <div class="pointer-events-none absolute inset-0 z-20 flex flex-wrap items-center justify-center gap-[2px]">
            {#each tile.tokensHere as item (`${item.player.id}-${item.hopId}`)}
              <span
                class="flex h-3.5 w-3.5 items-center justify-center rounded-full border-[2px] border-white text-[7px] font-black leading-none shadow-md sm:h-5 sm:w-5 sm:text-[10px] {item.hopId >
                0
                  ? item.slam
                    ? 'gm-token-slam'
                    : 'gm-token-hop'
                  : ''} {item.player.id === currentPlayerId ? 'gm-active-halo' : ''}"
                style="background: {item.tok.color}; color: {item.tok.ink};"
                title={item.player.name}
              >
                {item.tok.glyph}
              </span>
            {/each}
          </div>
        {/if}
      </button>
    {/each}

    <!-- Non-overlapping Center Cavity (exact 9×9 inner region with subtle tabletop felt vignette) -->
    <div
      class="relative flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-control)] bg-[var(--board-cavity)]"
      style="grid-row: 2 / 11; grid-column: 2 / 11; background-image: radial-gradient(circle at 50% 45%, rgba(255,255,255,0.06), transparent 72%);"
    >
      {#if center}
        {@render center()}
      {/if}
    </div>
  </div>
</div>

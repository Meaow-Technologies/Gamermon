<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PlayerState, PropertyState } from "@gamermon/monopoly-engine";
  import { BOARD_SPACES, fmtCash, getGridCoords, SHORT_NAMES } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";

  let {
    players,
    properties,
    currentPlayerId,
    highlightedPositions = [],
    selectedPositions = [],
    onTileClick,
    center,
  }: {
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    currentPlayerId: string;
    highlightedPositions?: number[];
    selectedPositions?: number[];
    onTileClick: (position: number) => void;
    center?: Snippet;
  } = $props();

  const highlightSet = $derived(new Set(highlightedPositions));
  const selectedSet = $derived(new Set(selectedPositions));

  function playersAt(pos: number): Array<{ player: PlayerState; seatIdx: number }> {
    const out: Array<{ player: PlayerState; seatIdx: number }> = [];
    players.forEach((p, idx) => {
      if (!p.bankrupt && p.position === pos) out.push({ player: p, seatIdx: idx });
    });
    return out;
  }

  function ownerSeatIdx(pos: number): number {
    const ownerId = properties[pos]?.ownerId;
    if (!ownerId) return -1;
    return players.findIndex((p) => p.id === ownerId);
  }
</script>

<div class="retro-shadow relative w-full rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-1.5 sm:p-2">
  <div class="grid aspect-square w-full grid-cols-11 grid-rows-11 gap-[2px] rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[2px]">
    {#each BOARD_SPACES as space (space.position)}
      {@const coords = getGridCoords(space.position)}
      {@const prop = space.kind === "company" ? properties[space.position] : undefined}
      {@const ownerIdx = ownerSeatIdx(space.position)}
      {@const ownerToken = ownerIdx >= 0 ? getSeatToken(ownerIdx) : null}
      {@const tokensHere = playersAt(space.position)}
      {@const isHighlighted = highlightSet.has(space.position)}
      {@const isSelected = selectedSet.has(space.position)}

      <button
        type="button"
        style="grid-row: {coords.row}; grid-column: {coords.col}; {ownerToken
          ? `box-shadow: inset 0 0 0 2px ${ownerToken.color};`
          : ''}"
        class="group relative flex h-full w-full flex-col items-center justify-between overflow-hidden rounded-[2px] border bg-[var(--tile-bg)] p-[1px] text-center text-[var(--tile-ink)] transition-all hover:z-10 hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {isHighlighted
          ? 'z-10 ring-2 ring-amber-400 brightness-105'
          : isSelected
            ? 'z-10 ring-2 ring-gain'
            : 'border-[var(--tile-border)]'} {prop?.mortgaged ? 'opacity-65 grayscale-[35%]' : ''}"
        title="{space.name}{space.kind === 'company' ? ` — ${fmtCash(space.price)}` : ''}"
        onclick={() => onTileClick(space.position)}
      >
        <!-- Color band for companies -->
        {#if space.kind === "company"}
          <div
            class="flex w-full shrink-0 items-center justify-center gap-[1px] font-mono text-[6px] font-extrabold leading-none text-white sm:text-[8px] {coords.edge ===
            'left'
              ? 'h-full w-[26%] flex-col self-end'
              : coords.edge === 'right'
                ? 'h-full w-[26%] flex-col self-start'
                : 'h-[25%] w-full'}"
            style="background: var(--sector-{space.group}); {coords.edge === 'bottom'
              ? 'order: 3;'
              : coords.edge === 'left'
                ? 'position: absolute; right: 0; top: 0;'
                : coords.edge === 'right'
                  ? 'position: absolute; left: 0; top: 0;'
                  : ''}"
          >
            {#if prop && prop.buildingLevel === 5}
              <span class="rounded-[1px] bg-black/35 px-[2px] text-[6px] text-amber-300 sm:text-[8px]">C</span>
            {:else if prop && prop.buildingLevel > 0}
              <span class="rounded-[1px] bg-black/35 px-[2px] text-[6px] sm:text-[8px]">{prop.buildingLevel}</span>
            {/if}
          </div>
        {/if}

        <!-- Main tile body -->
        <div
          class="flex min-h-0 flex-1 flex-col items-center justify-center px-[1px] {space.kind ===
            'company' && coords.edge === 'left'
            ? 'pr-[28%]'
            : space.kind === 'company' && coords.edge === 'right'
              ? 'pl-[28%]'
              : ''}"
        >
          <div class="hidden sm:flex">
            <CompanyEmblem {space} size={space.kind === "company" ? 20 : 24} />
          </div>
          <div class="flex sm:hidden">
            <CompanyEmblem {space} size={space.kind === "company" ? 13 : 16} />
          </div>

          <span class="mt-[1px] hidden max-w-full truncate font-sans text-[7px] font-bold leading-none lg:block xl:text-[8px]">
            {SHORT_NAMES[space.position] ?? space.name}
          </span>

          {#if space.kind === "company"}
            <span class="hidden font-mono text-[6px] font-bold leading-none opacity-80 tabular-nums md:block xl:text-[7.5px]">
              {prop?.mortgaged
                ? `M·${prop.mortgageRoundsLeft ?? 0}r`
                : fmtCash(space.price)}
            </span>
          {:else if space.kind === "tax"}
            <span class="hidden font-mono text-[6px] font-bold leading-none text-loss md:block xl:text-[7px]">
              {fmtCash(space.amount)}
            </span>
          {/if}
        </div>

        <!-- Owner seat dot -->
        {#if ownerToken}
          <span
            class="absolute top-[1px] right-[1px] flex h-2.5 w-2.5 items-center justify-center rounded-full border border-white text-[6px] font-bold leading-none sm:h-3.5 sm:w-3.5 sm:text-[8px]"
            style="background: {ownerToken.color}; color: {ownerToken.ink};"
          >
            {ownerToken.glyph}
          </span>
        {/if}

        <!-- Mortgage pill (mobile visible) -->
        {#if prop?.mortgaged}
          <span class="absolute bottom-[1px] left-[1px] rounded-[2px] bg-loss px-[2px] font-mono text-[6px] font-bold leading-none text-white sm:text-[7px]">
            M
          </span>
        {/if}

        <!-- Highlight pulse dot for Mystery/Triple targets -->
        {#if isHighlighted}
          <span class="absolute inset-0 animate-pulse border-2 border-amber-400 pointer-events-none"></span>
        {/if}

        <!-- Active player tokens sitting on this space -->
        {#if tokensHere.length > 0}
          <div class="pointer-events-none absolute inset-x-0 bottom-[1px] flex flex-wrap items-center justify-center gap-[1px] sm:bottom-[2px] sm:gap-[2px]">
            {#each tokensHere as item (item.player.id)}
              {@const tok = getSeatToken(item.seatIdx)}
              <span
                class="flex h-3 w-3 items-center justify-center rounded-full border-[1.5px] border-white text-[7px] font-bold leading-none shadow-sm sm:h-4 sm:w-4 sm:text-[9px] {item
                  .player.id === currentPlayerId
                  ? 'ring-2 ring-amber-300'
                  : ''}"
                style="background: {tok.color}; color: {tok.ink};"
                title={item.player.name}
              >
                {tok.glyph}
              </span>
            {/each}
          </div>
        {/if}
      </button>
    {/each}

    <!-- Non-overlapping Center Cavity (exact 9×9 inner region) -->
    <div
      class="relative flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-control)] bg-[var(--board-cavity)]"
      style="grid-row: 2 / 11; grid-column: 2 / 11;"
    >
      {#if center}
        {@render center()}
      {/if}
    </div>
  </div>
</div>

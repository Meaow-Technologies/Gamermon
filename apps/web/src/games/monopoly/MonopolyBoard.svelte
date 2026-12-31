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

  const seatIndexById = $derived(new Map(players.map((p, idx) => [p.id, idx])));

  const tokensByPos = $derived.by(() => {
    const map = new Map<number, Array<{ player: PlayerState; tok: ReturnType<typeof getSeatToken> }>>();
    players.forEach((p, idx) => {
      if (p.bankrupt) return;
      const list = map.get(p.position) ?? [];
      list.push({ player: p, tok: getSeatToken(idx) });
      map.set(p.position, list);
    });
    return map;
  });

  const tiles = $derived(
    BOARD_SPACES.map((space) => {
      const coords = getGridCoords(space.position);
      const prop = space.kind === "company" ? properties[space.position] : undefined;
      const ownerIdx = prop?.ownerId ? (seatIndexById.get(prop.ownerId) ?? -1) : -1;
      return {
        space,
        coords,
        prop,
        ownerToken: ownerIdx >= 0 ? getSeatToken(ownerIdx) : null,
        tokensHere: tokensByPos.get(space.position) ?? [],
        isHighlighted: highlightSet.has(space.position),
        isSelected: selectedSet.has(space.position),
      };
    }),
  );
</script>

<div class="retro-shadow relative w-full rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-1.5 sm:p-2">
  <div class="grid aspect-square w-full grid-cols-11 grid-rows-11 gap-[2px] rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[2px]">
    {#each tiles as tile (tile.space.position)}
      <button
        type="button"
        style="grid-row: {tile.coords.row}; grid-column: {tile.coords.col}; {tile.ownerToken
          ? `box-shadow: inset 0 0 0 2px ${tile.ownerToken.color};`
          : ''}"
        class="group relative flex h-full w-full flex-col items-center justify-between overflow-hidden rounded-[2px] border bg-[var(--tile-bg)] p-[1px] text-center text-[var(--tile-ink)] transition-all hover:z-10 hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {tile.isHighlighted
          ? 'z-10 ring-2 ring-amber-400 brightness-105'
          : tile.isSelected
            ? 'z-10 ring-2 ring-gain'
            : 'border-[var(--tile-border)]'} {tile.prop?.mortgaged ? 'opacity-65 grayscale-[35%]' : ''}"
        title="{tile.space.name}{tile.space.kind === 'company' ? ` — ${fmtCash(tile.space.price)}` : ''}"
        onclick={() => onTileClick(tile.space.position)}
      >
        <!-- Color band for companies -->
        {#if tile.space.kind === "company"}
          <div
            class="flex w-full shrink-0 items-center justify-center gap-[1px] font-mono text-[6px] font-extrabold leading-none text-white sm:text-[8px] {tile.coords.edge ===
            'left'
              ? 'h-full w-[26%] flex-col self-end'
              : tile.coords.edge === 'right'
                ? 'h-full w-[26%] flex-col self-start'
                : 'h-[25%] w-full'}"
            style="background: var(--sector-{tile.space.group}); {tile.coords.edge === 'bottom'
              ? 'order: 3;'
              : tile.coords.edge === 'left'
                ? 'position: absolute; right: 0; top: 0;'
                : tile.coords.edge === 'right'
                  ? 'position: absolute; left: 0; top: 0;'
                  : ''}"
          >
            {#if tile.prop && tile.prop.buildingLevel === 5}
              <span class="rounded-[1px] bg-black/35 px-[2px] text-[6px] text-amber-300 sm:text-[8px]">C</span>
            {:else if tile.prop && tile.prop.buildingLevel > 0}
              <span class="rounded-[1px] bg-black/35 px-[2px] text-[6px] sm:text-[8px]">{tile.prop.buildingLevel}</span>
            {/if}
          </div>
        {/if}

        <!-- Main tile body -->
        <div
          class="flex min-h-0 flex-1 flex-col items-center justify-center px-[1px] {tile.space.kind ===
            'company' && tile.coords.edge === 'left'
            ? 'pr-[28%]'
            : tile.space.kind === 'company' && tile.coords.edge === 'right'
              ? 'pl-[28%]'
              : ''}"
        >
          <div class="hidden sm:flex">
            <CompanyEmblem space={tile.space} size={tile.space.kind === "company" ? 20 : 24} />
          </div>
          <div class="flex sm:hidden">
            <CompanyEmblem space={tile.space} size={tile.space.kind === "company" ? 13 : 16} />
          </div>

          <span class="mt-[1px] hidden max-w-full truncate font-sans text-[7px] font-bold leading-none lg:block xl:text-[8px]">
            {SHORT_NAMES[tile.space.position] ?? tile.space.name}
          </span>

          {#if tile.space.kind === "company"}
            <span class="hidden font-mono text-[6px] font-bold leading-none opacity-80 tabular-nums md:block xl:text-[7.5px]">
              {tile.prop?.mortgaged
                ? `M·${tile.prop.mortgageRoundsLeft ?? 0}r`
                : fmtCash(tile.space.price)}
            </span>
          {:else if tile.space.kind === "tax"}
            <span class="hidden font-mono text-[6px] font-bold leading-none text-loss md:block xl:text-[7px]">
              {fmtCash(tile.space.amount)}
            </span>
          {/if}
        </div>

        <!-- Owner seat dot -->
        {#if tile.ownerToken}
          <span
            class="absolute top-[1px] right-[1px] flex h-2.5 w-2.5 items-center justify-center rounded-full border border-white text-[6px] font-bold leading-none sm:h-3.5 sm:w-3.5 sm:text-[8px]"
            style="background: {tile.ownerToken.color}; color: {tile.ownerToken.ink};"
          >
            {tile.ownerToken.glyph}
          </span>
        {/if}

        <!-- Mortgage pill (mobile visible) -->
        {#if tile.prop?.mortgaged}
          <span class="absolute bottom-[1px] left-[1px] rounded-[2px] bg-loss px-[2px] font-mono text-[6px] font-bold leading-none text-white sm:text-[7px]">
            M
          </span>
        {/if}

        <!-- Highlight pulse dot for Mystery/Triple targets -->
        {#if tile.isHighlighted}
          <span class="pointer-events-none absolute inset-0 animate-pulse border-2 border-amber-400"></span>
        {/if}

        <!-- Active player tokens sitting on this space -->
        {#if tile.tokensHere.length > 0}
          <div class="pointer-events-none absolute inset-x-0 bottom-[1px] flex flex-wrap items-center justify-center gap-[1px] sm:bottom-[2px] sm:gap-[2px]">
            {#each tile.tokensHere as item (item.player.id)}
              <span
                class="flex h-3 w-3 items-center justify-center rounded-full border-[1.5px] border-white text-[7px] font-bold leading-none shadow-sm sm:h-4 sm:w-4 sm:text-[9px] {item
                  .player.id === currentPlayerId
                  ? 'ring-2 ring-amber-300'
                  : ''}"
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

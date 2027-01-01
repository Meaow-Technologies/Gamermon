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
    seatColorIndexById = {},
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
    seatColorIndexById?: Record<string, number>;
    highlightedPositions?: number[];
    selectedPositions?: number[];
    visualPositions?: Record<string, number>;
    hopTicks?: Record<string, { id: number; slam: boolean }>;
    tileFx?: Record<number, TileFx>;
    shaking?: boolean;
    onTileClick: (position: number) => void;
    center?: Snippet;
  } = $props();

  // Horizontal wordmarks rotated vertically inside tall top/bottom cards so logos render ~2x bigger!
  const ROTATE_ON_TB = new Set([
    "walmart",
    "visa",
    "nike",
    "zara",
    "adidas",
    "qatar-airways",
    "ryanair",
    "turkish-airlines",
    "paypal",
    "amazon",
    "aliexpress",
    "fedex",
    "ebay",
  ]);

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
      const tok = getSeatToken(seatColorIndexById[p.id] ?? idx);
      list.push({ player: p, tok, hopId: hop?.id ?? 0, slam: hop?.slam ?? false });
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
      const isTB = coords.edge === "top" || coords.edge === "bottom";
      const bandTextDark = space.kind === "company" && space.group === "marketplaces";
      const rotateLogo = space.kind === "company" && isTB && ROTATE_ON_TB.has(space.id);
      return {
        space,
        coords,
        prop,
        fx,
        bandTextDark,
        rotateLogo,
        stars:
          prop && prop.buildingLevel > 0 && prop.buildingLevel < 5
            ? Array.from({ length: prop.buildingLevel }, (_, i) => i)
            : [],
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
        ownerToken: ownerIdx >= 0 ? getSeatToken(seatColorIndexById[prop!.ownerId!] ?? ownerIdx) : null,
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
  <!-- Slightly deeper outer property ring (1.62fr) gives bigger price strips & crystal-clear mobile legibility! -->
  <div class="grid aspect-square w-full grid-cols-[1.62fr_repeat(9,minmax(0,1fr))_1.62fr] grid-rows-[1.62fr_repeat(9,minmax(0,1fr))_1.62fr] gap-[1.5px] rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[1.5px] sm:gap-[2px] sm:p-[2px]">
    {#each tiles as tile (tile.space.position)}
      <button
        type="button"
        style="grid-row: {tile.coords.row}; grid-column: {tile.coords.col}; {tile.ownerToken
          ? `box-shadow: inset 0 0 0 2.5px ${tile.ownerToken.color}; background: color-mix(in srgb, ${tile.ownerToken.color} 11%, var(--tile-bg));`
          : ''}"
        class="group relative flex h-full min-h-0 w-full min-w-0 items-center justify-center rounded-[2px] border {tile.space.kind ===
          'chance' || tile.space.kind === 'tax'
          ? 'border-white/10 bg-[#121626]'
          : 'border-[var(--tile-border)] bg-[var(--tile-bg)]'} text-[var(--tile-ink)] transition-[filter,box-shadow,opacity] hover:z-10 hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {tile.fxClass} {tile.tokensHere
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
        <!-- Outer Color Price Band (bigger 27% glossy tab with shining crisp price/rent text!) -->
        {#if tile.space.kind === "company"}
          <div
            class="gm-band-gloss absolute flex items-center justify-center font-mono font-black leading-none tabular-nums {tile.bandTextDark
              ? 'gm-band-shine-dark text-slate-950'
              : 'gm-band-shine text-white'} {tile.coords.edge === 'top'
              ? 'inset-x-0 top-0 h-[27%] text-[6.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
              : tile.coords.edge === 'bottom'
                ? 'inset-x-0 bottom-0 h-[27%] text-[6.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
                : tile.coords.edge === 'left'
                  ? 'inset-y-0 left-0 w-[27%] text-[6.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
                  : 'inset-y-0 right-0 w-[27%] text-[6.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'}"
            style="background-color: var(--sector-{tile.space.group});"
          >
            <span
              class="whitespace-nowrap {tile.coords.edge === 'left'
                ? '-rotate-90'
                : tile.coords.edge === 'right'
                  ? 'rotate-90'
                  : ''}"
            >
              {tile.prop?.mortgaged ? `M${tile.prop.mortgageRoundsLeft ?? 0}` : fmtCash(tile.space.price)}
            </span>
          </div>

          <!-- Perfectly Aligned Houses / Stars Strip hugging the inner edge of THIS tile's color band -->
          {#if tile.prop && tile.prop.buildingLevel > 0}
            {#key tile.prop.buildingLevel}
              <div
                class="gm-level-badge-pop pointer-events-none absolute z-10 flex items-center justify-center gap-[1px] {tile.coords.edge ===
                'top'
                  ? 'inset-x-0 top-[27%] -translate-y-1/2 flex-row'
                  : tile.coords.edge === 'bottom'
                    ? 'inset-x-0 bottom-[27%] translate-y-1/2 flex-row'
                    : tile.coords.edge === 'left'
                      ? 'inset-y-0 left-[27%] -translate-x-1/2 flex-col'
                      : 'inset-y-0 right-[27%] translate-x-1/2 flex-col'}"
              >
                {#if tile.prop.buildingLevel === 5}
                  <span
                    class="flex h-3 w-3 items-center justify-center rounded-full border border-amber-900 bg-amber-400 text-[7px] font-black leading-none text-amber-950 shadow-sm sm:h-4 sm:w-4 sm:text-[9px]"
                    title="Corporation (Lv 5)"
                  >
                    ★
                  </span>
                {:else}
                  {#each tile.stars as s (s)}
                    <span
                      class="flex h-2.5 w-2.5 items-center justify-center rounded-[2px] border border-emerald-950 bg-emerald-500 text-[6px] font-black leading-none text-white shadow-sm sm:h-3 sm:w-3 sm:text-[7.5px]"
                      title="Branch"
                    >
                      ★
                    </span>
                  {/each}
                {/if}
              </div>
            {/key}
          {/if}
        {/if}

        <!-- Large Crisp Real-Life Company Logo Body (strictly bounded inside non-band area!) -->
        <div
          class="absolute flex items-center justify-center overflow-hidden {tile.space.kind === 'company'
            ? tile.coords.edge === 'top'
              ? 'inset-x-0 bottom-0 top-[27%] p-[2.5px] sm:p-[4px]'
              : tile.coords.edge === 'bottom'
                ? 'inset-x-0 bottom-[27%] top-0 p-[2.5px] sm:p-[4px]'
                : tile.coords.edge === 'left'
                  ? 'inset-y-0 left-[27%] right-0 p-[2.5px] sm:p-[4px]'
                  : 'inset-y-0 left-0 right-[27%] p-[2.5px] sm:p-[4px]'
            : 'inset-0 p-[2px] sm:p-[4px]'}"
        >
          {#if tile.space.kind === "company"}
            <div
              class="flex min-h-0 min-w-0 items-center justify-center overflow-hidden {tile.rotateLogo
                ? 'h-[68%] w-[90%] -rotate-90'
                : 'h-full w-full'}"
            >
              <CompanyEmblem space={tile.space} />
            </div>
          {:else if tile.space.kind === "tax"}
            <div class="flex max-w-full flex-col items-center justify-center overflow-hidden text-center leading-tight">
              <span class="hidden text-[7px] font-extrabold uppercase tracking-tight text-white sm:block lg:text-[9.5px]">
                {tile.space.position === 4 ? "Income" : "Luxury"}
              </span>
              <span class="text-[5.5px] font-extrabold uppercase text-white sm:hidden">
                {tile.space.position === 4 ? "INC" : "LUX"}
              </span>
              <span class="hidden text-[6.5px] font-bold uppercase text-white/85 sm:block lg:text-[8px]">Tax</span>
              <span class="font-mono text-[5.5px] font-extrabold text-rose-400 tabular-nums sm:text-[8px] lg:text-[9.5px]">
                <span class="sm:hidden">{tile.space.position === 4 ? "$2k" : "$1k"}</span>
                <span class="hidden sm:inline">{fmtCash(tile.space.amount)}</span>
              </span>
            </div>
          {:else if tile.space.kind === "chance"}
            <CompanyEmblem space={tile.space} size={34} />
          {:else}
            <div class="flex h-full w-full items-center justify-center p-[2px] sm:p-[4px]">
              <CompanyEmblem space={tile.space} size={58} />
            </div>
          {/if}
        </div>

        <!-- Subtle owner corner pip (only when owned, tucked cleanly opposite the color band) -->
        {#if tile.ownerToken}
          <span
            class="absolute z-10 h-2.5 w-2.5 rounded-full border border-white shadow-sm sm:h-3 sm:w-3 {tile.coords.edge === 'top'
              ? 'bottom-[2px] right-[2px]'
              : tile.coords.edge === 'bottom'
                ? 'right-[2px] top-[2px]'
                : tile.coords.edge === 'left'
                  ? 'bottom-[2px] right-[2px]'
                  : 'bottom-[2px] left-[2px]'}"
            style="background: {tile.ownerToken.color};"
            aria-hidden="true"
          ></span>
        {/if}

        <!-- Mortgage pill -->
        {#if tile.prop?.mortgaged}
          <span class="absolute left-[2px] top-[2px] z-10 rounded-[2px] bg-loss px-[3px] font-mono text-[6px] font-black leading-none text-white sm:text-[7.5px]">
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
                class="flex h-3 w-3 items-center justify-center rounded-full border-[1.5px] border-white text-[6px] font-black leading-none shadow-md sm:h-5 sm:w-5 sm:border-[2px] sm:text-[10px] {item.hopId >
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

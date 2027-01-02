<script lang="ts">
  import type { Snippet } from "svelte";
  import type { BoardEdition } from "@gamermon/shared";
  import { calculateRent, type PlayerState, type PropertyState } from "@gamermon/monopoly-engine";
  import { BOARD_SPACES, fmtCash, getGridCoords } from "./art/boardData.js";
  import { getThemedSkin, resolveThemedSpace } from "./art/boardEditions.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";
  import type { TileFx } from "./motion.svelte.js";

  let {
    players,
    properties,
    currentPlayerId,
    edition = "modern",
    seatColorIndexById = {},
    highlightedPositions = [],
    selectedPositions = [],
    visualPositions = {},
    moveStepMs = {},
    hopTicks = {},
    tileFx = {},
    shaking = false,
    onTileClick,
    center,
  }: {
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    currentPlayerId: string;
    edition?: BoardEdition;
    seatColorIndexById?: Record<string, number>;
    highlightedPositions?: number[];
    selectedPositions?: number[];
    visualPositions?: Record<string, number>;
    moveStepMs?: Record<string, number>;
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

  // Reactive breakpoint matching Tailwind `sm:` (640px) so GPU bead positions match mobile (2.15fr) vs desktop (1.62fr) tracks!
  let isSmUp = $state(
    typeof window !== "undefined" ? window.matchMedia("(min-width: 640px)").matches : true,
  );
  $effect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 640px)");
    isSmUp = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      isSmUp = e.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  });

  // Exact CSS Grid track weights:
  //   - Phone (<640px): `2.15fr repeat(9, 1fr) 2.15fr` -> smaller inner square, ~22% bigger tiles!
  //   - Tablet/Desktop (>=640px): `1.62fr repeat(9, 1fr) 1.62fr`
  const edgeWeight = $derived(isSmUp ? 1.62 : 2.15);
  const trackWeights = $derived([edgeWeight, 1, 1, 1, 1, 1, 1, 1, 1, 1, edgeWeight]);
  const totalTrackWeight = $derived(9 + edgeWeight * 2);

  function trackCenterPct(track1Based: number): number {
    let acc = 0;
    for (let i = 0; i < track1Based - 1; i++) acc += trackWeights[i]!;
    acc += trackWeights[track1Based - 1]! / 2;
    return (acc / totalTrackWeight) * 100;
  }

  function tokenOffset(idxInTile: number, count: number): [number, number] {
    if (count <= 1) return [0, 0];
    if (count === 2) return idxInTile === 0 ? [-1.5, 0] : [1.5, 0];
    if (count === 3) {
      return idxInTile === 0 ? [0, -1.35] : idxInTile === 1 ? [-1.55, 1.1] : [1.55, 1.1];
    }
    const pts: Array<[number, number]> = [
      [-1.55, -1.25],
      [1.55, -1.25],
      [-1.55, 1.25],
      [1.55, 1.25],
      [0, 0],
    ];
    return pts[idxInTile % pts.length]!;
  }

  const activeTokens = $derived.by(() => {
    const groups = new Map<number, PlayerState[]>();
    for (const p of players) {
      if (p.bankrupt) continue;
      const pos = visualPositions[p.id] ?? p.position;
      const list = groups.get(pos) ?? [];
      list.push(p);
      groups.set(pos, list);
    }

    return players
      .map((p, seatIdx) => {
        if (p.bankrupt) return null;
        const pos = visualPositions[p.id] ?? p.position;
        const coords = getGridCoords(pos);
        const sameTile = groups.get(pos) ?? [p];
        const idxInTile = sameTile.indexOf(p);
        const [ox, oy] = tokenOffset(idxInTile, sameTile.length);
        const hop = hopTicks[p.id];
        return {
          player: p,
          tok: getSeatToken(seatColorIndexById[p.id] ?? seatIdx),
          xPct: trackCenterPct(coords.col) + ox,
          yPct: trackCenterPct(coords.row) + oy,
          glideMs: moveStepMs[p.id] ?? 290,
          hopId: hop?.id ?? 0,
          slam: hop?.slam ?? false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  });

  const tiles = $derived(
    BOARD_SPACES.map((rawSpace) => {
      const space = resolveThemedSpace(rawSpace, edition);
      const skin = getThemedSkin(rawSpace.position, edition);
      const coords = getGridCoords(space.position);
      const prop = space.kind === "company" ? properties[space.position] : undefined;
      const ownerIdx = prop?.ownerId ? (seatIndexById.get(prop.ownerId) ?? -1) : -1;
      const fx = tileFx[space.position];
      const isTB = coords.edge === "top" || coords.edge === "bottom";
      const bandTextDark = space.kind === "company" && space.group === "marketplaces";
      const isSelfTitled = Boolean(skin?.selfTitled);
      const rotateLogo =
        space.kind === "company" &&
        isTB &&
        (skin ? isSelfTitled : ROTATE_ON_TB.has(space.id));
      let bandLabel = "";
      let bandTitle = space.name;
      if (space.kind === "company") {
        if (prop?.mortgaged) {
          bandLabel = `M${prop.mortgageRoundsLeft ?? 0}`;
          bandTitle = `${space.name} — Mortgaged (${bandLabel})`;
        } else if (prop?.ownerId) {
          if (space.group === "industry") {
            const perPip = calculateRent(space.position, properties, 1);
            bandLabel = `×${perPip}`;
            bandTitle = `${space.name} — Rent ${fmtCash(perPip)} × dice roll`;
          } else {
            const liveRent = calculateRent(space.position, properties, 0);
            bandLabel = fmtCash(liveRent);
            bandTitle = `${space.name} — Rent ${bandLabel}`;
          }
        } else {
          bandLabel = fmtCash(space.price);
          bandTitle = `${space.name} — ${bandLabel}`;
        }
      }
      return {
        space,
        coords,
        prop,
        fx,
        bandTextDark,
        rotateLogo,
        logoFileOverride: skin?.logoFile ?? null,
        showLabel: Boolean(skin && !isSelfTitled),
        bandLabel,
        bandTitle,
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
        isHighlighted: highlightSet.has(space.position),
        isSelected: selectedSet.has(space.position),
      };
    }),
  );
</script>

<div
  data-edition={edition}
  class="retro-shadow relative w-full rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-1 sm:p-1.5 {shaking
    ? 'gm-board-shake'
    : ''}"
>
  <!-- Deeper outer ring on phones (2.15fr) shrinks the inner square so tiles are ~22% bigger & clearer! -->
  <div class="relative grid aspect-square w-full grid-cols-[2.15fr_repeat(9,minmax(0,1fr))_2.15fr] grid-rows-[2.15fr_repeat(9,minmax(0,1fr))_2.15fr] gap-[1.5px] rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[1.5px] sm:grid-cols-[1.62fr_repeat(9,minmax(0,1fr))_1.62fr] sm:grid-rows-[1.62fr_repeat(9,minmax(0,1fr))_1.62fr] sm:gap-[2px] sm:p-[2px]">
    {#each tiles as tile (tile.space.position)}
      <button
        type="button"
        data-gm-keep-popup="true"
        style="grid-row: {tile.coords.row}; grid-column: {tile.coords.col}; {tile.ownerToken
          ? `box-shadow: inset 0 0 0 2.5px ${tile.ownerToken.color}; background: color-mix(in srgb, ${tile.ownerToken.color} 11%, var(--tile-bg));`
          : ''}"
        class="group relative flex h-full min-h-0 w-full min-w-0 items-center justify-center rounded-[2px] border {tile.space.kind ===
          'chance' || tile.space.kind === 'tax'
          ? 'border-white/10 bg-[#121626]'
          : 'border-[var(--tile-border)] bg-[var(--tile-bg)]'} text-[var(--tile-ink)] transition-[filter,box-shadow,opacity] hover:z-10 hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {tile.fxClass} {tile.isHighlighted
          ? 'z-10 ring-2 ring-amber-400 brightness-105'
          : tile.isSelected
            ? 'z-10 ring-2 ring-gain'
            : ''} {tile.prop?.mortgaged ? 'opacity-65 grayscale-[40%]' : ''}"
        title={tile.bandTitle}
        onclick={() => onTileClick(tile.space.position)}
      >
        <!-- Outer Color Price Band (bigger 27% glossy tab with shining crisp price/rent text!) -->
        {#if tile.space.kind === "company"}
          <div
            class="gm-band-gloss absolute flex items-center justify-center font-mono font-black leading-none tabular-nums {tile.bandTextDark
              ? 'gm-band-shine-dark text-slate-950'
              : 'gm-band-shine text-white'} {tile.coords.edge === 'top'
              ? 'inset-x-0 top-0 h-[27%] text-[7.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
              : tile.coords.edge === 'bottom'
                ? 'inset-x-0 bottom-0 h-[27%] text-[7.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
                : tile.coords.edge === 'left'
                  ? 'inset-y-0 left-0 w-[27%] text-[7.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'
                  : 'inset-y-0 right-0 w-[27%] text-[7.25px] tracking-[-0.025em] sm:text-[9px] lg:text-[10.5px]'}"
            style="background-color: var(--sector-{tile.space.group});"
          >
            <span
              class="whitespace-nowrap {tile.coords.edge === 'left'
                ? '-rotate-90'
                : tile.coords.edge === 'right'
                  ? 'rotate-90'
                  : ''}"
            >
              {tile.bandLabel}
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
            {#if tile.showLabel}
              <div class="flex h-full w-full flex-col items-center justify-center gap-[1px] overflow-hidden p-[1px]">
                <div class="flex h-[68%] w-full items-center justify-center overflow-hidden">
                  <CompanyEmblem space={tile.space} logoFileOverride={tile.logoFileOverride} />
                </div>
                <span class="hidden w-full truncate text-center font-display text-[6px] font-black leading-none text-[var(--tile-ink)] sm:block lg:text-[7.5px]">
                  {tile.space.name}
                </span>
              </div>
            {:else}
              <div
                class="flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden"
                style={tile.rotateLogo ? "container-type: size;" : undefined}
              >
                <div
                  class="flex items-center justify-center overflow-hidden {tile.rotateLogo
                    ? '-rotate-90 shrink-0'
                    : 'h-full w-full'}"
                  style={tile.rotateLogo ? "width: 88cqh; height: 82cqw;" : undefined}
                >
                  <CompanyEmblem space={tile.space} logoFileOverride={tile.logoFileOverride} />
                </div>
              </div>
            {/if}
          {:else if tile.space.kind === "tax"}
            <div class="flex max-w-full flex-col items-center justify-center overflow-hidden text-center leading-tight">
              <span class="hidden text-[7px] font-extrabold uppercase tracking-tight text-white sm:block lg:text-[9.5px]">
                {tile.space.position === 4 ? "Income" : "Luxury"}
              </span>
              <span class="text-[6.5px] font-extrabold uppercase text-white sm:hidden">
                {tile.space.position === 4 ? "INC" : "LUX"}
              </span>
              <span class="hidden text-[6.5px] font-bold uppercase text-white/85 sm:block lg:text-[8px]">Tax</span>
              <span class="font-mono text-[6.5px] font-extrabold text-rose-400 tabular-nums sm:text-[8px] lg:text-[9.5px]">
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

      </button>
    {/each}

    <!-- Persistent GPU-composited player bead overlay (overflow-hidden stops translated inset-0 layers from inflating scrollWidth!) -->
    <div class="pointer-events-none absolute inset-[1.5px] z-20 overflow-hidden sm:inset-[2px]" aria-hidden="true">
      {#each activeTokens as item (item.player.id)}
        <div
          class="absolute inset-0 will-change-transform"
          style="transform: translate3d({item.xPct}%, {item.yPct}%, 0); transition: transform {item.glideMs}ms cubic-bezier(0.37, 0, 0.63, 1);"
        >
          {#key item.hopId}
            <span
              class="absolute left-0 top-0 flex h-4 w-4 items-center justify-center rounded-full border-[1.5px] border-white text-[7.5px] font-black leading-none shadow-md sm:h-5.5 sm:w-5.5 sm:border-[2px] sm:text-[10.5px] {item.hopId >
              0
                ? item.slam
                  ? 'gm-token-slam'
                  : 'gm-token-hop'
                : ''} {item.player.id === currentPlayerId ? 'gm-active-halo' : ''}"
              style="--gm-hop-dur: {item.glideMs}ms; background: {item.tok.color}; color: {item.tok.ink}; transform: translate3d(-50%, -50%, 0);"
              title={item.player.name}
            >
              {item.tok.glyph}
            </span>
          {/key}
        </div>
      {/each}
    </div>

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

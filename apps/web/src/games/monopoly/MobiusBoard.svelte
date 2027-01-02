<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    calculateRent,
    getMobiusRing,
    MOBIUS_RINGS,
    MOBIUS_SPACES,
    type BoardSpace,
    type PlayerState,
    type PropertyState,
  } from "@gamermon/monopoly-engine";
  import { fmtCash } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";
  import type { TileFx } from "./motion.svelte.js";

  let {
    players,
    properties,
    currentPlayerId,
    unlockedRings = 1,
    diceEra = 1,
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
    unlockedRings?: 1 | 2 | 3;
    diceEra?: 1 | 2 | 3;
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

  // Horizontal wordmarks rotated vertically inside tall top/bottom Ring 0 cards
  const ROTATE_ON_TB = new Set([
    "walmart", "visa", "nike", "zara", "adidas",
    "qatar-airways", "ryanair", "turkish-airlines",
    "paypal", "amazon", "aliexpress", "fedex", "ebay",
  ]);

  const highlightSet = $derived(new Set(highlightedPositions));
  const selectedSet = $derived(new Set(selectedPositions));
  const seatIndexById = $derived(new Map(players.map((p, idx) => [p.id, idx])));

  // Zone-streaming: follow the acting player's ring automatically unless user taps radar to peek.
  let peekRing = $state<0 | 1 | 2 | null>(null);
  let lastFollowedTurn = $state<string>("");

  const currentPlayerPos = $derived.by(() => {
    const p = players.find((x) => x.id === currentPlayerId);
    if (!p) return 0;
    return visualPositions[p.id] ?? p.position;
  });
  const activePlayerRing = $derived(getMobiusRing(currentPlayerPos));

  $effect(() => {
    const key = `${currentPlayerId}-${activePlayerRing}`;
    if (key !== lastFollowedTurn) {
      lastFollowedTurn = key;
      peekRing = null;
    }
  });

  const viewRing = $derived<0 | 1 | 2>(peekRing ?? activePlayerRing);
  const ringMeta = $derived(MOBIUS_RINGS[viewRing]!);
  const isAllRingsPreview = $state<{ open: boolean }>({ open: false });

  // Counts of players standing on each ring (for pill badges & radar pulse)
  const playerCountByRing = $derived.by(() => {
    const counts = [0, 0, 0];
    for (const p of players) {
      if (p.bankrupt) continue;
      const r = getMobiusRing(visualPositions[p.id] ?? p.position);
      counts[r] = (counts[r] ?? 0) + 1;
    }
    return counts;
  });

  // Reactive breakpoint matching Tailwind `sm:` (640px)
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

  interface GridCoord {
    row: number;
    col: number;
    edge: "top" | "right" | "bottom" | "left" | "corner";
  }

  function getRingCoords(pos: number, ringIdx: 0 | 1 | 2): GridCoord {
    const meta = MOBIUS_RINGS[ringIdx]!;
    const s = meta.sides;
    const d = s + 1;
    const local = pos - meta.startPos;
    if (local === 0) return { row: 1, col: 1, edge: "corner" };
    if (local > 0 && local < s) return { row: 1, col: local + 1, edge: "top" };
    if (local === s) return { row: 1, col: d, edge: "corner" };
    if (local > s && local < 2 * s) return { row: local - s + 1, col: d, edge: "right" };
    if (local === 2 * s) return { row: d, col: d, edge: "corner" };
    if (local > 2 * s && local < 3 * s) return { row: d, col: d - (local - 2 * s), edge: "bottom" };
    if (local === 3 * s) return { row: d, col: 1, edge: "corner" };
    return { row: d - (local - 3 * s), col: 1, edge: "left" };
  }

  // Exact track sizing per ring so the perimeter stays chunky and the inner cavity stays spacious!
  const gridDim = $derived(ringMeta.sides + 1);
  const innerCount = $derived(ringMeta.sides - 1);
  const edgeWeight = $derived(
    viewRing === 0 ? (isSmUp ? 1.48 : 1.85) : viewRing === 1 ? (isSmUp ? 1.15 : 1.32) : isSmUp ? 0.92 : 1.0,
  );
  const trackWeights = $derived([
    edgeWeight,
    ...Array.from({ length: innerCount }, () => 1),
    edgeWeight,
  ]);
  const totalTrackWeight = $derived(innerCount + edgeWeight * 2);
  // Compute inner cavity inset percentage directly from track weights so the center cavity
  // stays mounted across ring switches (never resetting PhaseCard inputs or chat scroll!).
  const cavityInsetPct = $derived(((edgeWeight / totalTrackWeight) * 100).toFixed(4));
  const gridTemplate = $derived(
    `${edgeWeight}fr repeat(${innerCount}, minmax(0, 1fr)) ${edgeWeight}fr`,
  );

  function trackCenterPct(track1Based: number): number {
    let acc = 0;
    for (let i = 0; i < track1Based - 1; i++) acc += trackWeights[i]!;
    acc += trackWeights[track1Based - 1]! / 2;
    return (acc / totalTrackWeight) * 100;
  }

  function tokenOffset(idxInTile: number, count: number): [number, number] {
    if (count <= 1) return [0, 0];
    if (count === 2) return idxInTile === 0 ? [-1.6, 0] : [1.6, 0];
    if (count === 3) return idxInTile === 0 ? [0, -1.4] : idxInTile === 1 ? [-1.6, 1.2] : [1.6, 1.2];
    const pts: Array<[number, number]> = [
      [-1.8, -1.4], [1.8, -1.4], [-1.8, 1.4], [1.8, 1.4],
      [0, -2.0], [0, 2.0], [-2.5, 0], [2.5, 0],
    ];
    return pts[idxInTile % pts.length]!;
  }

  // Only render GPU beads for players currently on the streamed viewRing
  const visibleTokens = $derived.by(() => {
    const groups = new Map<number, PlayerState[]>();
    for (const p of players) {
      if (p.bankrupt) continue;
      const pos = visualPositions[p.id] ?? p.position;
      if (getMobiusRing(pos) !== viewRing) continue;
      const list = groups.get(pos) ?? [];
      list.push(p);
      groups.set(pos, list);
    }

    return players
      .map((p, seatIdx) => {
        if (p.bankrupt) return null;
        const pos = visualPositions[p.id] ?? p.position;
        if (getMobiusRing(pos) !== viewRing) return null;
        const coords = getRingCoords(pos, viewRing);
        const sameTile = groups.get(pos) ?? [p];
        const idxInTile = sameTile.indexOf(p);
        const [ox, oy] = tokenOffset(idxInTile, sameTile.length);
        const hop = hopTicks[p.id];
        return {
          player: p,
          tok: getSeatToken(seatColorIndexById[p.id] ?? seatIdx),
          xPct: trackCenterPct(coords.col) + ox,
          yPct: trackCenterPct(coords.row) + oy,
          glideMs: moveStepMs[p.id] ?? 260,
          hopId: hop?.id ?? 0,
          slam: hop?.slam ?? false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  });

  function buildTileData(space: BoardSpace, ringIdx: 0 | 1 | 2) {
    const coords = getRingCoords(space.position, ringIdx);
    const prop = space.kind === "company" ? properties[space.position] : undefined;
    const ownerIdx = prop?.ownerId ? (seatIndexById.get(prop.ownerId) ?? -1) : -1;
    const fx = tileFx[space.position];
    const isTB = coords.edge === "top" || coords.edge === "bottom";
    const bandTextDark = space.kind === "company" && space.group === "marketplaces";
    const rotateLogo = space.kind === "company" && isTB && ROTATE_ON_TB.has(space.id);
    let bandLabel = "";
    let bandTitle = space.name;
    if (space.kind === "company") {
      if (prop?.mortgaged) {
        bandLabel = `M${prop.mortgageRoundsLeft ?? 0}`;
        bandTitle = `${space.name} — Mortgaged (${bandLabel})`;
      } else if (prop?.ownerId) {
        if (space.group === "industry") {
          const perPip = calculateRent(space.position, properties, 1, "mobius64");
          bandLabel = `×${perPip}`;
          bandTitle = `${space.name} — Rent ${fmtCash(perPip)} × dice roll`;
        } else {
          const liveRent = calculateRent(space.position, properties, 0, "mobius64");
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
  }

  const ringTiles = $derived(
    MOBIUS_SPACES.slice(ringMeta.startPos, ringMeta.endPos + 1).map((sp) => buildTileData(sp, viewRing)),
  );

  function ringRectDotPos(pos: number, cx: number, halfOuter: number, halfMid: number, halfInner: number): { x: number; y: number } {
    const rIdx = getMobiusRing(pos);
    const meta = MOBIUS_RINGS[rIdx]!;
    const frac = (pos - meta.startPos) / meta.tileCount; // 0..1 clockwise from top-left
    const half = rIdx === 0 ? halfOuter : rIdx === 1 ? halfMid : halfInner;
    if (frac < 0.25) return { x: cx - half + (frac / 0.25) * (2 * half), y: cx - half };
    if (frac < 0.5) return { x: cx + half, y: cx - half + ((frac - 0.25) / 0.25) * (2 * half) };
    if (frac < 0.75) return { x: cx + half - ((frac - 0.5) / 0.25) * (2 * half), y: cx + half };
    return { x: cx - half, y: cx + half - ((frac - 0.75) / 0.25) * (2 * half) };
  }

  const radarDots = $derived(
    players
      .map((p, idx) => {
        if (p.bankrupt) return null;
        const pos = visualPositions[p.id] ?? p.position;
        const pt = ringRectDotPos(pos, 42, 34, 23, 12);
        const mapPt = ringRectDotPos(pos, 110, 92, 62, 32);
        const tok = getSeatToken(seatColorIndexById[p.id] ?? idx);
        return {
          id: p.id,
          name: p.name,
          x: pt.x,
          y: pt.y,
          mapX: mapPt.x,
          mapY: mapPt.y,
          color: tok.color,
          active: p.id === currentPlayerId,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  );
</script>

<div
  class="retro-shadow relative w-full rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-1 sm:p-1.5 {shaking
    ? 'gm-board-shake'
    : ''}"
>
  <!-- Top Zone-Streaming Ring Bar + Era Indicator + Optional All-Rings Peek -->
  <div class="mb-1 flex items-center justify-between gap-1.5 px-0.5 sm:mb-1.5">
    <div class="flex min-w-0 items-center gap-1 overflow-x-auto">
      {#each MOBIUS_RINGS as rm (rm.index)}
        <button
          type="button"
          class="flex shrink-0 items-center gap-1 rounded-[5px] border px-2 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wide transition-all sm:text-[11px] {viewRing ===
          rm.index
            ? 'border-white/70 text-white shadow-sm'
            : rm.index + 1 > unlockedRings
              ? 'border-white/10 bg-black/35 text-white/40 hover:text-white/70'
              : 'border-white/20 bg-white/5 text-white/75 hover:bg-white/10'}"
          style={viewRing === rm.index
            ? `background: color-mix(in srgb, ${rm.accent} 45%, #0f172a); border-color: ${rm.accent};`
            : ""}
          onclick={() => (peekRing = rm.index === activePlayerRing ? null : rm.index)}
          title="{rm.name} — {rm.subtitle} ({rm.tileCount} tiles)"
        >
          <span
            class="h-1.5 w-1.5 rounded-full"
            style="background: {rm.index + 1 > unlockedRings ? '#64748b' : rm.accent};"
          ></span>
          <span>{rm.index === 0 ? "Outer" : rm.index === 1 ? "Mid" : "Core"}</span>
          {#if rm.index + 1 > unlockedRings}
            <span class="opacity-70" aria-hidden="true">🔒</span>
          {:else if (playerCountByRing[rm.index] ?? 0) > 0}
            <span class="rounded bg-black/35 px-1 text-[9px] tabular-nums">
              {playerCountByRing[rm.index]}
            </span>
          {/if}
        </button>
      {/each}
    </div>

    <div class="flex shrink-0 items-center gap-1">
      {#if peekRing !== null && peekRing !== activePlayerRing}
        <button
          type="button"
          class="rounded-[5px] border border-amber-400/70 bg-amber-400/20 px-2 py-1 font-mono text-[9.5px] font-extrabold uppercase text-amber-200 hover:bg-amber-400/30"
          onclick={() => (peekRing = null)}
        >
          Follow
        </button>
      {/if}
      <span
        class="rounded-[5px] border border-white/20 bg-black/40 px-2 py-1 font-mono text-[10px] font-extrabold uppercase tabular-nums {diceEra === 3
          ? 'border-amber-400/60 text-amber-300'
          : diceEra === 2
            ? 'border-purple-400/60 text-purple-300'
            : 'text-emerald-300'}"
        title="Escalating Unbiased Dice Era"
      >
        Era {diceEra} · {diceEra + 1}d6
      </span>
      <button
        type="button"
        class="hidden rounded-[5px] border border-white/20 bg-white/5 px-2 py-1 font-mono text-[9.5px] font-extrabold uppercase text-white/80 hover:bg-white/15 sm:inline-flex"
        onclick={() => (isAllRingsPreview.open = !isAllRingsPreview.open)}
        title="Toggle 3-ring overview map"
      >
        {isAllRingsPreview.open ? "Focus" : "Map"}
      </button>
    </div>
  </div>

  <!-- Active Ring Grid (PS2/PS3 zone-streaming with smooth cross-fade + zoom!) -->
  <div class="relative aspect-square w-full overflow-hidden rounded-[var(--radius-control)] bg-[var(--board-cavity)] p-[2px]">
    {#key viewRing}
      <div
        class="gm-ring-stream relative grid h-full w-full gap-[2px]"
        style="grid-template-columns: {gridTemplate}; grid-template-rows: {gridTemplate};"
      >
        {#each ringTiles as tile (tile.space.position)}
          <button
            type="button"
            data-gm-keep-popup="true"
            style="grid-row: {tile.coords.row}; grid-column: {tile.coords.col}; {tile.ownerToken
              ? `box-shadow: inset 0 0 0 2.5px ${tile.ownerToken.color}; background: color-mix(in srgb, ${tile.ownerToken.color} 11%, var(--tile-bg));`
              : ''}"
            class="group relative flex h-full min-h-0 w-full min-w-0 items-center justify-center rounded-[3px] border {tile.space.kind ===
              'chance' || tile.space.kind === 'tax' || tile.space.kind === 'warp_gate'
              ? 'border-white/15 bg-[#121626]'
              : 'border-[var(--tile-border)] bg-[var(--tile-bg)]'} text-[var(--tile-ink)] transition-[filter,box-shadow,opacity] hover:z-[15] hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent {tile.fxClass} {tile.isHighlighted
              ? 'z-[15] ring-2 ring-amber-400 brightness-105'
              : tile.isSelected
                ? 'z-[15] ring-2 ring-gain'
                : ''} {tile.prop?.mortgaged ? 'opacity-65 grayscale-[40%]' : ''}"
            title={tile.bandTitle}
            onclick={() => onTileClick(tile.space.position)}
          >
            <!-- Outer Color Band -->
            {#if tile.space.kind === "company"}
              <div
                class="gm-band-gloss absolute flex items-center justify-center font-mono font-black leading-none tabular-nums {tile.bandTextDark
                  ? 'gm-band-shine-dark text-slate-950'
                  : 'gm-band-shine text-white'} {tile.coords.edge === 'top'
                  ? 'inset-x-0 top-0 h-[26%] text-[8px] tracking-[-0.02em] sm:text-[10px]'
                  : tile.coords.edge === 'bottom'
                    ? 'inset-x-0 bottom-0 h-[26%] text-[8px] tracking-[-0.02em] sm:text-[10px]'
                    : tile.coords.edge === 'left'
                      ? 'inset-y-0 left-0 w-[26%] text-[8px] tracking-[-0.02em] sm:text-[10px]'
                      : 'inset-y-0 right-0 w-[26%] text-[8px] tracking-[-0.02em] sm:text-[10px]'}"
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

              <!-- Building Level Stars -->
              {#if tile.prop && tile.prop.buildingLevel > 0}
                {#key tile.prop.buildingLevel}
                  <div
                    class="gm-level-badge-pop pointer-events-none absolute z-10 flex items-center justify-center gap-[1px] {tile.coords.edge ===
                    'top'
                      ? 'inset-x-0 top-[26%] -translate-y-1/2 flex-row'
                      : tile.coords.edge === 'bottom'
                        ? 'inset-x-0 bottom-[26%] translate-y-1/2 flex-row'
                        : tile.coords.edge === 'left'
                          ? 'inset-y-0 left-[26%] -translate-x-1/2 flex-col'
                          : 'inset-y-0 right-[26%] translate-x-1/2 flex-col'}"
                  >
                    {#if tile.prop.buildingLevel === 5}
                      <span
                        class="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-amber-900 bg-amber-400 text-[8px] font-black leading-none text-amber-950 shadow-sm sm:h-4 sm:w-4 sm:text-[9px]"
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

            <!-- Tile Emblem + Crisp Name (for Ring 1/2 mythic orgs!) -->
            <div
              class="absolute flex flex-col items-center justify-center overflow-hidden {tile.space.kind === 'company'
                ? tile.coords.edge === 'top'
                  ? 'inset-x-0 bottom-0 top-[26%] p-[3px] sm:p-[4px]'
                  : tile.coords.edge === 'bottom'
                    ? 'inset-x-0 bottom-[26%] top-0 p-[3px] sm:p-[4px]'
                    : tile.coords.edge === 'left'
                      ? 'inset-y-0 left-[26%] right-0 p-[3px] sm:p-[4px]'
                      : 'inset-y-0 left-0 right-[26%] p-[3px] sm:p-[4px]'
                : 'inset-0 p-[3px] sm:p-[5px]'}"
            >
              {#if tile.space.kind === "company" && viewRing > 0}
                <div class="flex h-[58%] w-full items-center justify-center">
                  <CompanyEmblem space={tile.space} size={viewRing === 2 ? 48 : 34} />
                </div>
                <span class="mt-0.5 line-clamp-2 w-full text-center font-display text-[7px] font-extrabold leading-[1.05] text-[var(--tile-ink)] sm:text-[8.5px] lg:text-[9.5px]">
                  {tile.space.name}
                </span>
              {:else if tile.space.kind === "company"}
                <div
                  class="flex min-h-0 min-w-0 items-center justify-center overflow-hidden {tile.rotateLogo
                    ? 'h-[68%] w-[90%] -rotate-90'
                    : 'h-full w-full'}"
                >
                  <CompanyEmblem space={tile.space} />
                </div>
              {:else if tile.space.kind === "warp_gate"}
                <div class="flex h-full w-full flex-col items-center justify-center gap-0.5 text-center">
                  <div class="flex h-[58%] w-full items-center justify-center">
                    <CompanyEmblem space={tile.space} size={42} />
                  </div>
                  <span class="font-mono text-[6.5px] font-black uppercase leading-none text-amber-300 sm:text-[8px]">
                    {tile.space.targetRing === 0 ? "→ GO" : tile.space.targetRing === 2 ? "→ Core" : "→ Mid"}
                  </span>
                </div>
              {:else if tile.space.kind === "tax"}
                <div class="flex max-w-full flex-col items-center justify-center overflow-hidden text-center leading-tight">
                  <span class="text-[6.5px] font-extrabold uppercase text-white sm:text-[8.5px]">Tax</span>
                  <span class="font-mono text-[6.5px] font-extrabold text-rose-400 tabular-nums sm:text-[8.5px]">
                    {fmtCash(tile.space.amount)}
                  </span>
                </div>
              {:else if tile.space.kind === "chance"}
                <CompanyEmblem space={tile.space} size={36} />
              {:else}
                <div class="flex h-full w-full items-center justify-center p-[2px]">
                  <CompanyEmblem space={tile.space} size={58} />
                </div>
              {/if}
            </div>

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

            {#if tile.prop?.mortgaged}
              <span class="absolute left-[2px] top-[2px] z-10 rounded-[2px] bg-loss px-[3px] font-mono text-[6px] font-black leading-none text-white sm:text-[7.5px]">
                M
              </span>
            {/if}

            {#if tile.isHighlighted}
              <span class="pointer-events-none absolute inset-0 animate-pulse border-2 border-amber-400"></span>
            {/if}

            {#if tile.fx}
              {#key tile.fx.id}
                <span class="pointer-events-none absolute inset-0 overflow-hidden rounded-[3px]">
                  <span
                    class="gm-tile-ripple absolute inset-1 rounded-full border-2"
                    style="border-color: {tile.fx.color};"
                  ></span>
                </span>
              {/key}
            {/if}
          </button>
        {/each}

        <!-- Persistent GPU-composited player bead overlay for active ring -->
        <div class="pointer-events-none absolute inset-0 z-20 overflow-visible" aria-hidden="true">
          {#each visibleTokens as item (item.player.id)}
            <div
              class="absolute inset-0 will-change-transform"
              style="transform: translate3d({item.xPct}%, {item.yPct}%, 0); transition: transform {item.glideMs}ms cubic-bezier(0.37, 0, 0.63, 1);"
            >
              {#key item.hopId}
                <span
                  class="absolute left-0 top-0 flex h-4.5 w-4.5 items-center justify-center rounded-full border-[1.5px] border-white text-[8px] font-black leading-none shadow-md sm:h-6 sm:w-6 sm:border-[2px] sm:text-[11px] {item.hopId >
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

        <!-- Spacer cell keeps the grid track geometry intact while the persistent cavity renders above -->
        <div
          class="pointer-events-none rounded-[var(--radius-control)]"
          style="grid-row: 2 / {gridDim}; grid-column: 2 / {gridDim};"
          aria-hidden="true"
        ></div>
      </div>
    {/key}

    <!-- Persistent Non-overlapping Center Cavity (stays mounted across ring switches!) -->
    <div
      class="absolute z-10 flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-control)] bg-[var(--board-cavity)]"
      style="inset: calc({cavityInsetPct}% + 2px); background-image: radial-gradient(circle at 50% 45%, color-mix(in srgb, {ringMeta.accent} 12%, transparent), transparent 72%);"
    >
      {#if center}
        {@render center()}
      {/if}

      <!-- Compact Corner 3-Ring SVG Radar (tap any ring to peek!) -->
      <div class="pointer-events-auto absolute bottom-1.5 right-1.5 z-20 hidden rounded-[8px] border border-white/20 bg-black/75 p-1 shadow-lg backdrop-blur-sm sm:block">
        <svg viewBox="0 0 84 84" class="h-[68px] w-[68px] lg:h-[78px] lg:w-[78px]" aria-label="3-ring Möbius radar">
          <!-- Diagonal Escape Seam -->
          <line x1="8" y1="8" x2="76" y2="76" stroke="#fbbf24" stroke-width="1.2" stroke-dasharray="2.5 2.5" stroke-opacity="0.55" />

          <!-- Ring 0 (Outer) -->
          <rect
            x="8" y="8" width="68" height="68" rx="4"
            fill="none"
            stroke={viewRing === 0 ? "#10b981" : "rgba(16,185,129,0.5)"}
            stroke-width={viewRing === 0 ? "3" : "1.8"}
            class="cursor-pointer"
            role="button"
            tabindex="0"
            onclick={() => (peekRing = 0)}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 0; }}
          />
          <!-- Ring 1 (Mid) -->
          <rect
            x="19" y="19" width="46" height="46" rx="4"
            fill="none"
            stroke={unlockedRings >= 2 ? (viewRing === 1 ? "#a855f7" : "rgba(168,85,247,0.55)") : "rgba(148,163,184,0.3)"}
            stroke-width={viewRing === 1 ? "3" : "1.8"}
            stroke-dasharray={unlockedRings >= 2 ? undefined : "3 3"}
            class="cursor-pointer"
            role="button"
            tabindex="0"
            onclick={() => (peekRing = 1)}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 1; }}
          />
          <!-- Ring 2 (Inner Core) -->
          <rect
            x="30" y="30" width="24" height="24" rx="4"
            fill={viewRing === 2 ? "rgba(245,158,11,0.16)" : "none"}
            stroke={unlockedRings >= 3 ? (viewRing === 2 ? "#f59e0b" : "rgba(245,158,11,0.6)") : "rgba(148,163,184,0.28)"}
            stroke-width={viewRing === 2 ? "3" : "1.8"}
            stroke-dasharray={unlockedRings >= 3 ? undefined : "3 3"}
            class="cursor-pointer"
            role="button"
            tabindex="0"
            onclick={() => (peekRing = 2)}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 2; }}
          />

          <!-- Live Player Dots across ALL 3 rings -->
          {#each radarDots as dot (dot.id)}
            <circle
              cx={dot.x}
              cy={dot.y}
              r={dot.active ? 4.1 : 3.0}
              fill={dot.color}
              stroke="#ffffff"
              stroke-width={dot.active ? 1.5 : 0.9}
            >
              <title>{dot.name}</title>
            </circle>
          {/each}
        </svg>
      </div>
    </div>

    <!-- Optional Desktop 3-Ring Overview Overlay (toggled by Map button) -->
    {#if isAllRingsPreview.open}
      <div
        class="gm-backdrop-in absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[#080b14]/94 p-4 text-white backdrop-blur-sm"
        role="presentation"
        onclick={(e) => {
          if (e.target === e.currentTarget) isAllRingsPreview.open = false;
        }}
      >
        <div class="flex w-full max-w-md items-center justify-between">
          <div>
            <div class="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">Möbius Spiral Overview</div>
            <h3 class="font-display text-lg font-bold">All 3 Concentric Realms</h3>
          </div>
          <button
            type="button"
            class="h-8 w-8 rounded border border-white/30 bg-white/10 text-xs font-bold hover:bg-white/20"
            onclick={() => (isAllRingsPreview.open = false)}
          >
            ✕
          </button>
        </div>

        <svg viewBox="0 0 220 220" class="w-full max-w-[18rem]" aria-label="All 3 rings interactive map">
          <line x1="20" y1="20" x2="200" y2="200" stroke="#fbbf24" stroke-width="2" stroke-dasharray="5 4" stroke-opacity="0.65" />
          <rect
            x="18" y="18" width="184" height="184" rx="10"
            fill="rgba(16,185,129,0.08)" stroke="#10b981" stroke-width="4"
            class="cursor-pointer" role="button" tabindex="0"
            onclick={() => { peekRing = 0; isAllRingsPreview.open = false; }}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { peekRing = 0; isAllRingsPreview.open = false; } }}
          />
          <rect
            x="48" y="48" width="124" height="124" rx="10"
            fill={unlockedRings >= 2 ? "rgba(168,85,247,0.12)" : "rgba(100,116,139,0.1)"}
            stroke={unlockedRings >= 2 ? "#a855f7" : "#64748b"}
            stroke-width="4" stroke-dasharray={unlockedRings >= 2 ? undefined : "7 5"}
            class="cursor-pointer" role="button" tabindex="0"
            onclick={() => { peekRing = 1; isAllRingsPreview.open = false; }}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { peekRing = 1; isAllRingsPreview.open = false; } }}
          />
          <rect
            x="78" y="78" width="64" height="64" rx="8"
            fill={unlockedRings >= 3 ? "rgba(245,158,11,0.16)" : "rgba(100,116,139,0.08)"}
            stroke={unlockedRings >= 3 ? "#f59e0b" : "#64748b"}
            stroke-width="4" stroke-dasharray={unlockedRings >= 3 ? undefined : "6 4"}
            class="cursor-pointer" role="button" tabindex="0"
            onclick={() => { peekRing = 2; isAllRingsPreview.open = false; }}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { peekRing = 2; isAllRingsPreview.open = false; } }}
          />

          <text x="110" y="36" text-anchor="middle" fill="#6ee7b7" font-size="9" font-weight="800" font-family="var(--font-mono)">OUTER REALM (0–31)</text>
          <text x="110" y="66" text-anchor="middle" fill="#d8b4fe" font-size="9" font-weight="800" font-family="var(--font-mono)">MYTHIC RING (32–51)</text>
          <text x="110" y="113" text-anchor="middle" fill="#fde68a" font-size="8.5" font-weight="800" font-family="var(--font-mono)">CORE</text>
          <text x="110" y="125" text-anchor="middle" fill="#fde68a" font-size="7.5" font-weight="700" font-family="var(--font-mono)">(52–63)</text>

          {#each radarDots as dot (dot.id)}
            <circle cx={dot.mapX} cy={dot.mapY} r={dot.active ? 7 : 5} fill={dot.color} stroke="#ffffff" stroke-width="2">
              <title>{dot.name}</title>
            </circle>
          {/each}
        </svg>

        <p class="text-center font-mono text-[10px] text-white/65">
          Tap any ring to zoom straight into it · Diagonal seam (63 → 0) awards +$3,500 while salary is active
        </p>
      </div>
    {/if}
  </div>
</div>

<style>
  @keyframes gmRingStreamIn {
    0% { opacity: 0.2; transform: scale(0.96); }
    100% { opacity: 1; transform: scale(1); }
  }
  .gm-ring-stream {
    animation: gmRingStreamIn 320ms cubic-bezier(0.22, 1, 0.36, 1);
    will-change: opacity, transform;
  }
</style>
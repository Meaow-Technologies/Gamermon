<script lang="ts">
  import { getCompany, getMaxBuildLevel, getUnmortgageCost, type PropertyState, type RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";

  type ManageTab = "build" | "sell" | "mortgage" | "unmortgage";

  let {
    initialTab = "build",
    viewerId,
    properties,
    rules,
    upgradablePositions,
    sellablePositions,
    mortgageablePositions,
    unmortgageablePositions,
    onAction,
    onClose,
  }: {
    initialTab?: ManageTab;
    viewerId: string;
    properties: Record<number, PropertyState>;
    rules: RulesConfig;
    upgradablePositions: number[];
    sellablePositions: number[];
    mortgageablePositions: number[];
    unmortgageablePositions: number[];
    onAction: (action: Record<string, unknown>) => void;
    onClose: () => void;
  } = $props();

  let tab = $state<ManageTab>("build");
  $effect(() => {
    tab = initialTab;
  });

  const activeMortgages = $derived(
    Object.values(properties)
      .filter((p) => p.ownerId === viewerId && p.mortgaged)
      .sort((a, b) => (a.mortgageRoundsLeft ?? 99) - (b.mortgageRoundsLeft ?? 99))
      .map((prop) => {
        const c = getCompany(prop.position);
        return {
          prop,
          c,
          cost: getUnmortgageCost(c),
          canRedeem: unmortgageablePositions.includes(prop.position),
          urgent: (prop.mortgageRoundsLeft ?? 99) <= 2,
        };
      }),
  );

  const buildRows = $derived(
    upgradablePositions.map((pos) => {
      const c = getCompany(pos);
      return { pos, c, p: properties[pos]!, cap: getMaxBuildLevel(properties, viewerId, c.group, rules) };
    }),
  );

  const sellRows = $derived(
    sellablePositions.map((pos) => {
      const c = getCompany(pos);
      return {
        pos,
        c,
        p: properties[pos]!,
        refund: Math.floor((c.buildCost ?? 0) * rules.buildingSellBackRatio),
      };
    }),
  );

  const mortRows = $derived(mortgageablePositions.map((pos) => ({ pos, c: getCompany(pos) })));
</script>

<div
  class="flex max-h-full w-full flex-col overflow-hidden rounded-[6px] border-2 border-paper-ink bg-paper text-paper-ink"
  style="box-shadow: 0 0 28px -8px rgba(34,197,94,0.28), 0 18px 36px rgba(0,0,0,0.42);"
>
  <div class="flex shrink-0 items-center justify-between bg-paper-ink px-4 py-2.5 text-paper">
    <h3 class="font-display text-lg font-bold leading-tight">Manage Portfolio</h3>
    <button
      type="button"
      class="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs font-bold text-paper hover:bg-white/25"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="grid grid-cols-4 gap-1 border-b border-paper-rule bg-paper-rule/20 p-1.5 text-[11px] font-bold">
    {#each [
      { id: "build", label: `Build (${upgradablePositions.length})` },
      { id: "sell", label: `Sell (${sellablePositions.length})` },
      { id: "mortgage", label: `Mort (${mortgageablePositions.length})` },
      { id: "unmortgage", label: `Redeem (${activeMortgages.length})` },
    ] as t}
      <button
        type="button"
        class="min-h-8 rounded-[var(--radius-control)] border transition-colors {tab === t.id
          ? 'border-paper-ink bg-paper-ink text-paper'
          : 'border-transparent hover:border-paper-rule'}"
        onclick={() => (tab = t.id as ManageTab)}
      >
        {t.label}
      </button>
    {/each}
  </div>

  <div class="flex-1 space-y-2 overflow-y-auto p-3 text-[13px]">
    {#if tab === "build"}
      {#if upgradablePositions.length === 0}
        <p class="py-6 text-center opacity-75">
          Nothing upgradable right now. Build before rolling; Logic 1 caps solo tiles at Lv 2, 2/3 at Lv 3, full set at Corp.
        </p>
      {:else}
        {#each buildRows as { pos, c, p, cap } (pos)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 border-paper-rule bg-white/75 p-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(c.group)}">
                <CompanyEmblem space={c} size={26} />
              </span>
              <div class="min-w-0">
                <div class="truncate text-sm font-bold">{c.name}</div>
                <div class="font-mono text-[10.5px] opacity-75">
                  Lv {p.buildingLevel} → {p.buildingLevel + 1 === 5 ? "Corp" : `Lv ${p.buildingLevel + 1}`} (cap {cap === 5 ? "C" : cap})
                </div>
              </div>
            </div>
            <button
              type="button"
              class="min-h-9 shrink-0 rounded border-2 border-paper-ink bg-gain px-3 font-mono text-xs font-bold text-white"
              onclick={() => onAction({ kind: "build", position: pos })}
            >
              Build {fmtCash(c.buildCost ?? 0)}
            </button>
          </div>
        {/each}
      {/if}
    {:else if tab === "sell"}
      {#if sellablePositions.length === 0}
        <p class="py-6 text-center opacity-75">No buildings available to sell right now.</p>
      {:else}
        {#each sellRows as { pos, c, p, refund } (pos)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 border-paper-rule bg-white/75 p-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(c.group)}">
                <CompanyEmblem space={c} size={26} />
              </span>
              <div class="min-w-0">
                <div class="truncate text-sm font-bold">{c.name}</div>
                <div class="font-mono text-[10.5px] opacity-75">
                  Current: {p.buildingLevel === 5 ? "Corp" : `Lv ${p.buildingLevel}`} · Refund {Math.round(rules.buildingSellBackRatio * 100)}%
                </div>
              </div>
            </div>
            <button
              type="button"
              class="min-h-9 shrink-0 rounded border-2 border-paper-ink bg-white px-3 font-mono text-xs font-bold"
              onclick={() => onAction({ kind: "sell", position: pos })}
            >
              Sell +{fmtCash(refund)}
            </button>
          </div>
        {/each}
      {/if}
    {:else if tab === "mortgage"}
      {#if mortgageablePositions.length === 0}
        <p class="py-6 text-center opacity-75">No unmortgaged bare companies available to mortgage.</p>
      {:else}
        {#each mortRows as { pos, c } (pos)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 border-paper-rule bg-white/75 p-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(c.group)}">
                <CompanyEmblem space={c} size={26} />
              </span>
              <div class="min-w-0">
                <div class="truncate text-sm font-bold">{c.name}</div>
                <div class="font-mono text-[10.5px] opacity-75">
                  {rules.mortgageDurationRounds}r to redeem · breaks set double rent
                </div>
              </div>
            </div>
            <button
              type="button"
              class="min-h-9 shrink-0 rounded border-2 border-paper-ink bg-amber-300 px-3 font-mono text-xs font-bold"
              onclick={() => onAction({ kind: "mortgage", position: pos })}
            >
              +{fmtCash(c.mortgageValue)}
            </button>
          </div>
        {/each}
      {/if}
    {:else}
      {#if activeMortgages.length === 0}
        <p class="py-6 text-center opacity-75">You have no mortgaged properties.</p>
      {:else}
        {#each activeMortgages as { prop, c, cost, canRedeem, urgent } (prop.position)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 bg-white/75 p-2 {urgent ? 'border-loss' : 'border-paper-rule'}">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(c.group)}">
                <CompanyEmblem space={c} size={26} />
              </span>
              <div class="min-w-0">
                <div class="truncate text-sm font-bold">{c.name}</div>
                <div class="font-mono text-[10.5px] font-bold {urgent ? 'text-loss' : 'opacity-75'}">
                  {prop.mortgageRoundsLeft ?? 0} round(s) left before auction
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!canRedeem}
              class="min-h-9 shrink-0 rounded border-2 border-paper-ink bg-accent px-3 font-mono text-xs font-bold text-accent-ink disabled:opacity-40"
              onclick={() => onAction({ kind: "unmortgage", position: prop.position })}
            >
              Pay {fmtCash(cost)}
            </button>
          </div>
        {/each}
      {/if}
    {/if}
  </div>
</div>

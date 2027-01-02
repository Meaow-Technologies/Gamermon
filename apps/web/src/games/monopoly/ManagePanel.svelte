<script lang="ts">
  import {
    getCompany,
    getGroupsFor,
    getMaxBuildLevel,
    getUnmortgageCost,
    ownsFullGroup,
    type PropertyState,
    type RulesConfig,
  } from "@gamermon/monopoly-engine";
  import { assetUrl } from "../../lib/assetUrl.js";
  import { fmtCash, fmtClock, getSectorVar } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";

  type ManageTab = "build" | "sell" | "mortgage" | "unmortgage";

  interface DebtBannerInfo {
    amountOwed: number;
    cash: number;
    reason: string;
    leftMs: number;
  }

  let {
    initialTab = "build",
    viewerId,
    properties,
    rules,
    upgradablePositions,
    sellablePositions,
    mortgageablePositions,
    unmortgageablePositions,
    debt = null,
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
    debt?: DebtBannerInfo | null;
    onAction: (action: Record<string, unknown>) => void;
    onClose: () => void;
  } = $props();

  let tab = $state<ManageTab>("build");
  $effect(() => {
    tab = initialTab;
  });

  const layout = $derived(rules.boardLayout ?? "classic40");
  const groups = $derived(getGroupsFor(layout));
  const shortfall = $derived(debt ? Math.max(0, debt.amountOwed - debt.cash) : 0);

  const activeMortgages = $derived(
    Object.values(properties)
      .filter((p) => p.ownerId === viewerId && p.mortgaged)
      .sort((a, b) => (a.mortgageRoundsLeft ?? 99) - (b.mortgageRoundsLeft ?? 99))
      .map((prop) => {
        const c = getCompany(prop.position, layout);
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
      const c = getCompany(pos, layout);
      return { pos, c, p: properties[pos]!, cap: getMaxBuildLevel(properties, viewerId, c.group, rules) };
    }),
  );

  const sellRows = $derived(
    sellablePositions
      .map((pos) => {
        const c = getCompany(pos, layout);
        const p = properties[pos]!;
        const refund = Math.floor((c.buildCost ?? 0) * rules.buildingSellBackRatio);
        return { pos, c, p, refund };
      })
      .sort((a, b) => b.p.buildingLevel - a.p.buildingLevel || b.refund - a.refund),
  );

  const mortRows = $derived(
    mortgageablePositions
      .map((pos) => {
        const c = getCompany(pos, layout);
        const inFullSet = ownsFullGroup(properties, viewerId, c.group, layout);
        return { pos, c, inFullSet, value: c.mortgageValue };
      })
      .sort((a, b) => {
        if (a.inFullSet !== b.inFullSet) return a.inFullSet ? 1 : -1;
        return b.value - a.value;
      }),
  );

  // Owned buildings that are temporarily locked behind a higher-level tile due to even building
  const lockedBuildings = $derived.by(() => {
    const sellableSet = new Set(sellablePositions);
    return Object.values(properties)
      .filter((p) => p.ownerId === viewerId && p.buildingLevel > 0 && !sellableSet.has(p.position))
      .map((p) => {
        const c = getCompany(p.position, layout);
        const higherPos = groups[c.group].positions.find(
          (pos) => properties[pos]?.ownerId === viewerId && (properties[pos]?.buildingLevel ?? 0) > p.buildingLevel,
        );
        return {
          pos: p.position,
          c,
          level: p.buildingLevel,
          higherName: higherPos !== undefined ? getCompany(higherPos, layout).name : "higher tile",
        };
      });
  });

  // Dynamic liquidation queue for debt resolution (always legally executable — zero red errors!).
  const debtQueue = $derived.by(() => {
    if (!debt) return [];
    type Item = {
      key: string;
      actionKind: "sell" | "mortgage";
      pos: number;
      c: ReturnType<typeof getCompany>;
      amount: number;
      subtitle: string;
      inFullSet: boolean;
      recommended: boolean;
    };

    const items: Item[] = [];
    for (const r of sellRows) {
      items.push({
        key: `sell-${r.pos}`,
        actionKind: "sell",
        pos: r.pos,
        c: r.c,
        amount: r.refund,
        subtitle: `${r.p.buildingLevel === 5 ? "Corp" : `Lv ${r.p.buildingLevel}`} building · Refund ${Math.round(rules.buildingSellBackRatio * 100)}%`,
        inFullSet: false,
        recommended: false,
      });
    }
    for (const m of mortRows) {
      items.push({
        key: `mort-${m.pos}`,
        actionKind: "mortgage",
        pos: m.pos,
        c: m.c,
        amount: m.value,
        subtitle: m.inFullSet
          ? `Breaks full ${groups[m.c.group].name} set · ${rules.mortgageDurationRounds}r to redeem`
          : `Single tile · ${rules.mortgageDurationRounds}r to redeem`,
        inFullSet: m.inFullSet,
        recommended: false,
      });
    }

    // Smart dynamic sort:
    // 1. Buildings before mortgages (keep your tiles!)
    // 2. Non-full-set mortgages before breaking monopolies
    // 3. If remaining shortfall > 0: prefer the smallest single option that covers it,
    //    otherwise highest payout first to clear debt quickly!
    const need = shortfall;
    items.sort((a, b) => {
      if (a.actionKind !== b.actionKind) return a.actionKind === "sell" ? -1 : 1;
      if (a.inFullSet !== b.inFullSet) return a.inFullSet ? 1 : -1;
      if (need > 0) {
        const aCovers = a.amount >= need;
        const bCovers = b.amount >= need;
        if (aCovers !== bCovers) return aCovers ? -1 : 1;
        if (aCovers && bCovers) return a.amount - b.amount;
      }
      return b.amount - a.amount;
    });

    if (need > 0 && items.length > 0) {
      items[0]!.recommended = true;
    }
    return items;
  });
</script>

<div class="retro-shadow flex max-h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex shrink-0 items-center justify-between gap-3 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
    <div>
      <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">
        {debt ? "Debt Resolution" : "Portfolio"}
      </div>
      <h3 class="font-display text-lg font-bold leading-tight">
        {debt ? "Resolve Debt" : "Build & Mortgage"}
      </h3>
    </div>
    <button
      type="button"
      aria-label="Close panel"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-xs font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <!-- Live Debt Helper Banner (dynamically updates after every sale/mortgage!) -->
  {#if debt}
    <div class="flex shrink-0 items-center gap-2.5 border-b-2 px-3 py-2 {shortfall === 0 ? 'border-gain bg-gain/15' : 'border-loss/60 bg-loss/10'}">
      <div class="h-11 w-14 shrink-0 overflow-hidden rounded border border-paper-ink/50 bg-[#120b0c]">
        <img
          src={assetUrl("/memes/bankrupt-sob.webp")}
          alt=""
          class="h-full w-full object-cover object-center {shortfall > 0 ? 'gm-mini-sob' : ''}"
        />
      </div>
      <div class="min-w-0 flex-1 leading-tight">
        {#if shortfall === 0}
          <div class="font-display text-sm font-bold text-gain">Enough Cash Raised!</div>
          <div class="font-mono text-[10.5px] opacity-80 tabular-nums">
            Owes {fmtCash(debt.amountOwed)} · Cash {fmtCash(debt.cash)}
          </div>
        {:else}
          <div class="font-display text-sm font-bold text-loss tabular-nums">
            Need {fmtCash(shortfall)} more
          </div>
          <div class="font-mono text-[10px] opacity-80 tabular-nums">
            Owes {fmtCash(debt.amountOwed)} · {fmtClock(debt.leftMs)} left
          </div>
        {/if}
      </div>
      {#if shortfall === 0}
        <button
          type="button"
          class="min-h-9 shrink-0 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-3 font-mono text-xs font-bold text-white"
          onclick={() => {
            onAction({ kind: "pay_debt" });
            onClose();
          }}
        >
          Pay Debt
        </button>
      {/if}
    </div>
  {/if}

  <div class="grid grid-cols-4 gap-1 border-b border-paper-rule bg-paper-rule/20 p-1.5 text-[11px] font-bold">
    {#each [
      { id: "build", label: `Build (${upgradablePositions.length})` },
      { id: "sell", label: debt ? `Raise (${debtQueue.length})` : `Sell (${sellablePositions.length})` },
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
      {#if debt}
        <!-- Dynamic Sorted Debt Liquidation List: zero errors, #1 recommended gets a black button with white price! -->
        {#if debtQueue.length === 0}
          <p class="py-6 text-center font-bold text-loss">
            Nothing left to sell or mortgage right now.
          </p>
        {:else}
          {#each debtQueue as item (item.key)}
            <div
              class="flex items-center justify-between gap-2.5 rounded border-2 p-2 transition-colors {item.recommended
                ? 'border-black bg-amber-100/85 shadow-sm'
                : 'border-paper-rule bg-white/75'}"
            >
              <div class="flex min-w-0 items-center gap-2.5">
                <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(item.c.group)}">
                  <CompanyEmblem space={item.c} size={26} />
                </span>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate text-sm font-bold">{item.c.name}</span>
                    {#if item.recommended}
                      <span class="rounded bg-black px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-wider text-white">
                        Recommended
                      </span>
                    {/if}
                  </div>
                  <div class="font-mono text-[10px] opacity-75">{item.subtitle}</div>
                </div>
              </div>
              <button
                type="button"
                class="min-h-10 shrink-0 rounded border-2 px-3 font-mono text-xs font-extrabold tabular-nums {item.recommended
                  ? 'border-black bg-black text-white'
                  : item.actionKind === 'sell'
                    ? 'border-paper-ink bg-white text-paper-ink'
                    : 'border-paper-ink bg-amber-300 text-paper-ink'}"
                onclick={() => onAction({ kind: item.actionKind, position: item.pos })}
              >
                {item.actionKind === "sell" ? `Sell +${fmtCash(item.amount)}` : `Mort +${fmtCash(item.amount)}`}
              </button>
            </div>
          {/each}
        {/if}

        {#if lockedBuildings.length > 0}
          <div class="mt-2 space-y-1 rounded border border-dashed border-paper-rule bg-white/45 p-2 text-[10.5px] opacity-70">
            <div class="font-mono text-[9.5px] font-bold uppercase tracking-wider">Locked (even building)</div>
            {#each lockedBuildings as lb (lb.pos)}
              <div>{lb.c.name} (Lv {lb.level}) — sell {lb.higherName} first</div>
            {/each}
          </div>
        {/if}
      {:else if sellRows.length === 0}
        <p class="py-6 text-center opacity-75">No buildings available to sell right now.</p>
      {:else}
        {#each sellRows as { pos, c, p, refund }, i (pos)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 p-2 {i === 0 ? 'border-black bg-white/95' : 'border-paper-rule bg-white/75'}">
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
              class="min-h-9 shrink-0 rounded border-2 px-3 font-mono text-xs font-bold tabular-nums {i === 0
                ? 'border-black bg-black text-white'
                : 'border-paper-ink bg-white text-paper-ink'}"
              onclick={() => onAction({ kind: "sell", position: pos })}
            >
              Sell +{fmtCash(refund)}
            </button>
          </div>
        {/each}

        {#if lockedBuildings.length > 0}
          <div class="mt-2 space-y-1 rounded border border-dashed border-paper-rule bg-white/45 p-2 text-[10.5px] opacity-70">
            <div class="font-mono text-[9.5px] font-bold uppercase tracking-wider">Locked (even building)</div>
            {#each lockedBuildings as lb (lb.pos)}
              <div>{lb.c.name} (Lv {lb.level}) — sell {lb.higherName} first</div>
            {/each}
          </div>
        {/if}
      {/if}
    {:else if tab === "mortgage"}
      {#if mortRows.length === 0}
        <p class="py-6 text-center opacity-75">No unmortgaged bare companies available to mortgage.</p>
      {:else}
        {#each mortRows as { pos, c, inFullSet, value }, i (pos)}
          <div class="flex items-center justify-between gap-2.5 rounded border-2 p-2 {debt && i === 0 ? 'border-black bg-amber-100/85' : 'border-paper-rule bg-white/75'}">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-9 w-11 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-1" style="border-top: 3px solid {getSectorVar(c.group)}">
                <CompanyEmblem space={c} size={26} />
              </span>
              <div class="min-w-0">
                <div class="truncate text-sm font-bold">{c.name}</div>
                <div class="font-mono text-[10.5px] opacity-75">
                  {inFullSet ? "Breaks set double rent · " : ""}{rules.mortgageDurationRounds}r to redeem
                </div>
              </div>
            </div>
            <button
              type="button"
              class="min-h-9 shrink-0 rounded border-2 px-3 font-mono text-xs font-bold tabular-nums {debt && i === 0
                ? 'border-black bg-black text-white'
                : 'border-paper-ink bg-amber-300 text-paper-ink'}"
              onclick={() => onAction({ kind: "mortgage", position: pos })}
            >
              +{fmtCash(value)}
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

<style>
  @keyframes gmMiniSob {
    0%, 100% { transform: scale(1) rotate(0deg); }
    25% { transform: scale(1.04) rotate(-2deg); }
    75% { transform: scale(1.02) rotate(2deg); }
  }
  .gm-mini-sob {
    animation: gmMiniSob 0.8s ease-in-out infinite;
    will-change: transform;
  }
</style>

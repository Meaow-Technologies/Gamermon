<script lang="ts">
  import { getMaxBuildLevel, getUnmortgageCost } from "@gamermon/monopoly-engine";
  import type { PlayerState, PropertyState, RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar, PROPERTY_GROUPS, type BoardSpace } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";
  import { getSeatToken } from "./art/tokens.js";

  let {
    space,
    properties,
    players,
    rules,
    viewerId,
    canBuild = false,
    canSell = false,
    canMortgage = false,
    canUnmortgage = false,
    onAction,
    onClose,
  }: {
    space: BoardSpace;
    properties: Record<number, PropertyState>;
    players: PlayerState[];
    rules: RulesConfig;
    viewerId: string;
    canBuild?: boolean;
    canSell?: boolean;
    canMortgage?: boolean;
    canUnmortgage?: boolean;
    onAction?: (action: Record<string, unknown>) => void;
    onClose: () => void;
  } = $props();

  const property = $derived(space.kind === "company" ? properties[space.position] : undefined);
  const ownerIdx = $derived(
    property?.ownerId ? players.findIndex((p) => p.id === property.ownerId) : -1,
  );
  const owner = $derived(ownerIdx >= 0 ? players[ownerIdx] : null);
  const ownerToken = $derived(ownerIdx >= 0 ? getSeatToken(ownerIdx) : null);

  const sectorCap = $derived.by(() => {
    if (space.kind !== "company" || !property?.ownerId) return 0;
    return getMaxBuildLevel(properties, property.ownerId, space.group, rules);
  });

  const levelBadges = $derived(
    [1, 2, 3, 4, 5].map((lvl) => {
      const built = (property?.buildingLevel ?? 0) >= lvl;
      const locked = Boolean(owner && !rules.requireFullSetToBuild && lvl > sectorCap && !built);
      return { lvl, built, locked, label: locked ? `🔒${lvl === 5 ? "C" : lvl}` : lvl === 5 ? "C" : String(lvl) };
    }),
  );

  const rentLabels = ["Base", "1 Branch", "2 Branches", "3 Branches", "4 Branches", "Corporation"];
</script>

<div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  {#if space.kind === "company"}
    <div
      class="flex items-center justify-between gap-2 border-b-2 border-paper-ink px-4 py-2.5 text-white"
      style="background: {getSectorVar(space.group)}"
    >
      <div class="min-w-0">
        <div class="font-mono text-[10px] font-bold uppercase tracking-widest opacity-90">
          {PROPERTY_GROUPS[space.group].name}
        </div>
        <h3 class="truncate font-display text-lg font-bold leading-tight">{space.name}</h3>
      </div>
      <button
        type="button"
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded border-2 border-white/60 bg-black/25 text-xs font-bold text-white hover:bg-black/45"
        aria-label="Close deed"
        onclick={onClose}
      >
        ✕
      </button>
    </div>

    <div class="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-paper-rule bg-white p-1.5 shadow-sm">
            <CompanyEmblem {space} size={38} />
          </div>
          <div>
            <div class="font-mono text-base font-extrabold tabular-nums">{fmtCash(space.price)}</div>
            <div class="text-[10px] font-semibold opacity-75">{space.profile.sector}</div>
            <div class="text-[9px] opacity-60">Est. {space.profile.founded} · {space.profile.headquarters}</div>
          </div>
        </div>

        {#if owner && ownerToken}
          <span
            class="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-paper-ink px-2 py-0.5 text-[11px] font-bold"
            style="background: {ownerToken.color}; color: {ownerToken.ink};"
          >
            <span>{ownerToken.glyph}</span>
            <span class="max-w-[7rem] truncate">{owner.name}</span>
          </span>
        {:else}
          <span class="rounded border border-paper-rule px-2 py-0.5 font-mono text-[10px] font-bold uppercase opacity-75">
            Unowned · Auction {fmtCash(Math.max(1, Math.round(space.price * rules.auctionOpeningPriceRatio)))}
          </span>
        {/if}
      </div>

      {#if property?.mortgaged}
        <div class="rounded border-2 border-loss bg-loss/10 px-2.5 py-1.5 font-mono text-[11px] font-bold text-loss">
          MORTGAGED · {property.mortgageRoundsLeft ?? 0} round(s) left before forced auction
        </div>
      {/if}

      <!-- Logic 1 level track -->
      {#if space.buildCost !== null}
        <div class="space-y-1">
          <div class="flex items-center justify-between font-mono text-[10px] font-bold uppercase opacity-75">
            <span>{rules.requireFullSetToBuild ? "Classic Full Set" : "Logic 1 Cap"}</span>
            <span>Build {fmtCash(space.buildCost)}</span>
          </div>
          <div class="grid grid-cols-5 gap-1">
            {#each levelBadges as b (b.lvl)}
              <div
                class="rounded border px-1 py-0.5 text-center font-mono text-[10px] font-bold {b.built
                  ? 'border-gain bg-gain text-white'
                  : b.locked
                    ? 'border-paper-rule bg-paper-rule/30 opacity-55'
                    : 'border-paper-ink/40 bg-white/60'}"
              >
                {b.label}
              </div>
            {/each}
          </div>
        </div>
      {/if}

      <!-- Rent ladder -->
      <div class="rounded border border-paper-rule bg-white/60 p-2">
        {#if space.rentTable}
          <div class="space-y-0.5 font-mono text-[11px] tabular-nums">
            {#each space.rentTable as rent, idx}
              <div
                class="flex justify-between rounded px-1.5 py-0.5 {property?.buildingLevel === idx && owner
                  ? 'bg-paper-ink font-bold text-paper'
                  : ''}"
              >
                <span>{rentLabels[idx]}</span>
                <span>{fmtCash(rent)}</span>
              </div>
            {/each}
          </div>
        {:else if space.group === "finance"}
          <div class="space-y-0.5 font-mono text-[11px] tabular-nums">
            <div class="flex justify-between"><span>1 Finance owned</span><span>$250</span></div>
            <div class="flex justify-between"><span>2 Finance owned</span><span>$500</span></div>
            <div class="flex justify-between"><span>3 Finance owned</span><span>$1,000</span></div>
            <div class="flex justify-between"><span>4 Finance owned</span><span>$2,000</span></div>
          </div>
        {:else}
          <div class="space-y-0.5 font-mono text-[11px]">
            <div class="flex justify-between"><span>1 Industry</span><span>100× dice</span></div>
            <div class="flex justify-between"><span>2 Industry</span><span>250× dice</span></div>
          </div>
        {/if}
      </div>

      <div class="grid grid-cols-2 gap-x-4 gap-y-0.5 border-t border-paper-rule pt-2 font-mono text-[10px] tabular-nums opacity-80">
        <span>Mortgage: {fmtCash(space.mortgageValue)}</span>
        <span class="text-right">Unmortgage: {fmtCash(getUnmortgageCost(space))}</span>
      </div>

      {#if property?.ownerId === viewerId && onAction && (canBuild || canSell || canMortgage || canUnmortgage)}
        <div class="flex flex-wrap gap-1.5 border-t border-paper-rule pt-2.5">
          {#if canBuild}
            <button
              type="button"
              class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-gain px-2 text-xs font-bold text-white"
              onclick={() => onAction({ kind: "build", position: space.position })}
            >
              Build ({fmtCash(space.buildCost ?? 0)})
            </button>
          {/if}
          {#if canSell}
            <button
              type="button"
              class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-white px-2 text-xs font-bold"
              onclick={() => onAction({ kind: "sell", position: space.position })}
            >
              Sell
            </button>
          {/if}
          {#if canMortgage}
            <button
              type="button"
              class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-amber-300 px-2 text-xs font-bold"
              onclick={() => onAction({ kind: "mortgage", position: space.position })}
            >
              Mortgage (+{fmtCash(space.mortgageValue)})
            </button>
          {/if}
          {#if canUnmortgage}
            <button
              type="button"
              class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-accent px-2 text-xs font-bold text-accent-ink"
              onclick={() => onAction({ kind: "unmortgage", position: space.position })}
            >
              Unmortgage ({fmtCash(getUnmortgageCost(space))})
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="flex items-center justify-between border-b-2 border-paper-rule px-4 py-3">
      <h3 class="font-display text-lg font-bold">{space.name}</h3>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded border-2 border-paper-rule text-xs font-bold hover:border-paper-ink"
        onclick={onClose}
      >
        ✕
      </button>
    </div>
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
      <CompanyEmblem {space} size={56} />
      <p class="max-w-xs text-sm opacity-80">
        {#if space.kind === "go"}
          Pass GO to collect {fmtCash(rules.goSalary)} salary (+{fmtCash(rules.goLandingBonus)} exact landing bonus) and earn a Reroll Charge while salary is active.
        {:else if space.kind === "casino"}
          Bet {fmtCash(rules.casinoBetAmount)}, pick 1–3 numbers (1–6) for 6× / 3× / 2× payout plus a 1-in-20 shot at the progressive jackpot.
        {:else if space.kind === "chance"}
          Draw from the 23-card Mystery deck (publicly revealed to everyone!). Includes cash gifts, free upgrades, and demolitions.
        {:else if space.kind === "tax"}
          Pay {fmtCash(space.amount)} to the bank.
        {:else if space.kind === "jail"}
          Just visiting — or locked up! Owners in Jail collect $0 rent.
        {:else}
          Go straight to Jail without collecting GO salary.
        {/if}
      </p>
    </div>
  {/if}
</div>

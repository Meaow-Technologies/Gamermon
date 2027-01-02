<script lang="ts">
  import {
    evaluateTradeBalance,
    getCompaniesFor,
    getCompany,
    getGroupsFor,
    type CompanySpace,
    type PlayerState,
    type PropertyGroupId,
    type PropertyState,
    type RulesConfig,
    type TradeOffer,
  } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";

  const GROUP_ORDER: PropertyGroupId[] = [
    "supermarkets",
    "apparel",
    "cafes",
    "social",
    "airlines",
    "marketplaces",
    "automotive",
    "technology",
    "finance",
    "industry",
    "immortal_sects",
    "martial_guilds",
    "pantheons",
    "arcane_orders",
    "mythic_gates",
    "primordial_thrones",
    "constellation_nebulas",
    "absolute_sovereigns",
  ];

  let {
    viewerId,
    players,
    properties,
    rules,
    pendingTrades,
    initialTab = "build",
    offerProps = $bindable<number[]>([]),
    requestProps = $bindable<number[]>([]),
    targetId = $bindable(""),
    onAction,
    onClose,
  }: {
    viewerId: string;
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    rules: RulesConfig;
    pendingTrades: TradeOffer[];
    initialTab?: "build" | "offers";
    offerProps?: number[];
    requestProps?: number[];
    targetId?: string;
    onAction: (action: Record<string, unknown>) => void;
    onClose: () => void;
  } = $props();

  let tab = $state<"build" | "offers">("build");
  let lastInitTab = $state<"build" | "offers" | null>(null);
  $effect(() => {
    if (lastInitTab !== initialTab) {
      lastInitTab = initialTab;
      tab = initialTab;
    }
  });

  const opponents = $derived(players.filter((p) => p.id !== viewerId && !p.bankrupt));
  let offerCash = $state(0);
  let requestCash = $state(0);

  $effect(() => {
    if (!opponents.some((p) => p.id === targetId)) {
      targetId = opponents[0]?.id ?? "";
      requestProps = [];
    }
  });

  // Prune stale selected properties if ownership changed while the panel was closed or open.
  $effect(() => {
    const validMine = offerProps.filter((pos) => properties[pos]?.ownerId === viewerId);
    if (validMine.length !== offerProps.length) offerProps = validMine;
    const validTheirs = requestProps.filter((pos) => targetId && properties[pos]?.ownerId === targetId);
    if (validTheirs.length !== requestProps.length) requestProps = validTheirs;
  });

  const me = $derived(players.find((p) => p.id === viewerId));
  const them = $derived(opponents.find((p) => p.id === targetId));
  const isTeammateTrade = $derived(
    Boolean(me && them && me.team !== null && them.team !== null && me.team === them.team),
  );
  const balanceEnforced = $derived(rules.enforceTradeBalance && !isTeammateTrade);
  const offerCashNum = $derived(Math.floor(Math.max(0, Number(offerCash) || 0)));
  const requestCashNum = $derived(Math.floor(Math.max(0, Number(requestCash) || 0)));
  const isTradeEmpty = $derived(
    offerCashNum === 0 && requestCashNum === 0 && offerProps.length === 0 && requestProps.length === 0,
  );

  const layout = $derived(rules.boardLayout ?? "classic40");
  const groups = $derived(getGroupsFor(layout));
  const companies = $derived(getCompaniesFor(layout));

  function groupCompanies(ownerId: string | undefined): Array<{ groupId: PropertyGroupId; name: string; items: CompanySpace[] }> {
    if (!ownerId) return [];
    const byGroup = new Map<PropertyGroupId, CompanySpace[]>();
    for (const c of companies) {
      if (properties[c.position]?.ownerId !== ownerId) continue;
      const arr = byGroup.get(c.group) ?? [];
      arr.push(c);
      byGroup.set(c.group, arr);
    }
    return GROUP_ORDER.filter((g) => byGroup.has(g)).map((g) => ({
      groupId: g,
      name: groups[g].name,
      items: byGroup.get(g)!,
    }));
  }

  const myGrouped = $derived.by(() =>
    groupCompanies(viewerId).map((grp) => ({
      ...grp,
      rows: grp.items.map((c) => ({
        company: c,
        prop: properties[c.position]!,
        refund: buildingRefundFor(c.position),
        completesOppSet: targetId ? wouldCompleteSet(c.position, targetId, offerProps, requestProps) : false,
      })),
    })),
  );
  const theirGrouped = $derived.by(() =>
    groupCompanies(targetId).map((grp) => ({
      ...grp,
      rows: grp.items.map((c) => ({
        company: c,
        prop: properties[c.position]!,
        refund: buildingRefundFor(c.position),
        completesMySet: wouldCompleteSet(c.position, viewerId, requestProps, offerProps),
      })),
    })),
  );

  function buildingRefundFor(pos: number): number {
    const c = getCompany(pos, layout);
    const lvl = properties[pos]?.buildingLevel ?? 0;
    if (c.buildCost === null || lvl <= 0) return 0;
    return Math.floor(c.buildCost * rules.buildingSellBackRatio) * lvl;
  }

  /** True if transferring `pos` from `giverId` to `receiverId` results in `receiverId` owning the entire color set. */
  function wouldCompleteSet(
    pos: number,
    receiverId: string,
    extraGained: number[],
    givenAway: number[],
  ): boolean {
    const c = getCompany(pos, layout);
    const groupPositions = groups[c.group].positions;
    const gainedSet = new Set(extraGained);
    const lostSet = new Set(givenAway);
    const alreadyOwnedAll = groupPositions.every((gp) => properties[gp]?.ownerId === receiverId);
    if (alreadyOwnedAll) return false;
    return groupPositions.every((gp) => {
      if (gp === pos) return true;
      if (lostSet.has(gp)) return false;
      return properties[gp]?.ownerId === receiverId || gainedSet.has(gp);
    });
  }

  const balance = $derived(
    evaluateTradeBalance(
      { cash: offerCashNum, properties: offerProps },
      { cash: requestCashNum, properties: requestProps },
      properties,
      layout,
    ),
  );
  const canSubmitTrade = $derived(
    Boolean(them) && !isTradeEmpty && (!balanceEnforced || balance.valid),
  );

  function toggleOffer(pos: number): void {
    offerProps = offerProps.includes(pos) ? offerProps.filter((p) => p !== pos) : [...offerProps, pos];
  }

  function toggleRequest(pos: number): void {
    requestProps = requestProps.includes(pos)
      ? requestProps.filter((p) => p !== pos)
      : [...requestProps, pos];
  }

  function autoBalance(): void {
    const diff = balance.offerValue - balance.requestValue;
    if (diff > 0) {
      requestCash = Math.min(them?.cash ?? 0, (Number(requestCash) || 0) + diff);
    } else if (diff < 0) {
      offerCash = Math.min(me?.cash ?? 0, (Number(offerCash) || 0) + Math.abs(diff));
    }
  }

  function submitTrade(): void {
    if (!targetId || !them) return;
    onAction({
      kind: "propose_trade",
      toPlayerId: targetId,
      offer: { cash: offerCashNum, properties: offerProps },
      request: { cash: requestCashNum, properties: requestProps },
    });
    offerCash = 0;
    requestCash = 0;
    offerProps = [];
    requestProps = [];
    tab = "offers";
  }

  const incomingCount = $derived(pendingTrades.filter((t) => t.toPlayerId === viewerId).length);
  const tradeRows = $derived(
    pendingTrades.map((trade) => {
      const fromName = players.find((p) => p.id === trade.fromPlayerId)?.name ?? "?";
      const toName = players.find((p) => p.id === trade.toPlayerId)?.name ?? "?";
      const mapItems = (positions: number[], receiverId: string, otherPositions: number[]) =>
        positions.map((pos) => {
          const c = getCompany(pos, layout);
          const lvl = properties[pos]?.buildingLevel ?? 0;
          return {
            company: c,
            lvl,
            refund: buildingRefundFor(pos),
            completesSet: wouldCompleteSet(pos, receiverId, positions, otherPositions),
          };
        });
      return {
        trade,
        fromName,
        toName,
        offerItems: mapItems(trade.offer.properties, trade.toPlayerId, trade.request.properties),
        requestItems: mapItems(trade.request.properties, trade.fromPlayerId, trade.offer.properties),
      };
    }),
  );
</script>

<div class="retro-shadow flex max-h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex shrink-0 items-center justify-between gap-3 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
    <div>
      <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">Exchange Desk</div>
      <h3 class="font-display text-lg font-bold leading-tight">⇄ Trade</h3>
      <p class="font-mono text-[9.5px] text-paper-ink/65">Sorted by category · upgraded tiles refund buildings</p>
    </div>
    <button
      type="button"
      aria-label="Close trade"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-[11px] font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="grid shrink-0 grid-cols-2 gap-1.5 border-b border-paper-rule bg-paper-rule/20 p-1.5 text-xs font-bold">
    <button
      type="button"
      class="min-h-8 rounded-[var(--radius-control)] border transition-colors {tab === 'build'
        ? 'border-paper-ink bg-paper-ink text-paper'
        : 'border-transparent hover:border-paper-rule'}"
      onclick={() => (tab = "build")}
    >
      Propose Trade
    </button>
    <button
      type="button"
      class="min-h-8 rounded-[var(--radius-control)] border transition-colors {tab === 'offers'
        ? 'border-paper-ink bg-paper-ink text-paper'
        : 'border-transparent hover:border-paper-rule'}"
      onclick={() => (tab = "offers")}
    >
      Offers ({pendingTrades.length}){incomingCount > 0 ? " ●" : ""}
    </button>
  </div>

  <div class="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
    {#if tab === "build"}
      {#if opponents.length === 0}
        <p class="py-8 text-center text-xs opacity-75">No active opponents to trade with.</p>
      {:else}
        <div class="flex flex-wrap gap-1.5">
          {#each opponents as opp (opp.id)}
            <button
              type="button"
              class="min-h-8 rounded-[var(--radius-control)] border-2 px-2.5 text-xs font-bold transition-colors {targetId === opp.id
                ? 'border-paper-ink bg-paper-ink text-paper'
                : 'border-paper-rule bg-white/75 hover:border-paper-ink'}"
              onclick={() => {
                targetId = opp.id;
                requestProps = [];
              }}
            >
              {opp.name}
            </button>
          {/each}
        </div>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <!-- You offer -->
          <div class="flex flex-col gap-1.5 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/70 p-2.5">
            <div class="flex items-center justify-between">
              <span class="font-mono text-[10.5px] font-extrabold uppercase tracking-wide opacity-80">You offer</span>
              <span class="font-mono text-[10px] font-bold opacity-65">Cash {fmtCash(me?.cash ?? 0)}</span>
            </div>
            <input
              type="number"
              min="0"
              max={me?.cash ?? 0}
              bind:value={offerCash}
              aria-label="Cash you offer"
              placeholder="$0"
              class="min-h-8 w-full rounded border-2 border-paper-ink/80 bg-white px-2 font-mono text-xs font-bold tabular-nums"
            />
            <div class="max-h-[46dvh] space-y-2 overflow-y-auto pr-0.5">
              {#if myGrouped.length === 0}
                <p class="py-3 text-center text-[11px] opacity-60">No properties owned.</p>
              {:else}
                {#each myGrouped as grp (grp.groupId)}
                  <div class="space-y-1">
                    <div class="flex items-center gap-1.5 font-mono text-[9.5px] font-extrabold uppercase tracking-wide opacity-75">
                      <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(grp.groupId)}"></span>
                      <span>{grp.name}</span>
                    </div>
                    {#each grp.rows as { company: c, prop, refund, completesOppSet } (c.position)}
                      <label
                        class="flex cursor-pointer flex-col gap-0.5 rounded border-2 px-2 py-1.5 transition-colors {offerProps.includes(c.position)
                          ? 'border-paper-ink bg-amber-100/80'
                          : 'border-paper-rule/70 bg-paper hover:border-paper-ink/60'}"
                      >
                        <span class="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            class="h-3.5 w-3.5 shrink-0 accent-paper-ink"
                            checked={offerProps.includes(c.position)}
                            onchange={() => toggleOffer(c.position)}
                          />
                          <span class="flex h-6 w-7 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-0.5">
                            <CompanyEmblem space={c} size={18} />
                          </span>
                          <span class="min-w-0 flex-1 truncate text-xs font-bold">{c.name}</span>
                          <span class="shrink-0 font-mono text-[10px] font-bold opacity-75 tabular-nums">{fmtCash(c.price)}</span>
                        </span>
                        {#if prop.buildingLevel > 0}
                          <span class="pl-5 text-[10px] font-semibold leading-snug text-amber-800">
                            Buildings ({prop.buildingLevel === 5 ? "Corp" : `Lv ${prop.buildingLevel}`}) will be sold and refunded (+{fmtCash(refund)}) to you before trading.
                          </span>
                        {/if}
                        {#if prop.mortgaged}
                          <span class="pl-5 font-mono text-[9.5px] font-bold text-loss">
                            Mortgaged (2v2 teammates only)
                          </span>
                        {/if}
                        {#if completesOppSet}
                          <span class="flex items-center gap-1 pl-5 text-[10px] font-extrabold leading-snug text-loss">
                            <span aria-hidden="true">⚠</span>
                            <span>Giving this completes {them?.name ?? "their"} {grp.name} set!</span>
                          </span>
                        {/if}
                      </label>
                    {/each}
                  </div>
                {/each}
              {/if}
            </div>
            <div class="mt-auto border-t border-paper-rule pt-1.5 font-mono text-[11px] font-extrabold tabular-nums">
              Total offer: {fmtCash(balance.offerValue)}
            </div>
          </div>

          <!-- You request -->
          <div class="flex flex-col gap-1.5 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/70 p-2.5">
            <div class="flex items-center justify-between">
              <span class="font-mono text-[10.5px] font-extrabold uppercase tracking-wide opacity-80">You request</span>
              <span class="font-mono text-[10px] font-bold opacity-65">Cash {fmtCash(them?.cash ?? 0)}</span>
            </div>
            <input
              type="number"
              min="0"
              max={them?.cash ?? 0}
              bind:value={requestCash}
              aria-label="Cash you request"
              placeholder="$0"
              class="min-h-8 w-full rounded border-2 border-paper-ink/80 bg-white px-2 font-mono text-xs font-bold tabular-nums"
            />
            <div class="max-h-[46dvh] space-y-2 overflow-y-auto pr-0.5">
              {#if theirGrouped.length === 0}
                <p class="py-3 text-center text-[11px] opacity-60">{them?.name ?? "Opponent"} owns no properties.</p>
              {:else}
                {#each theirGrouped as grp (grp.groupId)}
                  <div class="space-y-1">
                    <div class="flex items-center gap-1.5 font-mono text-[9.5px] font-extrabold uppercase tracking-wide opacity-75">
                      <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(grp.groupId)}"></span>
                      <span>{grp.name}</span>
                    </div>
                    {#each grp.rows as { company: c, prop, refund, completesMySet } (c.position)}
                      <label
                        class="flex cursor-pointer flex-col gap-0.5 rounded border-2 px-2 py-1.5 transition-colors {requestProps.includes(c.position)
                          ? 'border-paper-ink bg-sky-100/80'
                          : 'border-paper-rule/70 bg-paper hover:border-paper-ink/60'}"
                      >
                        <span class="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            class="h-3.5 w-3.5 shrink-0 accent-paper-ink"
                            checked={requestProps.includes(c.position)}
                            onchange={() => toggleRequest(c.position)}
                          />
                          <span class="flex h-6 w-7 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-0.5">
                            <CompanyEmblem space={c} size={18} />
                          </span>
                          <span class="min-w-0 flex-1 truncate text-xs font-bold">{c.name}</span>
                          <span class="shrink-0 font-mono text-[10px] font-bold opacity-75 tabular-nums">{fmtCash(c.price)}</span>
                        </span>
                        {#if prop.buildingLevel > 0}
                          <span class="pl-5 text-[10px] font-semibold leading-snug text-amber-800">
                            Buildings ({prop.buildingLevel === 5 ? "Corp" : `Lv ${prop.buildingLevel}`}) will be sold and refunded (+{fmtCash(refund)}) to {them?.name ?? "owner"}.
                          </span>
                        {/if}
                        {#if prop.mortgaged}
                          <span class="pl-5 font-mono text-[9.5px] font-bold text-loss">
                            Mortgaged (2v2 teammates only)
                          </span>
                        {/if}
                        {#if completesMySet}
                          <span class="pl-5 text-[10px] font-bold text-gain">
                            ★ Completes your {grp.name} set!
                          </span>
                        {/if}
                      </label>
                    {/each}
                  </div>
                {/each}
              {/if}
            </div>
            <div class="mt-auto border-t border-paper-rule pt-1.5 font-mono text-[11px] font-extrabold tabular-nums">
              Total request: {fmtCash(balance.requestValue)}
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 rounded border-2 border-paper-rule bg-white/75 px-2.5 py-1.5">
          <span class="font-mono text-[11px] font-bold {canSubmitTrade ? 'text-gain' : 'text-loss'}">
            {#if isTeammateTrade}
              {isTradeEmpty ? "Add cash or properties to gift/swap." : "✓ Teammate trade (no balance limit, mortgaged OK)"}
            {:else if !rules.enforceTradeBalance}
              {isTradeEmpty ? "Add cash or properties to propose a trade." : "✓ Custom rules: any fair or unfair trade allowed"}
            {:else}
              {balance.valid ? "✓ Fair trade" : balance.reason ?? "Unbalanced (>50% diff)"}
            {/if}
          </span>
          {#if balanceEnforced && balance.offerValue !== balance.requestValue}
            <button
              type="button"
              class="min-h-7 rounded border-2 border-paper-ink bg-paper px-2.5 text-[11px] font-bold hover:bg-paper-rule/40"
              onclick={autoBalance}
            >
              Balance with Cash
            </button>
          {/if}
        </div>

        <button
          type="button"
          disabled={!canSubmitTrade}
          class="min-h-9 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink text-xs font-bold text-paper disabled:opacity-40"
          onclick={submitTrade}
        >
          Propose Trade
        </button>
      {/if}
    {:else if pendingTrades.length === 0}
      <p class="py-10 text-center text-xs opacity-70">No pending trade offers right now.</p>
    {:else}
      {#each tradeRows as { trade, fromName, toName, offerItems, requestItems } (trade.id)}
        <div class="space-y-2.5 rounded-[var(--radius-control)] border-2 border-paper-ink/80 bg-white/85 p-3 shadow-sm">
          <div class="flex items-center justify-between gap-2 border-b border-paper-rule pb-1.5">
            <div class="font-display text-sm font-bold">
              {fromName} <span class="opacity-50">→</span> {toName}
            </div>
            {#if trade.toPlayerId === viewerId}
              <span class="rounded bg-amber-300 px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-paper-ink">
                Incoming
              </span>
            {/if}
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div class="space-y-1.5 rounded border border-paper-rule bg-paper/70 p-2">
              <div class="font-mono text-[9.5px] font-extrabold uppercase opacity-75">{fromName} gives</div>
              <div class="font-mono text-xs font-extrabold tabular-nums">{fmtCash(trade.offer.cash)}</div>
              {#each offerItems as item (item.company.position)}
                <div class="flex flex-col gap-0.5 rounded border border-paper-rule/70 bg-white px-2 py-1">
                  <div class="flex items-center gap-1.5">
                    <span class="flex h-5 w-6 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-0.5">
                      <CompanyEmblem space={item.company} size={15} />
                    </span>
                    <span class="min-w-0 flex-1 truncate text-[11.5px] font-bold">{item.company.name}</span>
                    <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(item.company.group)}"></span>
                  </div>
                  {#if item.lvl > 0}
                    <div class="text-[9.5px] font-semibold text-amber-800">
                      Buildings sold (+{fmtCash(item.refund)} refunded to {fromName})
                    </div>
                  {/if}
                  {#if item.completesSet}
                    <div class="text-[9.5px] font-extrabold {trade.toPlayerId === viewerId ? 'text-gain' : 'text-loss'}">
                      {trade.toPlayerId === viewerId
                        ? `★ Completes your ${groups[item.company.group].name} set!`
                        : `⚠ Completes ${toName}'s ${groups[item.company.group].name} set!`}
                    </div>
                  {/if}
                </div>
              {/each}
            </div>

            <div class="space-y-1.5 rounded border border-paper-rule bg-paper/70 p-2">
              <div class="font-mono text-[9.5px] font-extrabold uppercase opacity-75">{fromName} wants</div>
              <div class="font-mono text-xs font-extrabold tabular-nums">{fmtCash(trade.request.cash)}</div>
              {#each requestItems as item (item.company.position)}
                <div class="flex flex-col gap-0.5 rounded border border-paper-rule/70 bg-white px-2 py-1">
                  <div class="flex items-center gap-1.5">
                    <span class="flex h-5 w-6 shrink-0 items-center justify-center rounded border border-paper-rule bg-white p-0.5">
                      <CompanyEmblem space={item.company} size={15} />
                    </span>
                    <span class="min-w-0 flex-1 truncate text-[11.5px] font-bold">{item.company.name}</span>
                    <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(item.company.group)}"></span>
                  </div>
                  {#if item.lvl > 0}
                    <div class="text-[9.5px] font-semibold text-amber-800">
                      Buildings sold (+{fmtCash(item.refund)} refunded to {toName})
                    </div>
                  {/if}
                  {#if item.completesSet}
                    <div class="text-[9.5px] font-extrabold {trade.fromPlayerId === viewerId ? 'text-gain' : 'text-loss'}">
                      {trade.fromPlayerId === viewerId
                        ? `★ Completes your ${groups[item.company.group].name} set!`
                        : `⚠ Gives ${fromName} the full ${groups[item.company.group].name} set!`}
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          </div>

          <div class="flex gap-2">
            {#if trade.toPlayerId === viewerId}
              <button
                type="button"
                class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white"
                onclick={() => onAction({ kind: "accept_trade", tradeId: trade.id })}
              >
                Accept Trade
              </button>
              <button
                type="button"
                class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss text-xs font-bold text-white"
                onclick={() => onAction({ kind: "decline_trade", tradeId: trade.id })}
              >
                Decline
              </button>
            {:else if trade.fromPlayerId === viewerId}
              <button
                type="button"
                class="min-h-9 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white text-xs font-bold"
                onclick={() => onAction({ kind: "cancel_trade", tradeId: trade.id })}
              >
                Withdraw Offer
              </button>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

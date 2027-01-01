<script lang="ts">
  import { COMPANY_SPACES, evaluateTradeBalance, type PlayerState, type PropertyState, type TradeOffer } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";

  let {
    viewerId,
    players,
    properties,
    pendingTrades,
    offerProps = $bindable<number[]>([]),
    requestProps = $bindable<number[]>([]),
    targetId = $bindable(""),
    onAction,
    onClose,
  }: {
    viewerId: string;
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    pendingTrades: TradeOffer[];
    offerProps?: number[];
    requestProps?: number[];
    targetId?: string;
    onAction: (action: Record<string, unknown>) => void;
    onClose: () => void;
  } = $props();

  let tab = $state<"build" | "offers">("build");
  const opponents = $derived(players.filter((p) => p.id !== viewerId && !p.bankrupt));
  let offerCash = $state(0);
  let requestCash = $state(0);

  $effect(() => {
    if (!targetId && opponents.length > 0) targetId = opponents[0]!.id;
  });

  const me = $derived(players.find((p) => p.id === viewerId));
  const them = $derived(opponents.find((p) => p.id === targetId));
  const myCompanies = $derived(COMPANY_SPACES.filter((c) => properties[c.position]?.ownerId === viewerId));
  const theirCompanies = $derived(COMPANY_SPACES.filter((c) => properties[c.position]?.ownerId === targetId));

  const balance = $derived(
    evaluateTradeBalance(
      { cash: Math.max(0, Number(offerCash) || 0), properties: offerProps },
      { cash: Math.max(0, Number(requestCash) || 0), properties: requestProps },
      properties,
    ),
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
    if (!targetId) return;
    onAction({
      kind: "propose_trade",
      toPlayerId: targetId,
      offer: { cash: Math.max(0, Number(offerCash) || 0), properties: offerProps },
      request: { cash: Math.max(0, Number(requestCash) || 0), properties: requestProps },
    });
    offerCash = 0;
    requestCash = 0;
    offerProps = [];
    requestProps = [];
    tab = "offers";
  }

  const incomingCount = $derived(pendingTrades.filter((t) => t.toPlayerId === viewerId).length);
  const tradeRows = $derived(
    pendingTrades.map((trade) => ({
      trade,
      fromName: players.find((p) => p.id === trade.fromPlayerId)?.name ?? "?",
      toName: players.find((p) => p.id === trade.toPlayerId)?.name ?? "?",
    })),
  );
</script>

<div
  class="flex max-h-full w-full flex-col overflow-hidden rounded-[6px] border-2 border-paper-ink bg-paper text-paper-ink"
  style="box-shadow: 0 0 28px -8px rgba(251,191,36,0.3), 0 18px 36px rgba(0,0,0,0.42);"
>
  <div class="flex shrink-0 items-center justify-between bg-paper-ink px-4 py-2.5 text-paper">
    <h3 class="font-display text-lg font-bold leading-tight">⇄ Trade</h3>
    <button
      type="button"
      class="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs font-bold text-paper hover:bg-white/25"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="grid grid-cols-2 gap-1 border-b border-paper-rule bg-paper-rule/20 p-1.5 text-xs font-bold">
    <button
      type="button"
      class="min-h-8 rounded {tab === 'build' ? 'bg-paper-ink text-paper' : ''}"
      onclick={() => (tab = "build")}
    >
      Propose Trade
    </button>
    <button
      type="button"
      class="min-h-8 rounded {tab === 'offers' ? 'bg-paper-ink text-paper' : ''}"
      onclick={() => (tab = "offers")}
    >
      Offers ({pendingTrades.length}){incomingCount > 0 ? " ●" : ""}
    </button>
  </div>

  <div class="flex-1 space-y-3 overflow-y-auto p-3 text-[13px]">
    {#if tab === "build"}
      {#if opponents.length === 0}
        <p class="py-6 text-center opacity-75">No active opponents to trade with.</p>
      {:else}
        <div class="flex flex-wrap gap-1.5">
          {#each opponents as opp}
            <button
              type="button"
              class="min-h-8 rounded border-2 px-2.5 font-bold {targetId === opp.id
                ? 'border-paper-ink bg-paper-ink text-paper'
                : 'border-paper-rule'}"
              onclick={() => {
                targetId = opp.id;
                requestProps = [];
              }}
            >
              {opp.name}
            </button>
          {/each}
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <!-- You offer -->
          <div class="space-y-1.5 rounded border border-paper-rule bg-white/60 p-2">
            <div class="font-mono text-[10px] font-bold uppercase opacity-70">You offer</div>
            <input
              type="number"
              min="0"
              max={me?.cash ?? 0}
              bind:value={offerCash}
              aria-label="Cash you offer"
              class="min-h-8 w-full rounded border border-paper-ink bg-white px-2 font-mono text-xs tabular-nums"
            />
            <div class="max-h-28 space-y-1 overflow-y-auto">
              {#each myCompanies as c}
                <label class="flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={offerProps.includes(c.position)} onchange={() => toggleOffer(c.position)} />
                  <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(c.group)}"></span>
                  <span class="truncate">{c.name}</span>
                </label>
              {/each}
            </div>
            <div class="border-t border-paper-rule pt-1 font-mono text-[10px] font-bold tabular-nums">
              Total: {fmtCash(balance.offerValue)}
            </div>
          </div>

          <!-- You request -->
          <div class="space-y-1.5 rounded border border-paper-rule bg-white/60 p-2">
            <div class="font-mono text-[10px] font-bold uppercase opacity-70">You request</div>
            <input
              type="number"
              min="0"
              max={them?.cash ?? 0}
              bind:value={requestCash}
              aria-label="Cash you request"
              class="min-h-8 w-full rounded border border-paper-ink bg-white px-2 font-mono text-xs tabular-nums"
            />
            <div class="max-h-28 space-y-1 overflow-y-auto">
              {#each theirCompanies as c}
                <label class="flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={requestProps.includes(c.position)} onchange={() => toggleRequest(c.position)} />
                  <span class="h-2 w-2 shrink-0 rounded-sm" style="background: {getSectorVar(c.group)}"></span>
                  <span class="truncate">{c.name}</span>
                </label>
              {/each}
            </div>
            <div class="border-t border-paper-rule pt-1 font-mono text-[10px] font-bold tabular-nums">
              Total: {fmtCash(balance.requestValue)}
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 rounded border border-paper-rule bg-white/60 px-2.5 py-2">
          <span class="font-mono text-[10px] font-bold {balance.valid ? 'text-gain' : 'text-loss'}">
            {balance.valid ? "✓ Fair trade" : balance.reason ?? "Unbalanced (>50% diff)"}
          </span>
          {#if balance.offerValue !== balance.requestValue}
            <button
              type="button"
              class="min-h-8 rounded border-2 border-paper-ink bg-paper px-2.5 text-[10px] font-bold hover:bg-paper-rule/40"
              onclick={autoBalance}
            >
              Ask for the difference
            </button>
          {/if}
        </div>

        <button
          type="button"
          disabled={!balance.valid}
          class="min-h-10 w-full rounded border-2 border-paper-ink bg-paper-ink font-bold text-paper disabled:opacity-40"
          onclick={submitTrade}
        >
          Propose Trade
        </button>
      {/if}
    {:else if pendingTrades.length === 0}
      <p class="py-8 text-center opacity-70">No pending trade offers right now.</p>
    {:else}
      {#each tradeRows as { trade, fromName, toName } (trade.id)}
        <div class="space-y-2 rounded border-2 border-paper-rule bg-white/70 p-2.5">
          <div class="font-bold">{fromName} → {toName}</div>
          <div class="grid grid-cols-2 gap-2 font-mono text-[10px]">
            <div>Gives: {fmtCash(trade.offer.cash)} + {trade.offer.properties.length} prop(s)</div>
            <div>Wants: {fmtCash(trade.request.cash)} + {trade.request.properties.length} prop(s)</div>
          </div>
          <div class="flex gap-2">
            {#if trade.toPlayerId === viewerId}
              <button
                type="button"
                class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-gain font-bold text-white"
                onclick={() => onAction({ kind: "accept_trade", tradeId: trade.id })}
              >
                Accept
              </button>
              <button
                type="button"
                class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-loss font-bold text-white"
                onclick={() => onAction({ kind: "decline_trade", tradeId: trade.id })}
              >
                Decline
              </button>
            {:else if trade.fromPlayerId === viewerId}
              <button
                type="button"
                class="min-h-9 flex-1 rounded border-2 border-paper-ink bg-white font-bold"
                onclick={() => onAction({ kind: "cancel_trade", tradeId: trade.id })}
              >
                Withdraw
              </button>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<script lang="ts">
  import type { BoardLayout, PlayerState, PropertyState } from "@gamermon/monopoly-engine";
  import { getNetWorth } from "@gamermon/monopoly-engine";
  import type { MatchEndReport } from "@gamermon/shared";
  import { auth, openAuthModal } from "../../lib/auth.svelte.js";
  import { navigate } from "../../lib/router.svelte.js";
  import { fmtCash, fmtClock } from "./art/boardData.js";
  import { getSeatToken } from "./art/tokens.js";

  let {
    players,
    properties,
    winnerIds,
    viewerId,
    seatColorIndexById = {},
    isHost,
    layout = "classic40",
    matchReport = null,
    onRematch,
    onClose,
  }: {
    players: PlayerState[];
    properties: Record<number, PropertyState>;
    winnerIds: string[];
    viewerId: string;
    seatColorIndexById?: Record<string, number>;
    isHost: boolean;
    layout?: BoardLayout;
    matchReport?: MatchEndReport | null;
    onRematch: () => void;
    onClose?: () => void;
  } = $props();

  const fallbackStandings = $derived(
    [...players]
      .sort((a, b) => {
        if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
        return getNetWorth(b, properties, layout) - getNetWorth(a, properties, layout);
      })
      .map((p, idx) => ({
        playerId: p.isBot ? null : p.id,
        displayName: p.name,
        isBot: p.isBot,
        placement: idx + 1,
        netWorth: p.bankrupt ? 0 : getNetWorth(p, properties, layout),
        bankrupt: p.bankrupt,
        tok: getSeatToken(seatColorIndexById[p.id] ?? players.findIndex((x) => x.id === p.id)),
      })),
  );

  const standings = $derived(
    matchReport
      ? matchReport.participants.map((part) => {
          const matchedPlayer = players.find((p) => (part.playerId ? p.id === part.playerId : p.name === part.displayName));
          const seatIdx = matchedPlayer ? players.findIndex((p) => p.id === matchedPlayer.id) : part.placement - 1;
          const colorKey = matchedPlayer ? (seatColorIndexById[matchedPlayer.id] ?? Math.max(0, seatIdx)) : Math.max(0, seatIdx);
          return {
            ...part,
            bankrupt: matchedPlayer?.bankrupt ?? false,
            tok: getSeatToken(colorKey),
          };
        })
      : fallbackStandings,
  );

  const winnerName = $derived(
    standings[0]?.displayName ?? players.find((p) => winnerIds.includes(p.id))?.name ?? "Winner",
  );
  const myReport = $derived(matchReport?.participants.find((p) => p.playerId === viewerId) ?? null);
  const didIWin = $derived(winnerIds.includes(viewerId) || myReport?.placement === 1);
  const leveledUp = $derived(Boolean(myReport && myReport.levelAfter > myReport.levelBefore));
  const xpPct = $derived(
    myReport && myReport.nextLevelXp > 0
      ? Math.min(100, Math.round((myReport.currentLevelXp / myReport.nextLevelXp) * 100))
      : 0,
  );
</script>

<div
  class="gm-backdrop-in fixed inset-0 z-[60] flex items-end justify-center bg-black/78 p-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4"
  role="presentation"
  onclick={(e) => {
    if (onClose && e.target === e.currentTarget) onClose();
  }}
>
  <div class="gm-card-enter retro-shadow flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
    <!-- Celebratory Header -->
    <div class="relative shrink-0 border-b-2 border-paper-ink px-5 py-4 text-center {didIWin ? 'bg-amber-300' : 'bg-paper-rule/45'}">
      {#if onClose}
        <button
          type="button"
          aria-label="Inspect board"
          class="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded border-2 border-paper-ink/40 bg-white/80 text-xs font-bold hover:border-paper-ink"
          onclick={onClose}
        >
          ✕
        </button>
      {/if}
      <div class="font-mono text-[10px] font-extrabold uppercase tracking-[0.2em] opacity-80">
        {matchReport?.isSandbox ? "Sandbox Match Complete" : "Match Complete"}
        {#if matchReport?.durationMs}
          · {fmtClock(matchReport.durationMs)}
        {/if}
      </div>
      <h2 class="mt-0.5 font-display text-2xl font-black leading-tight sm:text-3xl">
        {didIWin ? "Victory!" : `${winnerName} wins!`}
      </h2>
      {#if matchReport?.mode}
        <div class="mt-1 inline-block rounded border border-paper-ink/40 bg-white/60 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
          {matchReport.mode}
        </div>
      {/if}
    </div>

    <!-- Scrollable Comprehensive Breakdown -->
    <div class="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
      <!-- 1. Final Standings -->
      <section class="space-y-1.5">
        <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest opacity-65">Final Standings</div>
        <div class="divide-y divide-paper-rule/70 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/65">
          {#each standings as row, i (row.displayName + "-" + row.placement)}
            <div class="flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm {i === 0 ? 'font-bold bg-amber-50/70' : ''}">
              <div class="flex min-w-0 items-center gap-2">
                <span class="w-4 font-mono text-[11px] font-extrabold opacity-70">{row.placement}</span>
                <span
                  class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-paper-ink/30 text-[8px] font-bold"
                  style="background: {row.tok.color}; color: {row.tok.ink};"
                >
                  {row.tok.glyph}
                </span>
                <span class="truncate">{row.displayName}</span>
                {#if row.isBot}
                  <span class="rounded bg-paper-rule/50 px-1 py-0.5 font-mono text-[9px] font-bold uppercase opacity-70">Bot</span>
                {:else if row.playerId === viewerId}
                  <span class="rounded bg-accent/20 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-accent">You</span>
                {/if}
              </div>
              <span class="shrink-0 font-mono text-xs font-extrabold tabular-nums {row.bankrupt ? 'text-loss' : i === 0 ? 'text-gain' : ''}">
                {row.bankrupt ? "Bankrupt" : fmtCash(row.netWorth)}
              </span>
            </div>
          {/each}
        </div>
      </section>

      {#if myReport && !matchReport?.isSandbox}
        <!-- 2. Achievements Unlocked -->
        {#if myReport.unlockedAchievements.length > 0}
          <section class="space-y-2 border-t border-paper-rule pt-4">
            <div class="text-center font-mono text-[10px] font-extrabold uppercase tracking-widest opacity-65">
              Achievements Unlocked
            </div>
            <div class="space-y-2">
              {#each myReport.unlockedAchievements as ach (ach.id)}
                <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-amber-400 bg-amber-50 px-3 py-2.5">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-amber-500 bg-amber-200 text-base">
                      ★
                    </span>
                    <div class="min-w-0">
                      <div class="truncate text-sm font-extrabold leading-tight">{ach.name}</div>
                      <div class="text-[11px] opacity-75">{ach.description}</div>
                    </div>
                  </div>
                  <span class="shrink-0 font-mono text-xs font-extrabold text-gain">+{ach.bonusXp} XP</span>
                </div>
              {/each}
            </div>
          </section>
        {/if}

        <!-- 3. Almost There (Progress toward closest locked achievements) -->
        {#if myReport.almostThere.length > 0}
          <section class="space-y-2 border-t border-paper-rule pt-4">
            <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest opacity-65">Almost There</div>
            <div class="space-y-2.5">
              {#each myReport.almostThere as item (item.id)}
                <div class="space-y-1">
                  <div class="flex items-baseline justify-between gap-2 text-xs">
                    <div>
                      <span class="font-bold">{item.name}</span>
                      <span class="ml-1.5 text-[10px] opacity-70">{item.description}</span>
                    </div>
                    <span class="shrink-0 font-mono text-[10px] font-bold tabular-nums opacity-80">
                      {item.prefix ?? ""}{item.current.toLocaleString()} / {item.prefix ?? ""}{item.target.toLocaleString()}
                    </span>
                  </div>
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-paper-rule/50">
                    <div
                      class="h-full rounded-full bg-paper-ink transition-all"
                      style="width: {Math.min(100, Math.round((item.current / item.target) * 100))}%"
                    ></div>
                  </div>
                </div>
              {/each}
            </div>
          </section>
        {/if}

        <!-- 4. Global XP & Level Bar -->
        <section class="space-y-2 border-t border-paper-rule pt-4">
          <div class="flex items-baseline justify-between text-xs">
            <span class="font-extrabold">
              {#if leveledUp}
                Level {myReport.levelBefore} → <span class="text-gain">{myReport.levelAfter}</span> · Level Up!
              {:else}
                Level {myReport.levelAfter}
              {/if}
            </span>
            <span class="font-mono text-[11px] font-bold tabular-nums opacity-75">
              {myReport.currentLevelXp.toLocaleString()} / {myReport.nextLevelXp.toLocaleString()} XP
            </span>
          </div>
          <div class="h-2.5 w-full overflow-hidden rounded-full border border-paper-ink/25 bg-paper-rule/45">
            <div class="h-full bg-gain transition-all" style="width: {xpPct}%"></div>
          </div>
        </section>

        <!-- 5. Match Stats Grid -->
        <section class="space-y-2 border-t border-paper-rule pt-4">
          <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest opacity-65">Your Match Stats</div>
          <div class="grid grid-cols-3 gap-2 text-center font-mono">
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{fmtCash(myReport.stats.rentCollected)}</div>
              <div class="text-[9px] uppercase opacity-65">Rent</div>
            </div>
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{myReport.stats.buildingsBuilt}</div>
              <div class="text-[9px] uppercase opacity-65">Builds</div>
            </div>
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{myReport.stats.auctionsWon}</div>
              <div class="text-[9px] uppercase opacity-65">Auctions</div>
            </div>
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{myReport.stats.mysteryCardsDrawn}</div>
              <div class="text-[9px] uppercase opacity-65">Mystery</div>
            </div>
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{myReport.stats.casinoWins}/{myReport.stats.casinoBets}</div>
              <div class="text-[9px] uppercase opacity-65">Casino</div>
            </div>
            <div class="rounded border border-paper-rule bg-white/60 p-2">
              <div class="text-xs font-extrabold tabular-nums">{myReport.stats.rerollsUsed}</div>
              <div class="text-[9px] uppercase opacity-65">Rerolls</div>
            </div>
          </div>
        </section>

        <!-- 6. XP Earned Breakdown -->
        <section class="space-y-1.5 border-t border-paper-rule pt-4">
          <div class="font-mono text-[10px] font-extrabold uppercase tracking-widest opacity-65">Match Rewards</div>
          <div class="space-y-1 text-xs">
            {#each myReport.xpBreakdown as line (line.label)}
              <div class="flex justify-between">
                <span class="opacity-80">{line.label}</span>
                <span class="font-mono font-bold tabular-nums">+{line.amount} XP</span>
              </div>
            {/each}
            <div class="flex justify-between border-t border-paper-rule pt-1.5 text-sm font-extrabold">
              <span>Total XP earned</span>
              <span class="font-mono text-gain tabular-nums">+{myReport.xpEarned} XP</span>
            </div>
          </div>
        </section>
      {:else if matchReport?.isSandbox}
        <div class="rounded border border-dashed border-paper-rule bg-white/50 p-3 text-center text-xs opacity-80">
          Dev Sandbox match — no XP, stats, or achievements were recorded to D1.
        </div>
      {/if}
    </div>

    <!-- Footer Actions -->
    <div class="shrink-0 space-y-2 border-t-2 border-paper-rule bg-white/75 p-3.5 sm:p-4">
      <div class="flex gap-2">
        {#if isHost}
          <button
            type="button"
            class="min-h-11 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-sm font-bold text-paper hover:opacity-90"
            onclick={onRematch}
          >
            Return to Lobby
          </button>
        {:else}
          <button
            type="button"
            class="min-h-11 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-sm font-bold text-paper hover:opacity-90"
            onclick={() => navigate("/games/monopoly")}
          >
            Back to Lobby
          </button>
        {/if}
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 text-xs font-bold hover:bg-paper-rule/30"
          onclick={() => navigate("/profile")}
        >
          Profile
        </button>
      </div>

      {#if auth.user?.provider === "guest"}
        <button
          type="button"
          class="flex min-h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-3 text-xs font-bold text-white hover:opacity-90"
          onclick={() => openAuthModal("Link Discord to save your Global XP, stats, and achievements across devices.")}
        >
          Connect Discord to Keep Your XP
        </button>
      {/if}
    </div>
  </div>
</div>

<script lang="ts">
  import { GAME_REGISTRY, type GameId } from "@gamermon/shared";

  interface LeaderboardEntry {
    rank: number;
    handle: string;
    provider: string;
    xp: number;
    level: number;
    gamesPlayed: number;
    wins: number;
    highestNetWorth: number | null;
  }

  type BoardTab = "global" | GameId;
  let activeTab = $state<BoardTab>("global");
  let sort = $state<"xp" | "wins" | "net_worth">("xp");
  let entries = $state<LeaderboardEntry[]>([]);
  let loading = $state(false);

  const tabs: Array<{ id: BoardTab; label: string; inDev?: boolean }> = [
    { id: "global", label: "All Games (Global XP)" },
    ...GAME_REGISTRY.map((g) => ({
      id: g.id as BoardTab,
      label: g.name,
      inDev: g.status === "in_development",
    })),
  ];

  $effect(() => {
    const scope = activeTab === "monopoly" ? "monopoly" : activeTab === "global" ? "global" : null;
    if (!scope) {
      entries = [];
      return;
    }
    const currentSort = scope === "global" ? "xp" : sort;
    loading = true;
    void (async () => {
      try {
        const res = await fetch(`/api/leaderboard?game=${scope}&sort=${currentSort}`);
        if (res.ok) {
          const data = (await res.json()) as { entries: LeaderboardEntry[] };
          entries = data.entries;
        }
      } catch {
        entries = [];
      } finally {
        loading = false;
      }
    })();
  });
</script>

<div class="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <header class="border-b-2 border-line-strong pb-4">
    <h1 class="font-display text-3xl font-bold sm:text-4xl">Leaderboard</h1>
    <p class="mt-1 text-sm text-muted">
      Ranked by unified Global XP across all Gamermon games, or filtered per game. Bots never earn XP.
    </p>
  </header>

  <div class="sm:hidden">
    <select aria-label="Select leaderboard" bind:value={activeTab} class="min-h-12 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-sm font-bold text-foreground">
      {#each tabs as tab}
        <option value={tab.id}>{tab.label}{tab.inDev ? " (In Dev)" : ""}</option>
      {/each}
    </select>
  </div>

  <div class="hidden flex-wrap gap-2 sm:flex" role="tablist">
    {#each tabs as tab}
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === tab.id}
        class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold transition-colors {activeTab === tab.id ? 'border-line-strong bg-accent text-accent-ink' : 'border-line bg-surface hover:border-line-strong'}"
        onclick={() => (activeTab = tab.id)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  {#if activeTab === "monopoly"}
    <div class="flex flex-wrap gap-2">
      {#each [{ id: "xp", label: "XP" }, { id: "wins", label: "Wins" }, { id: "net_worth", label: "Highest Net Worth" }] as opt}
        <button
          type="button"
          class="min-h-9 rounded-[var(--radius-control)] border-2 px-3 text-xs font-bold {sort === opt.id ? 'border-line-strong bg-surface-2 text-foreground' : 'border-line text-muted'}"
          onclick={() => (sort = opt.id as typeof sort)}
        >
          Sort: {opt.label}
        </button>
      {/each}
    </div>
  {/if}

  {#if activeTab !== "global" && activeTab !== "monopoly"}
    <div class="rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-8 text-center text-paper-ink">
      <p class="font-display text-xl font-bold">Still in Development</p>
      <p class="mt-1 text-sm opacity-80">Rankings for this game will appear here once it launches.</p>
    </div>
  {:else if loading}
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-8 text-center text-sm text-muted">
      Loading rankings…
    </div>
  {:else if entries.length === 0}
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-8 text-center">
      <p class="font-display text-xl font-bold">No ranked matches yet</p>
      <p class="mt-2 text-sm text-muted">
        Complete a live Monopoly match to claim the #1 spot on the board!
      </p>
    </div>
  {:else}
    <div class="overflow-x-auto rounded-[var(--radius-card)] border-2 border-line-strong bg-surface">
      <table class="w-full text-left text-sm">
        <thead class="border-b-2 border-line bg-surface-2 font-mono text-[11px] uppercase tracking-wider text-muted">
          <tr>
            <th class="px-4 py-3">#</th>
            <th class="px-4 py-3">Player</th>
            <th class="px-4 py-3 text-right">Level</th>
            <th class="px-4 py-3 text-right">XP</th>
            <th class="px-4 py-3 text-right">Wins</th>
            {#if activeTab === "monopoly"}
              <th class="px-4 py-3 text-right">Best Worth</th>
            {/if}
          </tr>
        </thead>
        <tbody class="divide-y divide-line font-mono text-xs tabular-nums">
          {#each entries as row (`${row.rank}-${row.handle}`)}
            <tr class="hover:bg-surface-2/50">
              <td class="px-4 py-3 font-extrabold">{row.rank}</td>
              <td class="px-4 py-3 font-sans text-sm font-bold">{row.handle}</td>
              <td class="px-4 py-3 text-right">Lv {row.level}</td>
              <td class="px-4 py-3 text-right font-bold">{row.xp.toLocaleString()}</td>
              <td class="px-4 py-3 text-right">{row.wins}/{row.gamesPlayed}</td>
              {#if activeTab === "monopoly"}
                <td class="px-4 py-3 text-right">${(row.highestNetWorth ?? 0).toLocaleString()}</td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

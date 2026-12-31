<script lang="ts">
  import { GAME_REGISTRY, type GameId } from "@gamermon/shared";

  type BoardTab = "global" | GameId;
  let activeTab = $state<BoardTab>("global");

  const tabs: Array<{ id: BoardTab; label: string; inDev?: boolean }> = [
    { id: "global", label: "All Games (Global XP)" },
    ...GAME_REGISTRY.map((g) => ({
      id: g.id as BoardTab,
      label: g.name,
      inDev: g.status === "in_development",
    })),
  ];
</script>

<div class="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <header class="border-b-2 border-line-strong pb-4">
    <h1 class="font-display text-3xl font-bold sm:text-4xl">Leaderboard</h1>
    <p class="mt-1 text-sm text-muted">
      Ranked by unified Global XP across all Gamermon games, or filtered per game.
    </p>
  </header>

  <div class="sm:hidden">
    <select
      aria-label="Select leaderboard"
      bind:value={activeTab}
      class="min-h-12 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-sm font-bold text-foreground"
    >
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
        class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold transition-colors {activeTab ===
        tab.id
          ? 'border-line-strong bg-accent text-accent-ink'
          : 'border-line bg-surface hover:border-line-strong'}"
        onclick={() => (activeTab = tab.id)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-8 text-center">
    <p class="font-display text-xl font-bold">No ranked matches yet</p>
    <p class="mt-2 text-sm text-muted">
      Human-only match results sync to D1 and populate the leaderboard in Phase 4. Bots never earn XP.
    </p>
  </div>
</div>

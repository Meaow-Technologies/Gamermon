<script lang="ts">
  import { computeLevelFromXp, GAME_REGISTRY, type GameId } from "@gamermon/shared";
  import { auth, logout, openAuthModal, startDiscordLogin } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";

  type ProfileTab = "overview" | GameId;
  let activeTab = $state<ProfileTab>("overview");

  const levelInfo = $derived(computeLevelFromXp(auth.user?.globalXp ?? 0));
  const progressPct = $derived(
    levelInfo.nextLevelXp > 0
      ? Math.min(100, Math.round((levelInfo.currentLevelXp / levelInfo.nextLevelXp) * 100))
      : 0,
  );

  const tabs: Array<{ id: ProfileTab; label: string; inDev?: boolean }> = [
    { id: "overview", label: "Overview" },
    ...GAME_REGISTRY.map((g) => ({
      id: g.id as ProfileTab,
      label: g.name,
      inDev: g.status === "in_development",
    })),
  ];
</script>

<div class="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  {#if !auth.user}
    <section class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink sm:p-10">
      <h1 class="font-display text-3xl font-bold">Your Gamermon Profile</h1>
      <p class="mt-2 max-w-lg text-sm opacity-80">
        Sign in with a guest nickname or Discord to track your unified Global XP, level, per-game
        stats, and achievements across every Gamermon title.
      </p>
      <div class="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          class="min-h-12 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper"
          onclick={() => openAuthModal()}
        >
          Pick Nickname / Sign in
        </button>
      </div>
    </section>
  {:else}
    <!-- Global Gamermon XP Header -->
    <section class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink sm:p-7">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-4">
          <div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-card)] border-2 border-paper-ink bg-accent font-display text-2xl font-bold text-accent-ink">
            {auth.user.handle.slice(0, 1).toUpperCase()}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="truncate font-display text-2xl font-bold sm:text-3xl">{auth.user.handle}</h1>
              <span class="rounded-[var(--radius-control)] border border-paper-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                {auth.user.provider === "discord" ? "Discord Linked" : "Guest"}
              </span>
            </div>
            <p class="mt-0.5 font-mono text-xs font-bold opacity-75">
              Global Level {levelInfo.level} · {auth.user.globalXp.toLocaleString()} total XP
            </p>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          {#if auth.user.provider === "guest"}
            <button
              type="button"
              class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-3.5 text-xs font-bold text-white"
              onclick={startDiscordLogin}
            >
              Link Discord
            </button>
          {/if}
          <button
            type="button"
            class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-rule px-3.5 text-xs font-bold hover:border-paper-ink"
            onclick={() => logout()}
          >
            Sign out
          </button>
        </div>
      </div>

      <!-- Unified XP Progress Bar -->
      <div class="mt-5 space-y-1.5">
        <div class="flex justify-between font-mono text-xs font-bold tabular-nums">
          <span>Level {levelInfo.level}</span>
          <span>{levelInfo.currentLevelXp.toLocaleString()} / {levelInfo.nextLevelXp.toLocaleString()} XP</span>
        </div>
        <div class="h-3 w-full overflow-hidden rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-rule/40">
          <div class="h-full bg-gain transition-all" style="width: {progressPct}%"></div>
        </div>
        <p class="text-[11px] opacity-70">
          Amalgamated across all games — zero cosmetics, pure stats and achievements.
        </p>
      </div>
    </section>

    <!-- Mobile dropdown selector -->
    <div class="sm:hidden">
      <label class="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-widest text-muted" for="profile-game-select">
        View stats for
      </label>
      <select
        id="profile-game-select"
        bind:value={activeTab}
        class="min-h-12 w-full rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 text-sm font-bold text-foreground"
      >
        {#each tabs as tab}
          <option value={tab.id}>
            {tab.label}{tab.inDev ? " (In Dev)" : ""}
          </option>
        {/each}
      </select>
    </div>

    <!-- Desktop horizontal tabs -->
    <div class="hidden flex-wrap gap-2 border-b-2 border-line-strong pb-3 sm:flex" role="tablist">
      {#each tabs as tab}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold transition-colors {activeTab ===
          tab.id
            ? 'border-line-strong bg-accent text-accent-ink'
            : 'border-line bg-surface text-foreground hover:border-line-strong'}"
          onclick={() => (activeTab = tab.id)}
        >
          {tab.label}
          {#if tab.inDev}
            <span class="ml-1 font-mono text-[10px] opacity-70">Dev</span>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Tab panel -->
    {#if activeTab === "overview"}
      <section class="grid gap-4 sm:grid-cols-4">
        {#each [{ label: "Total Games", val: "0" }, { label: "Total Wins", val: "0" }, { label: "Global XP", val: auth.user.globalXp.toLocaleString() }, { label: "Achievements", val: "0 / 12" }] as stat}
          <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-4">
            <div class="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">{stat.label}</div>
            <div class="mt-1 font-mono text-2xl font-bold tabular-nums">{stat.val}</div>
          </div>
        {/each}
      </section>
      <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-6 text-center">
        <p class="text-sm text-muted">
          Match history and cross-game XP breakdown will populate here once live matches finish (Phase 4).
        </p>
        <button
          type="button"
          class="mt-4 min-h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-4 text-sm font-bold hover:bg-accent hover:text-accent-ink"
          onclick={() => navigate("/games/monopoly")}
        >
          Go to Monopoly Lobby →
        </button>
      </div>
    {:else if activeTab === "monopoly"}
      <section class="grid gap-4 sm:grid-cols-3">
        {#each ["Wins / Played", "Win Rate / Streak", "Highest Net Worth", "Rent Collected", "Auctions Won", "Casino Jackpots"] as label}
          <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-4">
            <div class="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">{label}</div>
            <div class="mt-1 font-mono text-xl font-bold tabular-nums">—</div>
          </div>
        {/each}
      </section>
      <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-5 text-sm text-muted">
        12 Monopoly gameplay achievements and match history connect to D1 in Phase 4.
      </div>
    {:else}
      <div class="rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink">
        <h2 class="font-display text-2xl font-bold">
          {GAME_REGISTRY.find((g) => g.id === activeTab)?.name} — Still in Development
        </h2>
        <p class="mt-2 text-sm opacity-80">
          Stats, achievements, and XP earned in this game will automatically appear here and roll
          into your unified Global Gamermon Level once it launches.
        </p>
      </div>
    {/if}
  {/if}
</div>

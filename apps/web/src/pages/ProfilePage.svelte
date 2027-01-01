<script lang="ts">
  import { GAME_REGISTRY, type GameId } from "@gamermon/shared";
  import CustomSelect from "../components/CustomSelect.svelte";
  import { auth, logout, openAuthModal, startDiscordLogin } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";

  interface ProfileData {
    player: { id: string; handle: string; provider: "guest" | "discord"; avatarUrl: string | null; createdAtMs: number };
    globalXp: number;
    level: number;
    currentLevelXp: number;
    nextLevelXp: number;
    totalGamesPlayed: number;
    totalWins: number;
    gamesBreakdown: Array<{ gameId: GameId; name: string; xp: number; gamesPlayed: number; wins: number; currentStreak: number; bestStreak: number }>;
    monopoly: {
      gamesPlayed: number;
      wins: number;
      currentStreak: number;
      bestStreak: number;
      stats: {
        highestNetWorth: number;
        totalRentCollected: number;
        auctionsWon: number;
        buildingsBuilt: number;
        setBonusesEarned: number;
        mysteryCardsDrawn: number;
        casinoWins: number;
        casinoJackpots: number;
        rerollsUsed: number;
      };
      achievements: Array<{ id: string; name: string; description: string; bonusXp: number; unlockedAtMs: number | null }>;
    };
    recentMatches: Array<{ id: string; room_code: string; game_id: GameId; mode: string; ended_at_ms: number; placement: number; net_worth: number | null; xp_earned: number }>;
  }

  type ProfileTab = "overview" | GameId;
  let activeTab = $state<ProfileTab>("overview");
  let profile = $state<ProfileData | null>(null);
  let loading = $state(false);

  $effect(() => {
    const uid = auth.user?.id;
    if (!uid) {
      profile = null;
      return;
    }
    loading = true;
    void (async () => {
      try {
        const res = await fetch("/api/profile", { credentials: "same-origin" });
        if (res.ok) profile = (await res.json()) as ProfileData;
      } catch {
        // Ignore offline errors
      } finally {
        loading = false;
      }
    })();
  });

  const globalXp = $derived(profile?.globalXp ?? auth.user?.globalXp ?? 0);
  const level = $derived(profile?.level ?? auth.user?.level ?? 1);
  const currentLevelXp = $derived(profile?.currentLevelXp ?? 0);
  const nextLevelXp = $derived(profile?.nextLevelXp ?? 500);
  const progressPct = $derived(nextLevelXp > 0 ? Math.min(100, Math.round((currentLevelXp / nextLevelXp) * 100)) : 0);

  const unlockedCount = $derived(profile?.monopoly.achievements.filter((a) => a.unlockedAtMs !== null).length ?? 0);
  const m = $derived(profile?.monopoly);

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
        Sign in with a guest nickname or Discord to track your unified Global XP, level, per-game stats, and achievements across every Gamermon title.
      </p>
      <div class="mt-6">
        <button type="button" class="min-h-12 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper" onclick={() => openAuthModal()}>
          Pick Nickname / Sign in
        </button>
      </div>
    </section>
  {:else}
    <!-- Global Gamermon XP Header -->
    <section class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink sm:p-7">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-4">
          <div class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-accent font-display text-2xl font-bold text-accent-ink">
            {#if auth.user.avatarUrl}
              <img src={auth.user.avatarUrl} alt={auth.user.handle} class="h-full w-full object-cover" />
            {:else}
              {auth.user.handle.slice(0, 1).toUpperCase()}
            {/if}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="truncate font-display text-2xl font-bold sm:text-3xl">{auth.user.handle}</h1>
              <span class="rounded-[var(--radius-control)] border border-paper-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                {auth.user.provider === "discord" ? "Discord Linked" : "Guest"}
              </span>
            </div>
            <p class="mt-0.5 font-mono text-xs font-bold opacity-75">
              Global Level {level} · {globalXp.toLocaleString()} total XP
            </p>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          {#if auth.user.provider === "guest"}
            <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-3.5 text-xs font-bold text-white" onclick={startDiscordLogin}>
              Link Discord
            </button>
          {/if}
          <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-rule px-3.5 text-xs font-bold hover:border-paper-ink" onclick={() => logout()}>
            Sign out
          </button>
        </div>
      </div>

      <div class="mt-5 space-y-1.5">
        <div class="flex justify-between font-mono text-xs font-bold tabular-nums">
          <span>Level {level}</span>
          <span>{currentLevelXp.toLocaleString()} / {nextLevelXp.toLocaleString()} XP</span>
        </div>
        <div class="h-3 w-full overflow-hidden rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-rule/40">
          <div class="h-full bg-gain transition-all" style="width: {progressPct}%"></div>
        </div>
        {#if profile}
          <div class="flex flex-wrap gap-2 pt-1 font-mono text-[10px] font-bold opacity-75">
            {#each profile.gamesBreakdown as gb}
              <span>{gb.name}: {gb.xp.toLocaleString()} XP</span>
            {/each}
          </div>
        {/if}
      </div>
    </section>

    <!-- Mobile dropdown selector -->
    <div class="sm:hidden">
      <label class="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-widest text-muted" for="profile-game-select">
        View stats for
      </label>
      <CustomSelect
        id="profile-game-select"
        label="View stats for"
        variant="surface"
        fullWidth
        bind:value={activeTab}
        options={tabs.map((tab) => ({ value: tab.id, label: `${tab.label}${tab.inDev ? " (In Dev)" : ""}` }))}
      />
    </div>

    <!-- Desktop horizontal tabs -->
    <div class="hidden flex-wrap gap-2 border-b-2 border-line-strong pb-3 sm:flex" role="tablist">
      {#each tabs as tab}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold transition-colors {activeTab === tab.id ? 'border-line-strong bg-accent text-accent-ink' : 'border-line bg-surface text-foreground hover:border-line-strong'}"
          onclick={() => (activeTab = tab.id)}
        >
          {tab.label}
          {#if tab.inDev}<span class="ml-1 font-mono text-[10px] opacity-70">Dev</span>{/if}
        </button>
      {/each}
    </div>

    {#if loading && !profile}
      <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-8 text-center text-sm text-muted">
        Loading profile stats…
      </div>
    {:else if activeTab === "overview"}
      <section class="grid gap-4 sm:grid-cols-4">
        {#each [
          { label: "Total Games", val: String(profile?.totalGamesPlayed ?? 0) },
          { label: "Total Wins", val: String(profile?.totalWins ?? 0) },
          { label: "Global XP", val: globalXp.toLocaleString() },
          { label: "Achievements", val: `${unlockedCount} / 12` },
        ] as stat}
          <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-4">
            <div class="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">{stat.label}</div>
            <div class="mt-1 font-mono text-2xl font-bold tabular-nums">{stat.val}</div>
          </div>
        {/each}
      </section>

      {#if profile && profile.recentMatches.length > 0}
        <section class="space-y-2">
          <h2 class="font-display text-xl font-bold">Recent Matches</h2>
          <div class="space-y-2">
            {#each profile.recentMatches as match (match.id)}
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 border-line bg-surface px-4 py-3 text-sm">
                <div class="flex items-center gap-2">
                  <span class="rounded px-2 py-0.5 font-mono text-xs font-bold {match.placement === 1 ? 'bg-gain/20 text-gain' : 'bg-surface-2 text-muted'}">
                    #{match.placement}
                  </span>
                  <span class="font-bold uppercase">{match.game_id}</span>
                  <span class="font-mono text-xs text-muted">{match.mode} · #{match.room_code}</span>
                </div>
                <span class="font-mono text-xs font-bold text-gain tabular-nums">+{match.xp_earned} XP</span>
              </div>
            {/each}
          </div>
        </section>
      {:else}
        <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-6 text-center">
          <p class="text-sm text-muted">Finish a live Monopoly match to populate your history and Global XP!</p>
          <button type="button" class="mt-4 min-h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-4 text-sm font-bold hover:bg-accent hover:text-accent-ink" onclick={() => navigate("/games/monopoly")}>
            Go to Monopoly Lobby →
          </button>
        </div>
      {/if}
    {:else if activeTab === "monopoly"}
      <section class="grid gap-3 sm:grid-cols-3">
        {#each [
          { label: "Wins / Played", val: `${m?.wins ?? 0} / ${m?.gamesPlayed ?? 0}` },
          { label: "Streak (Best)", val: `${m?.currentStreak ?? 0} (${m?.bestStreak ?? 0})` },
          { label: "Highest Net Worth", val: `$${(m?.stats.highestNetWorth ?? 0).toLocaleString()}` },
          { label: "Rent Collected", val: `$${(m?.stats.totalRentCollected ?? 0).toLocaleString()}` },
          { label: "Auctions Won", val: String(m?.stats.auctionsWon ?? 0) },
          { label: "Buildings Built", val: String(m?.stats.buildingsBuilt ?? 0) },
          { label: "Set Bonuses", val: String(m?.stats.setBonusesEarned ?? 0) },
          { label: "Mystery Draws", val: String(m?.stats.mysteryCardsDrawn ?? 0) },
          { label: "Casino Wins / Jackpots", val: `${m?.stats.casinoWins ?? 0} / ${m?.stats.casinoJackpots ?? 0}` },
        ] as s}
          <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-4">
            <div class="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">{s.label}</div>
            <div class="mt-1 font-mono text-xl font-bold tabular-nums">{s.val}</div>
          </div>
        {/each}
      </section>

      {#if m}
        <section class="space-y-3">
          <h2 class="font-display text-xl font-bold">Achievements ({unlockedCount}/12)</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {#each m.achievements as ach (ach.id)}
              <div class="rounded-[var(--radius-card)] border-2 p-4 {ach.unlockedAtMs ? 'border-gain bg-paper text-paper-ink' : 'border-line bg-surface opacity-70'}">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-sm">{ach.name}</span>
                  <span class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold {ach.unlockedAtMs ? 'bg-gain text-white' : 'bg-surface-2 text-muted'}">
                    +{ach.bonusXp} XP
                  </span>
                </div>
                <p class="mt-1 text-xs opacity-80">{ach.description}</p>
              </div>
            {/each}
          </div>
        </section>
      {/if}
    {:else}
      <div class="rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink">
        <h2 class="font-display text-2xl font-bold">
          {GAME_REGISTRY.find((g) => g.id === activeTab)?.name} — Still in Development
        </h2>
        <p class="mt-2 text-sm opacity-80">
          Stats, achievements, and XP earned in this game will automatically appear here and roll into your unified Global Gamermon Level once it launches.
        </p>
      </div>
    {/if}
  {/if}
</div>

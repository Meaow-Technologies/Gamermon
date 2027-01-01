<script lang="ts">
  import { GAME_REGISTRY } from "@gamermon/shared";
  import BrandMark from "./BrandMark.svelte";
  import { auth, openAuthModal } from "../lib/auth.svelte.js";
  import { prefs, toggleTheme } from "../lib/preferences.svelte.js";
  import { navigate, router } from "../lib/router.svelte.js";

  let gamesMenuOpen = $state(false);
  let mobileMenuOpen = $state(false);

  function go(path: string): void {
    gamesMenuOpen = false;
    mobileMenuOpen = false;
    navigate(path);
  }

  function handleWindowClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target?.closest("[data-games-menu]")) {
      gamesMenuOpen = false;
    }
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      gamesMenuOpen = false;
      mobileMenuOpen = false;
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<header class="sticky top-0 z-40 h-16 border-b-2 border-line-strong bg-surface/95 backdrop-blur">
  <div class="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
    <!-- Brand -->
    <a
      href="/"
      class="flex items-center gap-2.5 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onclick={(e) => {
        e.preventDefault();
        go("/");
      }}
    >
      <BrandMark size={32} />
      <span class="font-display text-xl font-bold tracking-tight sm:text-2xl">Gamermon</span>
    </a>

    <!-- Desktop nav -->
    <nav class="hidden items-center gap-2 md:flex" aria-label="Main navigation">
      <div class="relative" data-games-menu>
        <button
          type="button"
          class="flex h-10 items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-line px-3 text-sm font-bold text-foreground transition-colors hover:border-line-strong hover:bg-surface-2"
          aria-expanded={gamesMenuOpen}
          aria-haspopup="menu"
          onclick={() => (gamesMenuOpen = !gamesMenuOpen)}
        >
          <span>Games</span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>

        {#if gamesMenuOpen}
          <div
            role="menu"
            class="retro-shadow absolute left-0 mt-2 w-72 rounded-[var(--radius-card)] border-2 border-line-strong bg-paper p-1.5 text-paper-ink shadow-xl"
          >
            {#each GAME_REGISTRY as game}
              <button
                type="button"
                role="menuitem"
                class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-2.5 text-left transition-colors hover:bg-paper-rule/45"
                onclick={() => go(`/games/${game.slug}`)}
              >
                <div>
                  <div class="text-sm font-bold leading-tight">{game.name}</div>
                  <div class="mt-0.5 text-xs opacity-75">{game.tagline}</div>
                </div>
                <span
                  class="shrink-0 rounded-[var(--radius-control)] border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase {game.status ===
                  'playable'
                    ? 'border-gain text-gain'
                    : 'border-paper-rule opacity-75'}"
                >
                  {game.status === "playable" ? "Play" : "Dev"}
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <a
        href="/leaderboard"
        class="flex h-10 items-center rounded-[var(--radius-control)] border-2 px-3 text-sm font-bold transition-colors {router.path ===
        '/leaderboard'
          ? 'border-line-strong bg-surface-2'
          : 'border-transparent hover:border-line hover:bg-surface-2'}"
        onclick={(e) => {
          e.preventDefault();
          go("/leaderboard");
        }}
      >
        Leaderboard
      </a>

      <a
        href="/friends"
        class="flex h-10 items-center rounded-[var(--radius-control)] border-2 px-3 text-sm font-bold transition-colors {router.path ===
        '/friends'
          ? 'border-line-strong bg-surface-2'
          : 'border-transparent hover:border-line hover:bg-surface-2'}"
        onclick={(e) => {
          e.preventDefault();
          go("/friends");
        }}
      >
        Friends
      </a>

      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] border-2 border-line text-foreground transition-colors hover:border-line-strong hover:bg-surface-2"
        aria-label="Toggle light or dark theme"
        title={prefs.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        onclick={toggleTheme}
      >
        {#if prefs.theme === "dark"}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        {:else}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
          </svg>
        {/if}
      </button>

      {#if auth.user}
        <a
          href="/profile"
          class="flex h-10 items-center gap-2 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-2.5 text-sm font-bold hover:bg-accent hover:text-accent-ink"
          onclick={(e) => {
            e.preventDefault();
            go("/profile");
          }}
        >
          {#if auth.user.avatarUrl}
            <img src={auth.user.avatarUrl} alt={auth.user.handle} class="h-6 w-6 shrink-0 rounded-[4px] border border-line-strong object-cover" />
          {/if}
          <span class="max-w-[8rem] truncate">{auth.user.handle}</span>
          <span class="rounded bg-foreground/15 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
            Lv {auth.user.level}
          </span>
        </a>
      {:else}
        <button
          type="button"
          class="h-10 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-4 text-sm font-bold text-accent-ink transition-opacity hover:opacity-90"
          onclick={() => openAuthModal()}
        >
          Play / Sign in
        </button>
      {/if}
    </nav>

    <!-- Mobile controls (44px touch targets) -->
    <div class="flex items-center gap-2 md:hidden">
      <button
        type="button"
        class="flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border-2 border-line text-foreground hover:border-line-strong"
        aria-label="Toggle light or dark theme"
        onclick={toggleTheme}
      >
        {#if prefs.theme === "dark"}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        {:else}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
          </svg>
        {/if}
      </button>

      <button
        type="button"
        class="flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 text-foreground"
        aria-label="Toggle menu"
        aria-expanded={mobileMenuOpen}
        onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
      >
        {#if mobileMenuOpen}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        {:else}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" />
          </svg>
        {/if}
      </button>
    </div>
  </div>

  <!-- Mobile slide-down drawer -->
  {#if mobileMenuOpen}
    <div class="border-b-2 border-line-strong bg-surface px-4 pb-5 pt-3 shadow-xl md:hidden">
      <div class="mb-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
        Games
      </div>
      <div class="grid gap-2">
        {#each GAME_REGISTRY as game}
          <button
            type="button"
            class="flex min-h-12 w-full items-center justify-between rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-3.5 py-2.5 text-left font-bold"
            onclick={() => go(`/games/${game.slug}`)}
          >
            <span>{game.name}</span>
            <span
              class="rounded-[var(--radius-control)] border px-2 py-0.5 font-mono text-[10px] font-bold uppercase {game.status ===
              'playable'
                ? 'border-gain text-gain'
                : 'border-line-strong text-muted'}"
            >
              {game.status === "playable" ? "Play" : "In Dev"}
            </span>
          </button>
        {/each}
      </div>

      <div class="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-2 text-xs font-bold"
          onclick={() => go("/leaderboard")}
        >
          Ranks
        </button>
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-line bg-surface-2 px-2 text-xs font-bold"
          onclick={() => go("/friends")}
        >
          Friends
        </button>
        {#if auth.user}
          <button
            type="button"
            class="flex min-h-11 items-center justify-center gap-1.5 truncate rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-2 text-xs font-bold text-accent-ink"
            onclick={() => go("/profile")}
          >
            {#if auth.user.avatarUrl}
              <img src={auth.user.avatarUrl} alt={auth.user.handle} class="h-5 w-5 shrink-0 rounded-[3px] border border-black/25 object-cover" />
            {/if}
            <span class="truncate">{auth.user.handle}</span>
          </button>
        {:else}
          <button
            type="button"
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-2 text-xs font-bold text-accent-ink"
            onclick={() => {
              mobileMenuOpen = false;
              openAuthModal();
            }}
          >
            Sign in
          </button>
        {/if}
      </div>
    </div>
  {/if}
</header>

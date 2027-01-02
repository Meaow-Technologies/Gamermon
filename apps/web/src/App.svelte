<script lang="ts">
  import { getGameBySlug } from "@gamermon/shared";
  import AuthModal from "./components/AuthModal.svelte";
  import FriendRequestToast from "./components/FriendRequestToast.svelte";
  import Navbar from "./components/Navbar.svelte";
  import ReturnToRoomBar from "./components/ReturnToRoomBar.svelte";
  import { loadSession, openAuthModal } from "./lib/auth.svelte.js";
  import { applyPreferences } from "./lib/preferences.svelte.js";
  import { initRouter, router } from "./lib/router.svelte.js";
  import HomePage from "./pages/HomePage.svelte";
  import InDevPage from "./pages/InDevPage.svelte";
  import NotFoundPage from "./pages/NotFoundPage.svelte";

  // Lazy-load heavier secondary routes so "/" downloads only a tiny initial bundle on mobile!
  // Tiny placeholder pages (InDevPage, NotFoundPage) are bundled statically so they never blank out.
  const loadRoomPage = () => import("./pages/RoomPage.svelte");
  const loadMonopolyLobbyPage = () => import("./pages/MonopolyLobbyPage.svelte");
  const loadLeaderboardPage = () => import("./pages/LeaderboardPage.svelte");
  const loadFriendsPage = () => import("./pages/FriendsPage.svelte");
  const loadProfilePage = () => import("./pages/ProfilePage.svelte");
  const loadInfoPage = () => import("./pages/InfoPage.svelte");
  const loadDevSandboxPage = () => import("./pages/DevSandboxPage.svelte");

  $effect(() => {
    applyPreferences();
  });

  $effect(() => {
    const cleanup = initRouter();
    const authError = new URLSearchParams(window.location.search).get("authError");
    if (authError) {
      openAuthModal(`Sign-in could not be completed (${authError.replace(/_/g, " ")}). Please try again or continue as Guest.`);
      window.history.replaceState({}, "", window.location.pathname);
    }
    void loadSession();
    return cleanup;
  });

  const matchedGameSlug = $derived.by(() => {
    const match = router.path.match(/^\/games\/([^/]+)\/?$/);
    return match ? match[1] : null;
  });

  const matchedGame = $derived(matchedGameSlug ? getGameBySlug(matchedGameSlug) : undefined);

  const playRoomCode = $derived.by(() => {
    const match = router.path.match(/^\/games\/monopoly\/play\/([A-Za-z0-9]{6})\/?$/);
    return match ? match[1]!.toUpperCase() : null;
  });
</script>

<div class="flex flex-col bg-canvas text-foreground {playRoomCode ? 'h-dvh overflow-hidden' : 'min-h-dvh'}">
  {#if !playRoomCode}
    <Navbar />
  {/if}

  <main class={playRoomCode ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "flex-1"}>
    {#snippet chunkLoadError(label: string)}
      <div class="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md items-center px-4 py-12 text-center">
        <div class="retro-shadow w-full space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink">
          <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-loss">Load Error</div>
          <p class="text-sm font-semibold">Failed to load {label}. A newer version may have just been deployed.</p>
          <button
            type="button"
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper"
            onclick={() => window.location.reload()}
          >
            Reload Page
          </button>
        </div>
      </div>
    {/snippet}

    {#if router.path === "/"}
      <HomePage />
    {:else if playRoomCode}
      {#await loadRoomPage() then mod}
        <mod.default code={playRoomCode} />
      {:catch}
        {@render chunkLoadError("room")}
      {/await}
    {:else if router.path === "/games/monopoly"}
      {#await loadMonopolyLobbyPage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("Monopoly lobby")}
      {/await}
    {:else if matchedGame && matchedGame.status === "in_development"}
      <InDevPage game={matchedGame} />
    {:else if router.path === "/leaderboard"}
      {#await loadLeaderboardPage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("leaderboard")}
      {/await}
    {:else if router.path === "/friends"}
      {#await loadFriendsPage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("friends")}
      {/await}
    {:else if router.path === "/profile"}
      {#await loadProfilePage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("profile")}
      {/await}
    {:else if router.path === "/info"}
      {#await loadInfoPage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("info page")}
      {/await}
    {:else if router.path === "/dev"}
      {#await loadDevSandboxPage() then mod}
        <mod.default />
      {:catch}
        {@render chunkLoadError("dev tools")}
      {/await}
    {:else}
      <NotFoundPage />
    {/if}
  </main>

  {#if !playRoomCode}
    <footer class="border-t border-line px-4 py-6 text-center text-xs text-muted sm:px-6">
      <div class="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 sm:flex-row">
        <span>
          <a
            href="https://github.com/Meaow-Technologies/Gamermon"
            target="_blank"
            rel="noopener noreferrer"
            class="font-bold text-foreground underline-offset-2 hover:underline"
          >Gamermon</a> — Open source by Meaow Technologies (MIT)
        </span>
        <span class="opacity-80">Independent project · Open source</span>
      </div>
    </footer>
  {/if}

  <AuthModal />
  <FriendRequestToast />
  <ReturnToRoomBar />
</div>

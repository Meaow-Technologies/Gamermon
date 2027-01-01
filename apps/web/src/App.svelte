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

  // Lazy-load secondary routes so "/" downloads only a tiny initial bundle on mobile!
  const loadRoomPage = () => import("./pages/RoomPage.svelte");
  const loadMonopolyLobbyPage = () => import("./pages/MonopolyLobbyPage.svelte");
  const loadInDevPage = () => import("./pages/InDevPage.svelte");
  const loadLeaderboardPage = () => import("./pages/LeaderboardPage.svelte");
  const loadFriendsPage = () => import("./pages/FriendsPage.svelte");
  const loadProfilePage = () => import("./pages/ProfilePage.svelte");
  const loadInfoPage = () => import("./pages/InfoPage.svelte");
  const loadDevSandboxPage = () => import("./pages/DevSandboxPage.svelte");
  const loadNotFoundPage = () => import("./pages/NotFoundPage.svelte");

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

<div class="flex min-h-screen flex-col bg-canvas text-foreground">
  {#if !playRoomCode}
    <Navbar />
  {/if}

  <main class="flex-1">
    {#if router.path === "/"}
      <HomePage />
    {:else if playRoomCode}
      {#await loadRoomPage() then mod}
        <mod.default code={playRoomCode} />
      {:catch}
        <div class="p-10 text-center text-sm text-loss">Failed to load room. Please refresh.</div>
      {/await}
    {:else if router.path === "/games/monopoly"}
      {#await loadMonopolyLobbyPage() then mod}
        <mod.default />
      {/await}
    {:else if matchedGame && matchedGame.status === "in_development"}
      {#await loadInDevPage() then mod}
        <mod.default game={matchedGame} />
      {/await}
    {:else if router.path === "/leaderboard"}
      {#await loadLeaderboardPage() then mod}
        <mod.default />
      {/await}
    {:else if router.path === "/friends"}
      {#await loadFriendsPage() then mod}
        <mod.default />
      {/await}
    {:else if router.path === "/profile"}
      {#await loadProfilePage() then mod}
        <mod.default />
      {/await}
    {:else if router.path === "/info"}
      {#await loadInfoPage() then mod}
        <mod.default />
      {/await}
    {:else if router.path === "/dev"}
      {#await loadDevSandboxPage() then mod}
        <mod.default />
      {/await}
    {:else}
      {#await loadNotFoundPage() then mod}
        <mod.default />
      {/await}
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

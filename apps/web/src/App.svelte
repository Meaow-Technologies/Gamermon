<script lang="ts">
  import { getGameBySlug } from "@gamermon/shared";
  import AuthModal from "./components/AuthModal.svelte";
  import FriendRequestToast from "./components/FriendRequestToast.svelte";
  import Navbar from "./components/Navbar.svelte";
  import { loadSession, openAuthModal } from "./lib/auth.svelte.js";
  import { applyPreferences } from "./lib/preferences.svelte.js";
  import { initRouter, router } from "./lib/router.svelte.js";
  import DevSandboxPage from "./pages/DevSandboxPage.svelte";
  import FriendsPage from "./pages/FriendsPage.svelte";
  import HomePage from "./pages/HomePage.svelte";
  import InDevPage from "./pages/InDevPage.svelte";
  import InfoPage from "./pages/InfoPage.svelte";
  import LeaderboardPage from "./pages/LeaderboardPage.svelte";
  import MonopolyLobbyPage from "./pages/MonopolyLobbyPage.svelte";
  import NotFoundPage from "./pages/NotFoundPage.svelte";
  import ProfilePage from "./pages/ProfilePage.svelte";
  import RoomPage from "./pages/RoomPage.svelte";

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
      <RoomPage code={playRoomCode} />
    {:else if router.path === "/games/monopoly"}
      <MonopolyLobbyPage />
    {:else if matchedGame && matchedGame.status === "in_development"}
      <InDevPage game={matchedGame} />
    {:else if router.path === "/leaderboard"}
      <LeaderboardPage />
    {:else if router.path === "/friends"}
      <FriendsPage />
    {:else if router.path === "/profile"}
      <ProfilePage />
    {:else if router.path === "/info"}
      <InfoPage />
    {:else if router.path === "/dev"}
      <DevSandboxPage />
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
</div>

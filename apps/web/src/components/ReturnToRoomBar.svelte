<script lang="ts">
  import { activeRoom, clearActiveRoom } from "../lib/activeRoom.svelte.js";
  import { auth } from "../lib/auth.svelte.js";
  import { navigate, router } from "../lib/router.svelte.js";

  const currentRoomCode = $derived.by(() => {
    const match = router.path.match(/^\/games\/monopoly\/play\/([A-Za-z0-9]{6})\/?$/);
    return match ? match[1]!.toUpperCase() : null;
  });

  const visibleRoom = $derived(
    auth.user && activeRoom.current && activeRoom.current.code !== currentRoomCode
      ? activeRoom.current
      : null,
  );
</script>

{#if visibleRoom}
  <div
    class="gm-return-slide fixed bottom-4 left-3 z-[60] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper px-3 py-2 text-paper-ink shadow-xl sm:bottom-5 sm:left-4"
    role="status"
    aria-live="polite"
  >
    <span
      class="h-2.5 w-2.5 shrink-0 rounded-full {visibleRoom.status === 'playing' ? 'bg-gain animate-pulse' : 'bg-amber-400'}"
      aria-hidden="true"
    ></span>
    <button
      type="button"
      class="flex min-w-0 items-center gap-2 text-left text-xs font-extrabold hover:underline"
      onclick={() => navigate(`/games/monopoly/play/${visibleRoom.code}`)}
    >
      <span>{visibleRoom.status === "playing" ? "Return to Game" : "Return to Room"}</span>
      <span class="rounded border border-paper-ink/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-black tracking-wider">
        #{visibleRoom.code}
      </span>
    </button>
    <button
      type="button"
      aria-label="Dismiss return bar"
      title="Dismiss"
      class="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-paper-rule text-[11px] font-bold hover:border-paper-ink hover:bg-paper-rule/30"
      onclick={clearActiveRoom}
    >
      ✕
    </button>
  </div>
{/if}

<style>
  @keyframes gmReturnSlideIn {
    from {
      opacity: 0;
      transform: translate3d(-110%, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }
  .gm-return-slide {
    animation: gmReturnSlideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
</style>

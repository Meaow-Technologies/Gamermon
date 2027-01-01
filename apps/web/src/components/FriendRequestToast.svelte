<script lang="ts">
  import { auth } from "../lib/auth.svelte.js";

  interface IncomingFriendRequest {
    id: string;
    handle: string;
    avatarUrl: string | null;
    level?: number;
  }

  const STORAGE_KEY_PREFIX = "gamermon_ignored_friend_reqs_";

  function storageKeyFor(userId: string | undefined): string | null {
    return userId ? `${STORAGE_KEY_PREFIX}${userId}` : null;
  }

  function loadIgnored(userId: string | undefined): string[] {
    const key = storageKeyFor(userId);
    if (!key) return [];
    try {
      const raw = sessionStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }

  function saveIgnored(userId: string | undefined, ids: string[]): void {
    const key = storageKeyFor(userId);
    if (!key) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(ids));
    } catch {
      // Ignore storage restrictions
    }
  }

  let incoming = $state<IncomingFriendRequest[]>([]);
  let ignoredIds = $state<string[]>([]);
  let busyId = $state<string | null>(null);
  let feedback = $state<string | null>(null);
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  const visibleRequests = $derived(
    incoming.filter((r) => !ignoredIds.includes(r.id)).slice(0, 2),
  );

  async function fetchIncoming(): Promise<void> {
    if (!auth.user || auth.user.provider !== "discord") {
      incoming = [];
      return;
    }
    try {
      const res = await fetch("/api/friends", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        requiresAccount?: boolean;
        incoming?: IncomingFriendRequest[];
      };
      if (data.requiresAccount) {
        incoming = [];
        return;
      }
      incoming = data.incoming ?? [];
    } catch {
      // Ignore offline/network blip
    }
  }

  $effect(() => {
    const uid = auth.user?.id;
    const isDiscord = Boolean(auth.loaded && auth.user?.provider === "discord");
    ignoredIds = isDiscord ? loadIgnored(uid) : [];
    if (!isDiscord) {
      incoming = [];
      return;
    }
    void fetchIncoming();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void fetchIncoming();
    }, 10_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchIncoming();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      if (feedbackTimer) {
        clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
    };
  });

  function ignoreRequest(userId: string): void {
    if (!ignoredIds.includes(userId)) {
      ignoredIds = [...ignoredIds, userId];
      saveIgnored(auth.user?.id, ignoredIds);
    }
  }

  async function respond(req: IncomingFriendRequest, accept: boolean): Promise<void> {
    if (busyId) return;
    busyId = req.id;
    feedback = null;
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    try {
      const res = await fetch("/api/friends/respond", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: req.id, accept }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => null)) as { error?: string } | null;
        feedback = d?.error ?? "Action failed.";
        return;
      }
      incoming = incoming.filter((r) => r.id !== req.id);
      feedback = accept ? `You and ${req.handle} are now friends!` : null;
      if (feedback) {
        feedbackTimer = setTimeout(() => {
          feedback = null;
          feedbackTimer = null;
        }, 2800);
      }
    } catch {
      feedback = "Network error.";
    } finally {
      busyId = null;
    }
  }
</script>

{#if visibleRequests.length > 0 || feedback}
  <div class="pointer-events-none fixed right-3 top-14 z-[80] flex w-[18.5rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2 sm:right-4 sm:top-16">
    {#if feedback}
      <div class="pointer-events-auto rounded-[var(--radius-control)] border-2 border-gain bg-paper px-3.5 py-2 text-xs font-bold text-gain shadow-xl">
        {feedback}
      </div>
    {/if}

    {#each visibleRequests as req (req.id)}
      <div
        class="gm-toast-slide-in pointer-events-auto retro-shadow flex flex-col gap-2.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-3 text-paper-ink"
        role="status"
        aria-live="polite"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#5865F2] bg-white text-sm font-black text-[#5865F2]">
              {#if req.avatarUrl}
                <img src={req.avatarUrl} alt={req.handle} class="h-full w-full object-cover" />
              {:else}
                {req.handle.slice(0, 1).toUpperCase()}
              {/if}
            </span>
            <div class="min-w-0">
              <div class="font-mono text-[9.5px] font-extrabold uppercase tracking-wider text-[#5865F2]">
                Friend Request
              </div>
              <div class="truncate text-sm font-extrabold leading-tight">{req.handle}</div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Ignore friend request"
            title="Ignore"
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-paper-rule text-xs font-bold hover:border-paper-ink hover:bg-paper-rule/30"
            onclick={() => ignoreRequest(req.id)}
          >
            ✕
          </button>
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busyId === req.id}
            class="min-h-8 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white disabled:opacity-50"
            onclick={() => respond(req, true)}
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busyId === req.id}
            class="min-h-8 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white text-xs font-bold text-loss hover:border-loss disabled:opacity-50"
            onclick={() => respond(req, false)}
          >
            Decline
          </button>
        </div>
      </div>
    {/each}
  </div>
{/if}

<style>
  @keyframes gmToastSlideIn {
    from {
      opacity: 0;
      transform: translate3d(110%, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }
  .gm-toast-slide-in {
    animation: gmToastSlideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    will-change: transform, opacity;
  }
</style>

<script lang="ts">
  import { auth, openAuthModal, startDiscordLogin } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";

  interface FriendUser {
    id: string;
    handle: string;
    avatarUrl: string | null;
    provider: "guest" | "discord";
    sinceMs?: number;
  }

  interface SearchResult extends FriendUser {
    relation: "none" | "friend" | "incoming" | "outgoing";
  }

  interface RoomInvite {
    id: string;
    roomCode: string;
    fromPlayerId: string;
    fromHandle: string;
    fromAvatarUrl: string | null;
    createdAtMs: number;
  }

  let loading = $state(true);
  let requiresAccount = $state(false);
  let friends = $state<FriendUser[]>([]);
  let incoming = $state<FriendUser[]>([]);
  let outgoing = $state<FriendUser[]>([]);
  let invites = $state<RoomInvite[]>([]);
  let errorMsg = $state<string | null>(null);
  let statusMsg = $state<string | null>(null);

  let searchQuery = $state("");
  let searching = $state(false);
  let searchResults = $state<SearchResult[]>([]);

  async function loadFriends(): Promise<void> {
    if (!auth.user) {
      loading = false;
      return;
    }
    loading = true;
    errorMsg = null;
    try {
      const res = await fetch("/api/friends");
      if (!res.ok) {
        errorMsg = "Could not load friends right now.";
        return;
      }
      const data = (await res.json()) as {
        requiresAccount?: boolean;
        friends: FriendUser[];
        incoming: FriendUser[];
        outgoing: FriendUser[];
        invites: RoomInvite[];
      };
      requiresAccount = Boolean(data.requiresAccount);
      friends = data.friends ?? [];
      incoming = data.incoming ?? [];
      outgoing = data.outgoing ?? [];
      invites = data.invites ?? [];
    } catch {
      errorMsg = "Network error loading friends.";
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void auth.user?.id;
    if (auth.loaded) void loadFriends();
  });

  async function runSearch(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    searching = true;
    errorMsg = null;
    try {
      const res = await fetch(`/api/friends/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as { results?: SearchResult[]; error?: string };
      if (!res.ok) {
        errorMsg = data.error ?? "Search failed.";
        return;
      }
      searchResults = data.results ?? [];
    } catch {
      errorMsg = "Network error while searching.";
    } finally {
      searching = false;
    }
  }

  async function sendRequest(targetId: string): Promise<void> {
    errorMsg = null;
    statusMsg = null;
    const res = await fetch("/api/friends/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetId }),
    });
    const data = (await res.json()) as { ok?: boolean; status?: string; error?: string };
    if (!res.ok) {
      errorMsg = data.error ?? "Could not send request.";
      return;
    }
    statusMsg = data.status === "accepted" ? "You're now friends!" : "Friend request sent.";
    searchResults = searchResults.map((r) =>
      r.id === targetId ? { ...r, relation: data.status === "accepted" ? "friend" : "outgoing" } : r,
    );
    await loadFriends();
  }

  async function respond(userId: string, accept: boolean): Promise<void> {
    errorMsg = null;
    const res = await fetch("/api/friends/respond", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId, accept }),
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      errorMsg = d.error ?? "Action failed.";
      return;
    }
    await loadFriends();
  }

  async function removeUser(userId: string): Promise<void> {
    await fetch(`/api/friends/${encodeURIComponent(userId)}`, { method: "DELETE" });
    await loadFriends();
  }

  async function dismissInvite(id: string): Promise<void> {
    await fetch(`/api/friends/invites/${encodeURIComponent(id)}`, { method: "DELETE" });
    invites = invites.filter((i) => i.id !== id);
  }
</script>

<div class="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <header class="border-b-2 border-line-strong pb-4">
    <div class="font-mono text-xs font-bold uppercase tracking-widest text-muted">Social</div>
    <h1 class="mt-1 font-display text-3xl font-bold sm:text-4xl">Friends</h1>
    <p class="mt-1 text-sm text-muted">
      Add friends with Discord accounts and send 1-click invites straight into any Monopoly room.
    </p>
  </header>

  {#if errorMsg}
    <div class="rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 px-4 py-2.5 text-sm font-bold text-loss">
      {errorMsg}
    </div>
  {/if}
  {#if statusMsg}
    <div class="rounded-[var(--radius-control)] border-2 border-gain bg-gain/10 px-4 py-2.5 text-sm font-bold text-gain">
      {statusMsg}
    </div>
  {/if}

  {#if !auth.user}
    <div class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-8 text-center text-paper-ink">
      <h2 class="font-display text-2xl font-bold">Sign in to manage friends</h2>
      <p class="mx-auto mt-2 max-w-md text-sm opacity-80">
        Connect your Discord account to add friends, receive room invites, and save your cross-game progress.
      </p>
      <div class="mt-5 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-5 text-sm font-bold text-white hover:opacity-90"
          onclick={startDiscordLogin}
        >
          Connect Discord
        </button>
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-5 text-sm font-bold"
          onclick={() => openAuthModal()}
        >
          Sign in / Guest
        </button>
      </div>
    </div>
  {:else if loading}
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-8 text-center text-sm text-muted">
      Loading friends…
    </div>
  {:else if requiresAccount}
    <div class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-8 text-center text-paper-ink">
      <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-accent">Account Required</div>
      <h2 class="mt-1 font-display text-2xl font-bold">Friends are for Discord accounts</h2>
      <p class="mx-auto mt-2 max-w-md text-sm opacity-80">
        You're playing as guest <strong>{auth.user.handle}</strong>. Connect Discord to add friends, accept requests, and send room invites.
      </p>
      <button
        type="button"
        class="mt-5 min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-6 text-sm font-bold text-white hover:opacity-90"
        onclick={startDiscordLogin}
      >
        Connect Discord
      </button>
    </div>
  {:else}
    <!-- Active Room Invites -->
    {#if invites.length > 0}
      <section class="space-y-2.5 rounded-[var(--radius-card)] border-2 border-accent bg-accent/10 p-4">
        <div class="font-mono text-[11px] font-extrabold uppercase tracking-widest text-accent">
          Room Invites ({invites.length})
        </div>
        <div class="space-y-2">
          {#each invites as inv (inv.id)}
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3.5 py-2.5">
              <div class="flex items-center gap-2.5 text-sm">
                <span class="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface-2 font-mono text-[10px] font-black">
                  {#if inv.fromAvatarUrl}
                    <img src={inv.fromAvatarUrl} alt={inv.fromHandle} class="h-full w-full object-cover" />
                  {:else}
                    {inv.fromHandle.slice(0, 1).toUpperCase()}
                  {/if}
                </span>
                <span>
                  <strong>{inv.fromHandle}</strong> invited you to room
                  <span class="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs font-bold">#{inv.roomCode}</span>
                </span>
              </div>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="min-h-9 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-3.5 text-xs font-bold text-white"
                  onclick={() => {
                    void dismissInvite(inv.id);
                    navigate(`/games/monopoly/play/${inv.roomCode}`);
                  }}
                >
                  Join →
                </button>
                <button
                  type="button"
                  class="min-h-9 rounded-[var(--radius-control)] border border-line-strong px-3 text-xs font-bold text-muted hover:text-foreground"
                  onclick={() => dismissInvite(inv.id)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    <!-- Search Players -->
    <section class="retro-shadow space-y-3 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <h2 class="font-display text-xl font-bold">Add Friend</h2>
      <form class="flex gap-2" onsubmit={runSearch}>
        <input
          type="text"
          maxlength="24"
          placeholder="Search by handle…"
          bind:value={searchQuery}
          class="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-sm"
        />
        <button
          type="submit"
          disabled={searching || searchQuery.trim().length < 2}
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-sm font-bold text-paper disabled:opacity-40"
        >
          {searching ? "…" : "Search"}
        </button>
      </form>
      {#if searchResults.length > 0}
        <div class="space-y-2 pt-1">
          {#each searchResults as p (p.id)}
            <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/80 px-3.5 py-2">
              <div class="flex min-w-0 items-center gap-2.5">
                <span class="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-paper-ink/25 bg-paper font-mono text-[10px] font-black">
                  {#if p.avatarUrl}
                    <img src={p.avatarUrl} alt={p.handle} class="h-full w-full object-cover" />
                  {:else}
                    {p.handle.slice(0, 1).toUpperCase()}
                  {/if}
                </span>
                <span class="truncate text-sm font-bold">{p.handle}</span>
              </div>
              {#if p.relation === "friend"}
                <span class="font-mono text-xs font-bold text-gain">Friends</span>
              {:else if p.relation === "outgoing"}
                <span class="font-mono text-xs font-bold opacity-60">Requested</span>
              {:else if p.relation === "incoming"}
                <button
                  type="button"
                  class="min-h-8 rounded border-2 border-paper-ink bg-gain px-3 text-xs font-bold text-white"
                  onclick={() => respond(p.id, true)}
                >
                  Accept
                </button>
              {:else}
                <button
                  type="button"
                  class="min-h-8 rounded border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper"
                  onclick={() => sendRequest(p.id)}
                >
                  + Add
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <div class="grid gap-5 md:grid-cols-2">
      <!-- Incoming Requests -->
      <section class="space-y-3 rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-4">
        <h2 class="font-display text-lg font-bold">Incoming Requests ({incoming.length})</h2>
        {#if incoming.length === 0}
          <p class="text-xs text-muted">No pending requests.</p>
        {:else}
          <div class="space-y-2">
            {#each incoming as p (p.id)}
              <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface font-mono text-[10px] font-black">
                    {#if p.avatarUrl}
                      <img src={p.avatarUrl} alt={p.handle} class="h-full w-full object-cover" />
                    {:else}
                      {p.handle.slice(0, 1).toUpperCase()}
                    {/if}
                  </span>
                  <span class="truncate text-sm font-bold">{p.handle}</span>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" class="min-h-8 rounded border border-paper-ink bg-gain px-2.5 text-xs font-bold text-white" onclick={() => respond(p.id, true)}>Accept</button>
                  <button type="button" class="min-h-8 rounded border border-line-strong px-2.5 text-xs font-bold text-muted" onclick={() => respond(p.id, false)}>Decline</button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </section>

      <!-- Outgoing Requests -->
      <section class="space-y-3 rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-4">
        <h2 class="font-display text-lg font-bold">Sent Requests ({outgoing.length})</h2>
        {#if outgoing.length === 0}
          <p class="text-xs text-muted">No outgoing requests.</p>
        {:else}
          <div class="space-y-2">
            {#each outgoing as p (p.id)}
              <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface font-mono text-[10px] font-black">
                    {#if p.avatarUrl}
                      <img src={p.avatarUrl} alt={p.handle} class="h-full w-full object-cover" />
                    {:else}
                      {p.handle.slice(0, 1).toUpperCase()}
                    {/if}
                  </span>
                  <span class="truncate text-sm font-bold">{p.handle}</span>
                </div>
                <button type="button" class="min-h-8 rounded border border-loss/60 px-2.5 text-xs font-bold text-loss" onclick={() => removeUser(p.id)}>Cancel</button>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    </div>

    <!-- Accepted Friends -->
    <section class="space-y-3 rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-4">
      <h2 class="font-display text-xl font-bold">Your Friends ({friends.length})</h2>
      {#if friends.length === 0}
        <p class="text-sm text-muted">You haven't added any friends yet. Search by handle above!</p>
      {:else}
        <div class="space-y-2">
          {#each friends as f (f.id)}
            <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3.5 py-2.5">
              <div class="flex min-w-0 items-center gap-2.5">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface font-mono text-xs font-black">
                  {#if f.avatarUrl}
                    <img src={f.avatarUrl} alt={f.handle} class="h-full w-full object-cover" />
                  {:else}
                    {f.handle.slice(0, 1).toUpperCase()}
                  {/if}
                </span>
                <span class="truncate text-sm font-bold">{f.handle}</span>
              </div>
              <button
                type="button"
                class="min-h-8 rounded border border-loss/60 px-3 text-xs font-bold text-loss hover:bg-loss/10"
                onclick={() => removeUser(f.id)}
              >
                Remove
              </button>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</div>

<script lang="ts">
  interface PlayerPreview {
    id: string;
    handle: string;
    provider: "guest" | "discord";
    avatarUrl: string | null;
    globalXp: number;
    level: number;
    monopolyPlayed: number;
    monopolyWins: number;
    relation: "self" | "none" | "friend" | "incoming" | "outgoing" | "unavailable";
  }

  let {
    playerId,
    role = "Player",
    color = "#6366f1",
    glyph = "?",
    onClose,
  }: {
    playerId: string;
    role?: string;
    color?: string;
    glyph?: string;
    onClose: () => void;
  } = $props();

  let loading = $state(true);
  let error = $state<string | null>(null);
  let data = $state<PlayerPreview | null>(null);
  let busy = $state(false);

  $effect(() => {
    const id = playerId;
    let cancelled = false;
    loading = true;
    error = null;
    data = null;
    fetch(`/api/players/${encodeURIComponent(id)}/preview`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          error = "Could not load player profile.";
          return;
        }
        data = (await res.json()) as PlayerPreview;
      })
      .catch(() => {
        if (!cancelled) error = "Network error loading profile.";
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });
    return () => {
      cancelled = true;
    };
  });

  async function handleFriendAction(): Promise<void> {
    if (!data || busy) return;
    busy = true;
    error = null;
    try {
      if (data.relation === "incoming") {
        const res = await fetch("/api/friends/respond", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: data.id, accept: true }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => null)) as { error?: string } | null;
          error = d?.error ?? "Could not accept request.";
          return;
        }
        data = { ...data, relation: "friend" };
      } else if (data.relation === "none") {
        const res = await fetch("/api/friends/request", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ targetId: data.id }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => null)) as { error?: string } | null;
          error = d?.error ?? "Could not send request.";
          return;
        }
        const d = (await res.json().catch(() => ({}))) as { status?: string };
        data = { ...data, relation: d.status === "accepted" ? "friend" : "outgoing" };
      }
    } catch {
      error = "Network error.";
    } finally {
      busy = false;
    }
  }
</script>

<div
  class="gm-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) onClose();
  }}
>
  <div class="gm-card-enter retro-shadow w-full max-w-xs space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
    <div class="flex items-center justify-between border-b border-paper-rule pb-2">
      <span class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest opacity-65">
        Player Profile
      </span>
      <button
        type="button"
        class="flex h-7 w-7 items-center justify-center rounded border border-paper-rule text-xs font-bold hover:border-paper-ink"
        onclick={onClose}
      >
        ✕
      </button>
    </div>

    {#if loading}
      <p class="py-6 text-center text-xs opacity-70">Loading profile…</p>
    {:else if error && !data}
      <div class="rounded border border-loss bg-loss/10 px-3 py-2 text-center text-xs font-bold text-loss">
        {error}
      </div>
    {:else if data}
      <div class="flex items-center gap-3.5">
        <div
          class="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border-2 text-2xl font-black shadow-sm"
          style="border-color: {color}; background: color-mix(in srgb, {color} 20%, white); color: {color};"
        >
          {#if data.avatarUrl}
            <img src={data.avatarUrl} alt={data.handle} class="h-full w-full object-cover" />
          {:else}
            {glyph}
          {/if}
        </div>
        <div class="min-w-0">
          <h3 class="truncate font-display text-xl font-bold leading-tight">{data.handle}</h3>
          <div class="mt-1 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold uppercase">
            <span class="rounded border border-paper-ink/40 bg-white px-1.5 py-0.5">{role}</span>
            <span
              class="rounded px-1.5 py-0.5 {data.provider === 'discord'
                ? 'bg-[#5865F2] text-white'
                : 'border border-paper-rule bg-white/70 opacity-75'}"
            >
              {data.provider === "discord" ? "Discord" : "Guest"}
            </span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/70 p-2.5 text-center font-mono tabular-nums">
        <div>
          <div class="text-[9.5px] font-bold uppercase opacity-60">Level</div>
          <div class="text-base font-extrabold">{data.level}</div>
        </div>
        <div>
          <div class="text-[9.5px] font-bold uppercase opacity-60">Global XP</div>
          <div class="text-base font-extrabold">{data.globalXp.toLocaleString()}</div>
        </div>
        <div>
          <div class="text-[9.5px] font-bold uppercase opacity-60">Wins</div>
          <div class="text-base font-extrabold">{data.monopolyWins}/{data.monopolyPlayed}</div>
        </div>
      </div>

      {#if error}
        <div class="rounded border border-loss bg-loss/10 px-2.5 py-1.5 text-center text-xs font-bold text-loss">
          {error}
        </div>
      {/if}

      <div class="pt-0.5">
        {#if data.relation === "self"}
          <div class="rounded border border-paper-rule bg-white/60 py-2 text-center font-mono text-[11px] font-bold uppercase opacity-70">
            That's you
          </div>
        {:else if data.relation === "friend"}
          <div class="rounded border-2 border-gain/70 bg-gain/10 py-2 text-center text-xs font-bold text-gain">
            Already Friends ✓
          </div>
        {:else if data.relation === "outgoing"}
          <div class="rounded border border-paper-rule bg-white/75 py-2 text-center text-xs font-bold opacity-75">
            Friend Request Sent ✓
          </div>
        {:else if data.relation === "incoming"}
          <button
            type="button"
            disabled={busy}
            class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain text-xs font-bold text-white disabled:opacity-50"
            onclick={handleFriendAction}
          >
            {busy ? "Accepting…" : "Accept Friend Request"}
          </button>
        {:else if data.relation === "none"}
          <button
            type="button"
            disabled={busy}
            class="min-h-10 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] text-xs font-bold text-white disabled:opacity-50"
            onclick={handleFriendAction}
          >
            {busy ? "Sending…" : "+ Send Friend Request"}
          </button>
        {:else}
          <p class="text-center text-[11px] opacity-65">
            Friends require both players to sign in with Discord.
          </p>
        {/if}
      </div>
    {/if}
  </div>
</div>

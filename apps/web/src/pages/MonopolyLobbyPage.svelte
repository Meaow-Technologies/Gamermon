<script lang="ts">
  import { auth, openAuthModal } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";

  const RULE_HIGHLIGHTS = [
    {
      title: "Logic 1 Building",
      body: "No full set required — Solo unlocks Lv 2, 2 of 3 unlocks Lv 3, full set unlocks Lv 5 Corporation.",
    },
    {
      title: "Set Completion Bonus",
      body: "First player to complete each color set gets a free one-time +1 level on all unmortgaged tiles in that sector.",
    },
    {
      title: "23-Card Mystery Deck",
      body: "Duplicates trimmed; 5 public-reveal cards added (Shared Cash Gift, Self/Other Level Up, Self/Other Demolition).",
    },
    {
      title: "Hybrid Fate Dice + Reroll",
      body: "75% shuffled 36-combo bag + 25% pure luck. Toggleable Reroll Charge (max 1, earned while GO salary active, kept after).",
    },
    {
      title: "10%-Open Auctions",
      body: "Declined companies open at 10% price with round-robin 20s bidding (+$2 / +$10 / +$50 / +$100 + custom).",
    },
    {
      title: "3-Way Rent Tax Toggle",
      body: "Soft default (15% → 50%), Off (0% pure PvP bankruptcies), or Classic Harsh (50% → 99%).",
    },
  ];
</script>

<div class="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
  <header class="flex flex-col gap-4 border-b-2 border-line-strong pb-5 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <div class="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
        Phase 2 — Live rooms connecting next
      </div>
      <h1 class="mt-1 font-display text-3xl font-bold sm:text-4xl">Monopoly Lobby</h1>
      <p class="mt-1 text-sm text-muted">
        Create open or private rooms, add bots, pick Classic / Speed / Showdown / 2v2 / Custom rules.
      </p>
    </div>

    <div class="flex flex-wrap gap-2">
      {#if !auth.user}
        <button
          type="button"
          class="min-h-11 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-4 text-sm font-bold text-accent-ink"
          onclick={() => openAuthModal("Pick a nickname or sign in with Discord before joining a room.")}
        >
          Sign in to Play
        </button>
      {/if}
      <button
        type="button"
        class="min-h-11 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-4 text-sm font-bold hover:bg-surface-2"
        onclick={() => navigate("/")}
      >
        ← All Games
      </button>
    </div>
  </header>

  <section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {#each RULE_HIGHLIGHTS as rule}
      <article class="retro-shadow rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
        <h2 class="font-display text-lg font-bold">{rule.title}</h2>
        <p class="mt-2 text-xs leading-relaxed opacity-80">{rule.body}</p>
      </article>
    {/each}
  </section>

  <section class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-6 text-center">
    <p class="font-display text-xl font-bold">Multiplayer Durable Object Lobby</p>
    <p class="mx-auto mt-2 max-w-xl text-sm text-muted">
      The pure engine and all custom rules are complete and verified (100/100 bot simulations pass).
      Phase 2 wires real-time WebSocket rooms, shareable <code>#CODE</code> links, and lobby chat.
    </p>
  </section>
</div>

<script lang="ts">
  import type { GameRegistryEntry } from "@gamermon/shared";
  import { navigate } from "../lib/router.svelte.js";

  let { game }: { game: GameRegistryEntry } = $props();
</script>

<div class="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-2xl items-center px-4 py-12 sm:px-6">
  <article class="retro-shadow w-full rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink sm:p-10">
    <div class="inline-flex items-center gap-2 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-rule/40 px-3 py-1 font-mono text-[11px] font-extrabold uppercase tracking-widest">
      Still in Development
    </div>

    <h1 class="mt-4 font-display text-3xl font-bold leading-tight sm:text-4xl">
      {game.name}
    </h1>
    <p class="mt-2 text-base font-semibold opacity-90">{game.tagline}</p>
    <p class="mt-4 text-sm leading-relaxed opacity-80">{game.description}</p>

    <div class="mt-6 flex flex-wrap gap-2 font-mono text-xs font-bold">
      <span class="rounded-[var(--radius-control)] border border-paper-rule bg-paper-rule/30 px-2.5 py-1">
        {game.minPlayers}–{game.maxPlayers} players
      </span>
      <span class="rounded-[var(--radius-control)] border border-paper-rule bg-paper-rule/30 px-2.5 py-1">
        Feeds into Global XP
      </span>
      <span class="rounded-[var(--radius-control)] border border-paper-rule bg-paper-rule/30 px-2.5 py-1">
        Server-hidden info ready
      </span>
    </div>

    <div class="mt-8 flex flex-col gap-3 border-t-2 border-paper-rule pt-6 sm:flex-row">
      <button
        type="button"
        class="min-h-12 flex-1 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper transition-opacity hover:opacity-90"
        onclick={() => navigate("/games/monopoly")}
      >
        Play Monopoly instead →
      </button>
      <button
        type="button"
        class="min-h-12 rounded-[var(--radius-control)] border-2 border-paper-ink bg-transparent px-5 text-sm font-bold hover:bg-paper-rule/40"
        onclick={() => navigate("/")}
      >
        Back to Home
      </button>
    </div>
  </article>
</div>

<script lang="ts">
  import { GAME_REGISTRY } from "@gamermon/shared";
  let theme = $state<"dark" | "light">("dark");
  let edition = $state<"modern" | "vintage">("modern");

  $effect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.edition = edition;
  });
</script>

<main class="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-8 px-6 py-12">
  <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-line-strong pb-5">
    <div>
      <h1 class="font-display text-4xl font-bold tracking-tight">Gamermon</h1>
      <p class="mt-1 text-sm text-muted">Phase 0 scaffold complete — ready for Phase 1.</p>
    </div>
    <div class="flex gap-2">
      <button
        class="rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 py-1.5 text-sm font-bold"
        onclick={() => (theme = theme === "dark" ? "light" : "dark")}
      >
        Theme: {theme}
      </button>
      <button
        class="rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 py-1.5 text-sm font-bold"
        onclick={() => (edition = edition === "modern" ? "vintage" : "modern")}
      >
        Edition: {edition}
      </button>
    </div>
  </header>

  <section class="grid gap-4 sm:grid-cols-2">
    {#each GAME_REGISTRY as game}
      <article class="rounded-[var(--radius-card)] border-2 border-paper-rule bg-paper p-5 text-paper-ink">
        <div class="flex items-center justify-between gap-2">
          <h2 class="font-display text-xl font-bold">{game.name}</h2>
          <span class="rounded-[var(--radius-control)] border border-paper-ink px-2 py-0.5 font-mono text-[11px] font-bold uppercase">
            {game.status === "playable" ? "Next up" : "In Dev"}
          </span>
        </div>
        <p class="mt-2 text-sm opacity-85">{game.tagline}</p>
      </article>
    {/each}
  </section>
</main>

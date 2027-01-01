<script lang="ts">
  import { GAME_REGISTRY, RoomCodeSchema } from "@gamermon/shared";
  import BoardPreview from "../components/BoardPreview.svelte";
  import { auth, openAuthModal } from "../lib/auth.svelte.js";
  import { navigate } from "../lib/router.svelte.js";

  let roomCode = $state("");
  let codeError = $state<string | null>(null);

  function handleJoinCode(e: SubmitEvent): void {
    e.preventDefault();
    codeError = null;
    const parsed = RoomCodeSchema.safeParse(roomCode);
    if (!parsed.success) {
      codeError = "Enter a valid 6-character room code.";
      return;
    }
    if (!auth.user) {
      openAuthModal(`Pick a nickname or log in with Discord to join #${parsed.data}.`);
      return;
    }
    navigate(`/games/monopoly/play/${parsed.data}`);
  }
</script>

<div class="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:space-y-16 sm:px-6 sm:py-12">
  <!-- Hero -->
  <section class="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
    <div class="space-y-6 lg:col-span-7">
      <div class="inline-flex items-center gap-2 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted sm:text-[11px]">
        <span class="h-2 w-2 shrink-0 rounded-full bg-gain"></span>
        <span>Open source · Worldwide · Free</span>
      </div>

      <h1 class="font-display text-4xl font-bold leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">
        Roll dice. Bluff friends. Crack codenames.
      </h1>

      <p class="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
        Gamermon is a fast multiplayer party game hub hosted on Cloudflare for friends anywhere
        in the world. Start instantly with a guest nickname — or connect Discord to keep your unified
        Global XP.
      </p>

      <!-- Primary actions -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          class="retro-shadow min-h-12 rounded-[var(--radius-control)] border-2 border-line-strong bg-accent px-6 text-base font-bold text-accent-ink transition-opacity hover:opacity-90"
          onclick={() => navigate("/games/monopoly")}
        >
          Go to Monopoly Lobby →
        </button>

        {#if !auth.user}
          <button
            type="button"
            class="min-h-12 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-5 text-sm font-bold text-foreground transition-colors hover:bg-surface-2"
            onclick={() => openAuthModal()}
          >
            Pick Nickname / Discord
          </button>
        {/if}
      </div>

      <!-- Quick join by room code -->
      <form class="max-w-md space-y-2 pt-1" onsubmit={handleJoinCode}>
        <label class="block font-mono text-[11px] font-bold uppercase tracking-widest text-muted" for="home-room-code">
          Have an invite code?
        </label>
        <div class="flex gap-2">
          <input
            id="home-room-code"
            type="text"
            maxlength="6"
            placeholder="ABC123"
            bind:value={roomCode}
            class="min-h-11 flex-1 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface px-3.5 font-mono text-sm font-bold uppercase tracking-widest placeholder:font-normal placeholder:tracking-normal placeholder:text-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <button
            type="submit"
            class="min-h-11 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-4 text-sm font-bold hover:bg-accent hover:text-accent-ink"
          >
            Join
          </button>
        </div>
        {#if codeError}
          <p class="text-xs font-bold text-loss">{codeError}</p>
        {/if}
      </form>
    </div>

    <div class="mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
      <BoardPreview />
    </div>
  </section>

  <!-- Game Hub Grid -->
  <section class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-2 border-b-2 border-line-strong pb-3">
      <h2 class="font-display text-2xl font-bold sm:text-3xl">Games</h2>
      <span class="font-mono text-xs uppercase tracking-wider text-muted">
        One account · Unified Global XP
      </span>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      {#each GAME_REGISTRY as game}
        <button
          type="button"
          class="retro-shadow group flex flex-col justify-between rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-left text-paper-ink transition-transform hover:-translate-y-0.5"
          onclick={() => navigate(`/games/${game.slug}`)}
        >
          <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-3">
              <h3 class="font-display text-2xl font-bold leading-tight">{game.name}</h3>
              <span
                class="shrink-0 rounded-[var(--radius-control)] border-2 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider {game.status ===
                'playable'
                  ? 'border-gain bg-gain/10 text-gain'
                  : 'border-paper-ink/40 bg-paper-rule/35 text-paper-ink/80'}"
              >
                {game.status === "playable" ? "Monopoly First" : "In Development"}
              </span>
            </div>
            <p class="text-sm font-semibold opacity-90">{game.tagline}</p>
            <p class="text-xs leading-relaxed opacity-75">{game.description}</p>
          </div>

          <div class="mt-5 flex items-center justify-between border-t border-paper-rule pt-3 font-mono text-xs font-bold">
            <span class="opacity-70">{game.minPlayers}–{game.maxPlayers} players</span>
            <span class="group-hover:underline">
              {game.status === "playable" ? "Open lobby →" : "View status →"}
            </span>
          </div>
        </button>
      {/each}
    </div>
  </section>

  <!-- Platform pillars -->
  <section class="grid gap-4 sm:grid-cols-3">
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-5">
      <div class="font-mono text-xs font-bold uppercase tracking-widest text-muted">01 / Fair play</div>
      <h3 class="mt-2 font-display text-lg font-bold">Pure Gameplay</h3>
      <p class="mt-1 text-sm text-muted">
        Straight into the action with real-time rooms, custom rules, stats, achievements, and Global XP.
      </p>
    </div>
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-5">
      <div class="font-mono text-xs font-bold uppercase tracking-widest text-muted">02 / Progression</div>
      <h3 class="mt-2 font-display text-lg font-bold">Unified Global XP</h3>
      <p class="mt-1 text-sm text-muted">
        Every match across every game rolls into one Gamermon Level — with dedicated per-game tabs.
      </p>
    </div>
    <div class="rounded-[var(--radius-card)] border-2 border-line bg-surface p-5">
      <div class="font-mono text-xs font-bold uppercase tracking-widest text-muted">03 / Architecture</div>
      <h3 class="mt-2 font-display text-lg font-bold">Open Source Edge</h3>
      <p class="mt-1 text-sm text-muted">
        Built by Meaow Technologies on Cloudflare Workers, Durable Objects, D1, and Svelte 5.
      </p>
    </div>
  </section>
</div>

<script lang="ts">
  import { APP_VERSION, GAME_REGISTRY, RELEASES } from "@gamermon/shared";
  import { navigate } from "../lib/router.svelte.js";

  const REPO_URL = "https://github.com/Meaow-Technologies/Gamermon";
  const DISCORD_URL = "https://discord.com/users/753867276431654923";
  const GITHUB_URL = "https://github.com/MrMeaow46";

  // Keep the latest 2 releases open by default; older versions expand cleanly on click.
  let openVersions = $state<Set<string>>(new Set(RELEASES.slice(0, 2).map((r) => r.version)));

  function toggleVersion(version: string): void {
    const next = new Set(openVersions);
    if (next.has(version)) next.delete(version);
    else next.add(version);
    openVersions = next;
  }

  function expandAll(): void {
    openVersions = new Set(RELEASES.map((r) => r.version));
  }

  function collapseAll(): void {
    openVersions = new Set();
  }

  const releaseRows = $derived(
    RELEASES.map((release) => ({
      release,
      isOpen: openVersions.has(release.version),
    })),
  );
</script>

<div class="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
  <!-- Creator Hero Card with Banner + Overlapping Avatar -->
  <section class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-line-strong bg-surface">
    <!-- Banner -->
    <div class="relative h-44 w-full overflow-hidden border-b-2 border-line-strong bg-[#060914] sm:h-56">
      <img
        src="/creator-banner.jpg"
        alt="Starry night sky banner"
        class="h-full w-full object-cover object-center"
      />
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent"
        aria-hidden="true"
      ></div>
    </div>

    <!-- Avatar + Name + Social Buttons -->
    <div class="relative px-5 pb-6 sm:px-7">
      <div class="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
        <div class="flex items-end gap-4">
          <div class="h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-surface bg-surface-2 shadow-xl ring-2 ring-line-strong sm:h-28 sm:w-28">
            <img
              src="/creator-pfp.jpg"
              alt="MrMeaow46 avatar"
              class="h-full w-full object-cover"
            />
          </div>
          <div class="pb-1">
            <div class="flex flex-wrap items-center gap-2 font-mono text-[10.5px] font-extrabold uppercase tracking-widest text-muted">
              <span>Creator · Meaow Technologies</span>
              <span class="rounded-[var(--radius-control)] border border-line-strong bg-surface-2 px-1.5 py-0.5 text-[10px] text-foreground">
                v{APP_VERSION}
              </span>
            </div>
            <h1 class="font-display text-2xl font-bold leading-tight text-foreground sm:text-3xl">
              MrMeaow46
            </h1>
          </div>
        </div>

        <!-- Two compact social hyperlink buttons -->
        <div class="flex flex-wrap gap-2 pb-1">
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-9 items-center gap-2 rounded-[var(--radius-control)] border-2 border-line-strong bg-[#5865F2] px-3.5 text-xs font-bold text-white transition-transform hover:-translate-y-0.5 hover:opacity-95"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.11 13.11 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
            </svg>
            <span>Discord</span>
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-9 items-center gap-2 rounded-[var(--radius-control)] border-2 border-line-strong bg-surface-2 px-3.5 text-xs font-bold text-foreground transition-transform hover:-translate-y-0.5 hover:bg-accent hover:text-accent-ink"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
            </svg>
            <span>GitHub</span>
          </a>
        </div>
      </div>

      <p class="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
        Hey! I built <strong class="text-foreground">Gamermon</strong> so my friends and I could hang out and play fast, fair multiplayer board &amp; party games together from anywhere in the world — no installs, no clutter, just open a room and roll.
      </p>
    </div>
  </section>

  <!-- About the Site -->
  <div class="grid gap-4 sm:grid-cols-2">
    <section class="retro-shadow space-y-2 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest opacity-65">
        About Gamermon
      </div>
      <h2 class="font-display text-xl font-bold">Open-Source Game Night</h2>
      <p class="text-xs leading-relaxed opacity-85">
        Gamermon is an MIT-licensed project under <strong>Meaow Technologies</strong>. Features unified Global XP &amp; Levels across games, instant guest play or Discord OAuth2 sign-in, friends with 1-click room invites, and live real-time tables synced worldwide.
      </p>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        class="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper transition-opacity hover:opacity-90"
      >
        <span>View Source on GitHub</span>
        <span aria-hidden="true">↗</span>
      </a>
    </section>

    <section class="retro-shadow space-y-2 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-widest opacity-65">
        Tech Stack
      </div>
      <h2 class="font-display text-xl font-bold">Edge-Hosted Multiplayer</h2>
      <ul class="space-y-1 text-xs leading-relaxed opacity-85">
        <li><strong>Frontend:</strong> Svelte 5, Vite, Tailwind CSS v4, TypeScript</li>
        <li><strong>Backend:</strong> Cloudflare Workers, Hono, Zod, Bun</li>
        <li><strong>Real-Time:</strong> Durable Objects (WebSocket Hibernation + SQLite + alarms)</li>
        <li><strong>Database:</strong> Cloudflare D1 (profiles, stats, leaderboards, friends)</li>
      </ul>
    </section>
  </div>

  <!-- Games Roadmap Summary -->
  <section class="retro-shadow space-y-3 rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-5">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
      <h2 class="font-display text-xl font-bold">Games on Gamermon</h2>
      <span class="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
        MIT License · Open Source
      </span>
    </div>
    <div class="grid gap-2.5 sm:grid-cols-2">
      {#each GAME_REGISTRY as game (game.slug)}
        <button
          type="button"
          class="flex items-start justify-between gap-3 rounded-[var(--radius-control)] border-2 border-line bg-surface-2/60 p-3 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
          onclick={() => navigate(`/games/${game.slug}`)}
        >
          <div>
            <div class="text-sm font-bold">{game.name}</div>
            <div class="mt-0.5 text-xs text-muted">{game.tagline}</div>
          </div>
          <span
            class="shrink-0 rounded-[var(--radius-control)] border px-2 py-0.5 font-mono text-[10px] font-bold uppercase {game.status ===
            'playable'
              ? 'border-gain text-gain'
              : 'border-line-strong text-muted'}"
          >
            {game.status === "playable" ? "Play" : "In Dev"}
          </span>
        </button>
      {/each}
    </div>
    <p class="pt-1 text-xs leading-relaxed text-muted">
      Independent project by Meaow Technologies. Not affiliated with, endorsed by, or sponsored by Hasbro, Inc. or any company featured on the Monopoly board. Found a bug or want to contribute? Open an issue or pull request on GitHub!
    </p>
  </section>

  <!-- Release & Patch Notes (v0.1.x full commit history) -->
  <section id="changelog" class="retro-shadow overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
    <div class="flex flex-wrap items-end justify-between gap-3 border-b-2 border-paper-ink bg-paper px-5 py-4">
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-widest text-paper-ink/60">
          <span>Version History</span>
          <span class="rounded-[var(--radius-control)] border border-paper-ink bg-paper-ink px-1.5 py-0.5 text-paper">
            v{APP_VERSION}
          </span>
          <span>· {RELEASES.length} releases</span>
        </div>
        <h2 class="font-display text-xl font-bold leading-tight sm:text-2xl">
          Release &amp; Patch Notes
        </h2>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="min-h-8 rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-white/75 px-2.5 font-mono text-[10.5px] font-bold text-paper-ink hover:border-paper-ink"
          onclick={expandAll}
        >
          Expand all
        </button>
        <button
          type="button"
          class="min-h-8 rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-white/75 px-2.5 font-mono text-[10.5px] font-bold text-paper-ink hover:border-paper-ink"
          onclick={collapseAll}
        >
          Collapse all
        </button>
      </div>
    </div>

    <div class="divide-y divide-paper-rule">
      {#each releaseRows as { release, isOpen } (release.version)}
        <div class="bg-paper">
          <button
            type="button"
            class="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-paper-rule/20"
            onclick={() => toggleVersion(release.version)}
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-2 py-0.5 font-mono text-[11px] font-black tabular-nums">
                  v{release.version}
                </span>
                {#if release.version === APP_VERSION}
                  <span class="rounded-[var(--radius-control)] border border-gain bg-gain/15 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase text-gain">
                    Latest
                  </span>
                {/if}
                <span class="rounded-[var(--radius-control)] border border-paper-ink/25 bg-paper-rule/25 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-paper-ink/70">
                  {release.kind}
                </span>
                <span class="font-mono text-[10.5px] text-paper-ink/60 tabular-nums">{release.date}</span>
              </div>
              <div class="font-display text-base font-bold leading-snug">{release.title}</div>
            </div>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="shrink-0 text-paper-ink/70 transition-transform {isOpen ? 'rotate-180' : ''}"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {#if isOpen}
            <div class="space-y-3 border-t border-paper-rule/60 bg-white/55 px-5 py-3.5 text-xs">
              <p class="leading-relaxed text-paper-ink/85">{release.summary}</p>
              <ul class="space-y-1.5 pl-4 text-paper-ink/90 list-disc">
                {#each release.highlights as item}
                  <li class="leading-relaxed">{item}</li>
                {/each}
              </ul>
              <div class="flex flex-wrap items-center gap-1.5 pt-1">
                <span class="font-mono text-[9.5px] font-bold uppercase tracking-wider text-paper-ink/55">
                  Commits:
                </span>
                {#each release.commits as sha (sha)}
                  <a
                    href={`${REPO_URL}/commit/${sha}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rounded border border-paper-rule bg-paper px-1.5 py-0.5 font-mono text-[10px] font-semibold text-paper-ink/80 transition-colors hover:border-paper-ink hover:text-paper-ink"
                  >
                    {sha}
                  </a>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </section>
</div>

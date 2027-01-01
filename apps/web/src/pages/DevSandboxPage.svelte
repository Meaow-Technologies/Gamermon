<script lang="ts">
  import { BOARD_SPACES, type BotDifficulty, type GameMode } from "@gamermon/monopoly-engine";
  import CustomSelect from "../components/CustomSelect.svelte";
  import CompanyEmblem from "../games/monopoly/art/CompanyEmblem.svelte";
  import DiceFace from "../games/monopoly/art/DiceFace.svelte";
  import { SEAT_TOKENS } from "../games/monopoly/art/tokens.js";
  import { prefs, setEdition, toggleTheme } from "../lib/preferences.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import type { SimResult } from "../lib/simWorker.js";
  import NotFoundPage from "./NotFoundPage.svelte";

  let status = $state<"checking" | "allowed" | "denied">("checking");
  let actorId = $state<string | null>(null);
  let activeTab = $state<"sandbox" | "simulate" | "assets">("sandbox");

  // Sandbox launcher state
  let mode = $state<GameMode>("classic");
  let includeSelf = $state(true);
  let fastTimers = $state(true);
  let bots = $state<BotDifficulty[]>(["normal", "hard"]);
  let rerollChargesEnabled = $state(true);
  let rentTaxMode = $state<"soft" | "off" | "harsh">("soft");
  let requireFullSetToBuild = $state(false);
  let setCompletionBonusEnabled = $state(true);
  let launching = $state(false);
  let sandboxError = $state<string | null>(null);

  // Simulator state
  let simRuns = $state(25);
  let simBusy = $state(false);
  let simResult = $state<SimResult | null>(null);

  $effect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/dev/me", { credentials: "same-origin" });
        if (!res.ok) {
          status = "denied";
          return;
        }
        const data = (await res.json()) as { ok: boolean; actorId: string | null };
        actorId = data.actorId;
        status = data.ok ? "allowed" : "denied";
      } catch {
        status = "denied";
      }
    })();
  });

  function addBot(diff: BotDifficulty): void {
    if (bots.length < 4) bots = [...bots, diff];
  }

  async function launchSandbox(): Promise<void> {
    launching = true;
    sandboxError = null;
    try {
      const res = await fetch("/api/dev/sandbox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          mode,
          bots,
          includeSelf,
          fastTimers,
          rerollChargesEnabled,
          rentTaxMode,
          requireFullSetToBuild,
          setCompletionBonusEnabled,
        }),
      });
      const data = (await res.json().catch(() => null)) as { joinUrl?: string; error?: string } | null;
      if (!res.ok || !data?.joinUrl) {
        sandboxError = data?.error ?? "Could not launch sandbox room.";
        return;
      }
      navigate(data.joinUrl);
    } catch {
      sandboxError = "Could not reach /api/dev/sandbox.";
    } finally {
      launching = false;
    }
  }

  function runSimulation(): void {
    simBusy = true;
    simResult = null;
    const worker = new Worker(new URL("../lib/simWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<SimResult>) => {
      simResult = e.data;
      simBusy = false;
      worker.terminate();
    };
    worker.onerror = () => {
      simBusy = false;
      worker.terminate();
    };
    const simBots: BotDifficulty[] =
      mode === "showdown"
        ? ["hard", "normal", "easy"]
        : mode === "team2v2"
          ? ["hard", "normal", "normal", "easy"]
          : bots.length >= 2
            ? [...bots]
            : ["hard", "normal"];
    worker.postMessage({
      mode,
      runs: Math.min(100, Math.max(5, Number(simRuns) || 20)),
      bots: simBots,
      rerollChargesEnabled,
      rentTaxMode,
      requireFullSetToBuild,
      setCompletionBonusEnabled,
    });
  }
</script>

{#if status === "denied"}
  <NotFoundPage />
{:else if status === "allowed"}
  <div class="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
    <header class="flex flex-wrap items-end justify-between gap-4 border-b-2 border-loss pb-4">
      <div>
        <div class="font-mono text-xs font-bold uppercase tracking-widest text-loss">
          Restricted Testing Console · Stealth 404 Guard
        </div>
        <h1 class="mt-1 font-display text-3xl font-bold">Gamermon /dev</h1>
        <p class="mt-1 text-sm text-muted">
          Authorized as <strong>{actorId}</strong> · Sandbox games never touch public lobbies, stats, or XP.
        </p>
      </div>
      <div class="flex gap-2">
        <button type="button" class="min-h-10 rounded border-2 border-line-strong bg-surface px-3 text-xs font-bold" onclick={toggleTheme}>
          UI: {prefs.theme}
        </button>
        <button type="button" class="min-h-10 rounded border-2 border-line-strong bg-surface px-3 text-xs font-bold" onclick={() => setEdition(prefs.edition === "modern" ? "vintage" : "modern")}>
          Edition: {prefs.edition}
        </button>
      </div>
    </header>

    <div class="flex flex-wrap gap-2">
      {#each [
        { id: "sandbox", label: "Bot Sandbox Launcher" },
        { id: "simulate", label: "AI-vs-AI Simulator" },
        { id: "assets", label: "Asset & Theme Lab" },
      ] as t}
        <button
          type="button"
          class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold {activeTab === t.id
            ? 'border-line-strong bg-accent text-accent-ink'
            : 'border-line bg-surface'}"
          onclick={() => (activeTab = t.id as typeof activeTab)}
        >
          {t.label}
        </button>
      {/each}
    </div>

    {#if activeTab === "sandbox"}
      <section class="retro-shadow max-w-2xl space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink">
        <h2 class="font-display text-2xl font-bold">Spawn Private Sandbox Room</h2>
        {#if sandboxError}
          <div class="rounded border-2 border-loss bg-loss/10 p-2.5 text-xs font-bold text-loss">{sandboxError}</div>
        {/if}
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1 text-xs font-bold">
            <span>Mode</span>
            <CustomSelect
              label="Mode"
              fullWidth
              bind:value={mode}
              options={[
                { value: "classic", label: "Classic" },
                { value: "speed", label: "Speed" },
                { value: "showdown", label: "Showdown (3p)" },
                { value: "team2v2", label: "Teams 2v2 (4p)" },
                { value: "custom", label: "Custom" },
              ]}
            />
          </div>
          <div class="space-y-1 text-xs font-bold">
            <span>Rent Tax</span>
            <CustomSelect
              label="Rent Tax"
              fullWidth
              bind:value={rentTaxMode}
              options={[
                { value: "soft", label: "Soft (15%→50%)" },
                { value: "off", label: "Off (0%)" },
                { value: "harsh", label: "Harsh (50%→99%)" },
              ]}
            />
          </div>
        </div>

        <div class="grid gap-2 sm:grid-cols-2 text-xs font-bold">
          <label class="flex items-center justify-between rounded border border-paper-rule px-3 py-2"><span>Include myself</span><input type="checkbox" bind:checked={includeSelf} /></label>
          <label class="flex items-center justify-between rounded border border-paper-rule px-3 py-2"><span>Fast 30s timers</span><input type="checkbox" bind:checked={fastTimers} /></label>
          <label class="flex items-center justify-between rounded border border-paper-rule px-3 py-2"><span>Reroll Charges</span><input type="checkbox" bind:checked={rerollChargesEnabled} /></label>
          <label class="flex items-center justify-between rounded border border-paper-rule px-3 py-2"><span>+1 Set Bonus</span><input type="checkbox" bind:checked={setCompletionBonusEnabled} /></label>
          <label class="flex items-center justify-between rounded border border-paper-rule px-3 py-2 sm:col-span-2"><span>Logic 1 (no full set required)</span><input type="checkbox" checked={!requireFullSetToBuild} onchange={(e) => (requireFullSetToBuild = !(e.currentTarget as HTMLInputElement).checked)} /></label>
        </div>

        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold">Bots ({bots.length}):</span>
            {#each bots as b, i}
              <button type="button" class="rounded border border-paper-ink bg-white px-2 py-0.5 font-mono text-xs font-bold" onclick={() => (bots = bots.filter((_, idx) => idx !== i))}>
                {b} ✕
              </button>
            {/each}
          </div>
          <div class="flex gap-2">
            <button type="button" class="min-h-9 rounded border-2 border-paper-ink px-3 text-xs font-bold" onclick={() => addBot("easy")}>+ Easy</button>
            <button type="button" class="min-h-9 rounded border-2 border-paper-ink px-3 text-xs font-bold" onclick={() => addBot("normal")}>+ Normal</button>
            <button type="button" class="min-h-9 rounded border-2 border-paper-ink px-3 text-xs font-bold" onclick={() => addBot("hard")}>+ Hard</button>
          </div>
        </div>

        <button
          type="button"
          disabled={launching}
          class="min-h-12 w-full rounded border-2 border-paper-ink bg-loss text-sm font-bold text-white disabled:opacity-50"
          onclick={launchSandbox}
        >
          {launching ? "Creating sandbox…" : "Launch Private Sandbox Room →"}
        </button>
      </section>
    {:else if activeTab === "simulate"}
      <section class="retro-shadow max-w-2xl space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-6 text-paper-ink">
        <h2 class="font-display text-2xl font-bold">Headless AI-vs-AI Simulator (Web Worker)</h2>
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="space-y-1 text-xs font-bold">
            <span>Mode</span>
            <CustomSelect
              label="Mode"
              fullWidth
              bind:value={mode}
              options={[
                { value: "classic", label: "Classic" },
                { value: "speed", label: "Speed" },
                { value: "showdown", label: "Showdown" },
                { value: "team2v2", label: "Teams 2v2" },
              ]}
            />
          </div>
          <label class="text-xs font-bold">
            Games (5–100)
            <input type="number" min="5" max="100" bind:value={simRuns} class="mt-1 min-h-10 w-full rounded border-2 border-paper-ink bg-white px-2 font-mono text-sm" />
          </label>
          <div class="space-y-1 text-xs font-bold">
            <span>Rent Tax</span>
            <CustomSelect
              label="Rent Tax"
              fullWidth
              bind:value={rentTaxMode}
              options={[
                { value: "soft", label: "Soft" },
                { value: "off", label: "Off" },
                { value: "harsh", label: "Harsh" },
              ]}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={simBusy}
          class="min-h-11 w-full rounded border-2 border-paper-ink bg-paper-ink text-sm font-bold text-paper disabled:opacity-50"
          onclick={runSimulation}
        >
          {simBusy ? "Simulating in background…" : `Run ${simRuns} Simulated Matches`}
        </button>

        {#if simResult}
          <div class="space-y-2 rounded border-2 border-paper-rule bg-white/70 p-4 font-mono text-xs tabular-nums">
            <div class="font-bold">
              Finished: {simResult.finished}/{simResult.runs} · Avg rounds: {simResult.avgRounds} · Avg steps: {simResult.avgSteps} · {simResult.elapsedMs}ms
            </div>
            {#each Object.entries(simResult.winsBySeat) as [name, wins]}
              <div class="flex justify-between">
                <span>{name}</span>
                <span>{wins} wins ({Math.round((wins / Math.max(1, simResult.finished)) * 100)}%)</span>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {:else}
      <section class="space-y-5">
        <div class="flex flex-wrap items-center gap-4 rounded-[var(--radius-card)] border-2 border-line bg-surface p-5">
          <div class="flex gap-2">
            {#each [1, 2, 3, 4, 5, 6] as n}<DiceFace value={n} size={40} />{/each}
            <DiceFace value="bus" speed size={40} />
            <DiceFace value="m1" speed size={40} />
          </div>
          <div class="flex gap-2">
            {#each SEAT_TOKENS as tok}
              <span class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-sm font-bold" style="background:{tok.color};color:{tok.ink}">{tok.glyph}</span>
            {/each}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {#each BOARD_SPACES as space}
            <div class="flex flex-col items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-line bg-[var(--tile-bg)] p-3 text-center text-[var(--tile-ink)]">
              <CompanyEmblem {space} size={36} />
              <div class="text-xs font-bold leading-tight">{space.name}</div>
              <div class="font-mono text-[10px] opacity-60">#{space.position}</div>
            </div>
          {/each}
        </div>
      </section>
    {/if}
  </div>
{/if}

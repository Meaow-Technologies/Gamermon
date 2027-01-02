<script lang="ts">
  import {
    BOARD_SPACES,
    CHANCE_CARDS,
    MOBIUS_SPACES,
    type BotDifficulty,
    type ChanceCardId,
    type GameMode,
    type SpeedDieFace,
  } from "@gamermon/monopoly-engine";
  import CustomSelect from "../components/CustomSelect.svelte";
  import "../games/monopoly/art/animations.css";
  import CompanyEmblem from "../games/monopoly/art/CompanyEmblem.svelte";
  import Dice3D from "../games/monopoly/art/Dice3D.svelte";
  import DiceFace from "../games/monopoly/art/DiceFace.svelte";
  import { playSfx } from "../games/monopoly/art/sound.js";
  import { SEAT_TOKENS } from "../games/monopoly/art/tokens.js";
  import BankruptRevealModal from "../games/monopoly/BankruptRevealModal.svelte";
  import CasinoRevealModal from "../games/monopoly/CasinoRevealModal.svelte";
  import TarotRevealModal from "../games/monopoly/TarotRevealModal.svelte";
  import { auth } from "../lib/auth.svelte.js";
  import { prefs, setEdition, toggleTheme } from "../lib/preferences.svelte.js";
  import { navigate } from "../lib/router.svelte.js";
  import type { SimResult } from "../lib/simWorker.js";
  import NotFoundPage from "./NotFoundPage.svelte";

  let status = $state<"checking" | "allowed" | "denied">("checking");
  let actorId = $state<string | null>(null);
  let activeTab = $state<"sandbox" | "animations" | "simulate" | "telemetry" | "assets">("sandbox");

  interface TelemetryItem {
    id: string;
    roomCode: string;
    isSandbox: boolean;
    playerCount: number;
    rounds: number;
    durationMs: number;
    winnerName: string | null;
    summary: {
      totalEvents?: number;
      avgTurnMs?: number;
      medianTurnMs?: number;
      avgRollByEra?: { era1: number | null; era2: number | null; era3: number | null };
      ringUnlockRounds?: { mid: number | null; inner: number | null };
      eraSwitchRounds?: { era2: number | null; era3: number | null };
      diagonalEscapes?: number;
      rentTotalsByRing?: { outer: number; mid: number; inner: number };
      bankruptcies?: Array<{ round: number; ring: number | null }>;
      avgAuctionOpeningRatio?: number | null;
      avgAuctionFloorRatio?: number | null;
    };
    createdAtMs: number;
  }

  let telemetryItems = $state<TelemetryItem[]>([]);
  let telemetryLoading = $state(false);
  let telemetryError = $state<string | null>(null);
  let telemetryNeedsMigration = $state(false);

  async function loadTelemetry(): Promise<void> {
    telemetryLoading = true;
    telemetryError = null;
    try {
      const res = await fetch("/api/dev/telemetry", { credentials: "same-origin" });
      if (!res.ok) {
        telemetryError = "Could not load telemetry logs.";
        return;
      }
      const d = (await res.json()) as { items?: TelemetryItem[]; migrationRequired?: boolean };
      telemetryItems = d.items ?? [];
      telemetryNeedsMigration = Boolean(d.migrationRequired);
    } catch {
      telemetryError = "Network error while loading telemetry.";
    } finally {
      telemetryLoading = false;
    }
  }

  async function deleteTelemetry(id: string): Promise<void> {
    telemetryError = null;
    try {
      const res = await fetch(`/api/dev/telemetry/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        telemetryItems = telemetryItems.filter((x) => x.id !== id);
      } else {
        telemetryError = "Could not delete telemetry record.";
      }
    } catch {
      telemetryError = "Network error while deleting telemetry.";
    }
  }

  // Animation Lab state
  let sfxEnabled = $state(true);
  let casinoPicks = $state<number[]>([2, 5]);
  let casinoRolled = $state(5);
  let casinoBet = $state(1000);
  let casinoPreview = $state<{
    id: number;
    playerName: string;
    betAmount: number;
    picks: number[];
    rolled: number;
    wonDie: boolean;
    diePayout: number;
    wonJackpot: boolean;
    jackpotPayout: number;
  } | null>(null);

  const chanceCardOptions = Object.values(CHANCE_CARDS).map((c) => ({
    value: c.id,
    label: c.title,
  }));
  let selectedCardId = $state<string>("surprise_auction");
  let tarotPreview = $state<{
    id: number;
    cardId: string;
    title: string;
    description: string;
    drawerName: string;
  } | null>(null);

  let bankruptPreview = $state<{
    id: number;
    playerName: string;
    creditorName: string | null;
    inherited: boolean;
    cashTransferred: number;
    propCount: number;
  } | null>(null);

  let dicePreview = $state<{
    id: number;
    die1: number;
    die2: number;
    speedDie: SpeedDieFace | null;
    label: string;
    settled: boolean;
  } | null>(null);
  let diceTimer: ReturnType<typeof setTimeout> | null = null;
  let animSeq = 1;

  $effect(() => () => {
    if (diceTimer) clearTimeout(diceTimer);
  });

  function toggleCasinoPick(n: number): void {
    if (casinoPicks.includes(n)) {
      if (casinoPicks.length > 1) casinoPicks = casinoPicks.filter((x) => x !== n);
    } else if (casinoPicks.length < 3) {
      casinoPicks = [...casinoPicks, n].sort((a, b) => a - b);
    }
  }

  function triggerCasino(kind: "custom" | "win" | "loss" | "jackpot"): void {
    const picks = kind === "loss" ? [1, 2] : kind === "win" ? [3, 6] : kind === "jackpot" ? [4] : [...casinoPicks];
    const rolled = kind === "loss" ? 5 : kind === "win" ? 6 : kind === "jackpot" ? 4 : casinoRolled;
    const betAmount = Math.max(100, Number(casinoBet) || 1000);
    const wonDie = picks.includes(rolled);
    const diePayout = wonDie ? betAmount * (6 / picks.length) : 0;
    const wonJackpot = kind === "jackpot";
    const jackpotPayout = wonJackpot ? 12500 : 0;
    casinoPreview = {
      id: animSeq++,
      playerName: auth.user?.handle ?? "Developer",
      betAmount,
      picks,
      rolled,
      wonDie,
      diePayout,
      wonJackpot,
      jackpotPayout,
    };
    playSfx("casino", sfxEnabled);
  }

  function triggerTarot(cardId?: string): void {
    const keys = Object.keys(CHANCE_CARDS) as ChanceCardId[];
    const chosenId = (cardId && cardId in CHANCE_CARDS
      ? cardId
      : keys[Math.floor(Math.random() * keys.length)]!) as ChanceCardId;
    selectedCardId = chosenId;
    const card = CHANCE_CARDS[chosenId];
    tarotPreview = {
      id: animSeq++,
      cardId: card.id,
      title: card.title,
      description: card.description,
      drawerName: auth.user?.handle ?? "Developer",
    };
    playSfx("mystery", sfxEnabled);
  }

  function triggerBankrupt(toCreditor: boolean): void {
    bankruptPreview = {
      id: animSeq++,
      playerName: auth.user?.handle ?? "Astor",
      creditorName: toCreditor ? "Vega" : null,
      inherited: toCreditor,
      cashTransferred: toCreditor ? 2450 : 0,
      propCount: toCreditor ? 4 : 3,
    };
    playSfx("rent", sfxEnabled);
  }

  function triggerDice(kind: "normal" | "doubles" | "speed" | "triple"): void {
    if (diceTimer) clearTimeout(diceTimer);
    const die1 = kind === "doubles" || kind === "triple" ? 4 : 3;
    const die2 = kind === "doubles" || kind === "triple" ? 4 : kind === "speed" ? 5 : 6;
    const speedDie: SpeedDieFace | null = kind === "speed" ? "bus" : kind === "triple" ? "3" : null;
    const label =
      kind === "triple"
        ? "TRIPLE!"
        : kind === "doubles"
          ? "DOUBLES!"
          : kind === "speed"
            ? "Speed Die · Bus"
            : "Standard 2d6";
    const id = animSeq++;
    dicePreview = { id, die1, die2, speedDie, label, settled: false };
    playSfx("dice", sfxEnabled);
    diceTimer = setTimeout(() => {
      if (dicePreview?.id === id) dicePreview = { ...dicePreview, settled: true };
    }, speedDie ? 1800 : 1700);
  }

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
    const cap = mode === "mobius" ? 7 : 4;
    if (bots.length < cap) bots = [...bots, diff];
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
          boardEdition: prefs.edition,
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
          : mode === "mobius"
            ? bots.length >= 4
              ? [...bots.slice(0, 8)]
              : ["hard", "normal", "normal", "easy", "normal", "hard"]
            : bots.length >= 2
              ? [...bots.slice(0, 5)]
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
        <button
          type="button"
          class="min-h-10 rounded border-2 border-line-strong bg-surface px-3 text-xs font-bold"
          onclick={() => {
            const order = ["modern", "vintage", "mythology", "xianxia"] as const;
            const idx = order.indexOf(prefs.edition);
            setEdition(order[(idx + 1) % order.length]!);
          }}
        >
          Edition: {prefs.edition}
        </button>
      </div>
    </header>

    <div class="flex flex-wrap gap-2">
      {#each [
        { id: "sandbox", label: "Bot Sandbox Launcher" },
        { id: "animations", label: "Animation Lab" },
        { id: "simulate", label: "AI-vs-AI Simulator" },
        { id: "telemetry", label: "Secret Telemetry" },
        { id: "assets", label: "Asset & Theme Lab" },
      ] as t}
        <button
          type="button"
          class="min-h-10 rounded-[var(--radius-control)] border-2 px-4 text-sm font-bold {activeTab === t.id
            ? 'border-line-strong bg-accent text-accent-ink'
            : 'border-line bg-surface'}"
          onclick={() => {
            activeTab = t.id as typeof activeTab;
            if (t.id === "telemetry") void loadTelemetry();
          }}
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
                { value: "mobius", label: "Möbius Citadel (4–8p)" },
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
    {:else if activeTab === "animations"}
      <section class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border-2 border-line bg-surface px-4 py-3">
          <div>
            <h2 class="font-display text-xl font-bold">Animation & SFX Lab</h2>
            <p class="text-xs text-muted">Trigger and inspect every live Monopoly animation directly without playing a match.</p>
          </div>
          <label class="flex items-center gap-2 font-mono text-xs font-bold">
            <input type="checkbox" bind:checked={sfxEnabled} />
            <span>SFX</span>
          </label>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
          <!-- 3D Vintage Casino Slot Machine -->
          <div class="retro-shadow space-y-3.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
            <div class="flex items-center justify-between border-b border-paper-rule pb-2">
              <h3 class="font-display text-xl font-bold">🎰 3D Casino Machine</h3>
              <span class="rounded border border-paper-rule bg-white/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">Single Drum + Lever</span>
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1">
                <span class="font-mono text-[10px] font-bold uppercase tracking-wider opacity-70">Picked (1–3)</span>
                <div class="flex gap-1">
                  {#each [1, 2, 3, 4, 5, 6] as n (n)}
                    <button
                      type="button"
                      class="h-8 w-8 rounded border-2 font-mono text-xs font-bold {casinoPicks.includes(n) ? 'border-paper-ink bg-purple-700 text-white' : 'border-paper-rule bg-white'}"
                      onclick={() => toggleCasinoPick(n)}
                    >
                      {n}
                    </button>
                  {/each}
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2 text-xs font-bold">
                <label class="space-y-1">
                  <span class="font-mono text-[10px] uppercase tracking-wider opacity-70">Roll (1–6)</span>
                  <input type="number" min="1" max="6" bind:value={casinoRolled} class="min-h-8 w-full rounded border-2 border-paper-ink bg-white px-2 font-mono text-xs" />
                </label>
                <label class="space-y-1">
                  <span class="font-mono text-[10px] uppercase tracking-wider opacity-70">Bet ($)</span>
                  <input type="number" min="100" step="100" bind:value={casinoBet} class="min-h-8 w-full rounded border-2 border-paper-ink bg-white px-2 font-mono text-xs" />
                </label>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-2 text-xs font-bold text-paper hover:opacity-90" onclick={() => triggerCasino("custom")}>
                Spin Custom
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss px-2 text-xs font-bold text-white hover:opacity-90" onclick={() => triggerCasino("loss")}>
                Test Loss
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-gain px-2 text-xs font-bold text-white hover:opacity-90" onclick={() => triggerCasino("win")}>
                Test Win
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-2 text-xs font-bold text-paper-ink hover:opacity-90" onclick={() => triggerCasino("jackpot")}>
                Jackpot!
              </button>
            </div>
          </div>

          <!-- 3D OLED Black Tarot Mystery Reveal -->
          <div class="retro-shadow space-y-3.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
            <div class="flex items-center justify-between border-b border-paper-rule pb-2">
              <h3 class="font-display text-xl font-bold">🃏 3D Tarot Mystery Card</h3>
              <span class="rounded border border-paper-rule bg-white/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">{chanceCardOptions.length} Cards</span>
            </div>

            <div class="space-y-1 text-xs font-bold">
              <span class="font-mono text-[10px] uppercase tracking-wider opacity-70">Choose Card</span>
              <CustomSelect label="Mystery Card" fullWidth bind:value={selectedCardId} options={chanceCardOptions} />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper hover:opacity-90" onclick={() => triggerTarot(selectedCardId)}>
                Reveal Selected
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3 text-xs font-bold hover:bg-paper-rule/25" onclick={() => triggerTarot()}>
                Random Card
              </button>
            </div>
          </div>

          <!-- Lloyd Frontera Bankruptcy Reveal -->
          <div class="retro-shadow space-y-3.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
            <div class="flex items-center justify-between border-b border-paper-rule pb-2">
              <h3 class="font-display text-xl font-bold">😭 Bankruptcy Reveal</h3>
              <span class="rounded border border-paper-rule bg-white/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">3-Beat WebP</span>
            </div>
            <p class="text-xs opacity-75">Preview both the bank bankruptcy sob and the creditor inheritance 3-beat animation.</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-loss px-3 text-xs font-bold text-white hover:opacity-90" onclick={() => triggerBankrupt(false)}>
                To Bank (Sob)
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper hover:opacity-90" onclick={() => triggerBankrupt(true)}>
                To Creditor (3-Beat)
              </button>
            </div>
          </div>

          <!-- 3D Thrown Dice Preview -->
          <div class="retro-shadow space-y-3.5 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink">
            <div class="flex items-center justify-between border-b border-paper-rule pb-2">
              <h3 class="font-display text-xl font-bold">🎲 3D Thrown Dice</h3>
              <span class="rounded border border-paper-rule bg-white/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">1.7s Tumble</span>
            </div>

            <div class="flex min-h-[7rem] flex-col items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-rule bg-[#0e1524] p-4">
              {#if dicePreview}
                {#key dicePreview.id}
                  <div class="flex items-center gap-5">
                    <Dice3D value={dicePreview.die1} size={52} rolling={!dicePreview.settled} variant={0} />
                    <Dice3D value={dicePreview.die2} size={52} rolling={!dicePreview.settled} variant={1} />
                    {#if dicePreview.speedDie}
                      <Dice3D value={dicePreview.speedDie} speed size={52} rolling={!dicePreview.settled} variant={2} />
                    {/if}
                  </div>
                  <div class="mt-3 font-mono text-[10.5px] font-bold uppercase tracking-widest {dicePreview.settled ? 'text-amber-300' : 'text-white/55'}">
                    {dicePreview.settled ? `${dicePreview.label} · ${dicePreview.die1}+${dicePreview.die2}` : "Rolling…"}
                  </div>
                {/key}
              {:else}
                <span class="font-mono text-xs text-white/50">Click a preset below to throw 3D dice</span>
              {/if}
            </div>

            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-2 text-xs font-bold text-paper hover:opacity-90" onclick={() => triggerDice("normal")}>
                2d6
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-2 text-xs font-bold hover:bg-paper-rule/25" onclick={() => triggerDice("doubles")}>
                Doubles
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-2 text-xs font-bold hover:bg-paper-rule/25" onclick={() => triggerDice("speed")}>
                Speed Die
              </button>
              <button type="button" class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-amber-300 px-2 text-xs font-bold text-paper-ink hover:opacity-90" onclick={() => triggerDice("triple")}>
                Triple!
              </button>
            </div>
          </div>
        </div>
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
                { value: "mobius", label: "Möbius Citadel" },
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
    {:else if activeTab === "telemetry"}
      <section class="retro-shadow space-y-4 rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-paper-rule pb-3">
          <div>
            <div class="font-mono text-[10px] font-bold uppercase tracking-widest text-loss">Stealth 404 Guard · D1 Logs</div>
            <h2 class="font-display text-2xl font-bold">Möbius Citadel Telemetry</h2>
            <p class="text-xs opacity-75">Heavy balance logs captured silently from completed (and aborted 10+ event) Möbius matches.</p>
          </div>
          <button
            type="button"
            disabled={telemetryLoading}
            class="min-h-10 rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 text-xs font-bold hover:bg-paper-rule/25 disabled:opacity-50"
            onclick={() => void loadTelemetry()}
          >
            {telemetryLoading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {#if telemetryNeedsMigration}
          <div class="rounded border-2 border-amber-500 bg-amber-100 p-3 font-mono text-xs font-bold text-amber-950">
            D1 table <code>mobius_telemetry</code> is not yet created. Apply <code>apps/server/migrations/0003_mobius_telemetry.sql</code> via Wrangler.
          </div>
        {/if}

        {#if telemetryError}
          <div class="rounded border-2 border-loss bg-loss/10 p-3 text-xs font-bold text-loss">{telemetryError}</div>
        {/if}

        {#if telemetryItems.length === 0 && !telemetryLoading}
          <div class="rounded border-2 border-dashed border-paper-rule bg-white/55 p-8 text-center text-sm opacity-75">
            No Möbius Citadel telemetry logs yet. Finish a match in Sandbox or live play and hit Refresh!
          </div>
        {:else}
          <div class="space-y-3">
            {#each telemetryItems as item (item.id)}
              <div class="space-y-2.5 rounded-[var(--radius-control)] border-2 border-paper-rule bg-white/80 p-3.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-display text-base font-bold">Room #{item.roomCode}</span>
                      <span class="rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase {item.isSandbox ? 'border-amber-600/50 bg-amber-200/80 text-amber-950' : 'border-emerald-700/50 bg-emerald-200/80 text-emerald-950'}">
                        {item.isSandbox ? "Sandbox" : "Live"}
                      </span>
                      <span class="font-mono text-xs font-bold opacity-75">{item.playerCount}p · {item.rounds}r · {Math.round(item.durationMs / 60000)}m</span>
                    </div>
                    <div class="font-mono text-[10.5px] opacity-65">
                      {new Date(item.createdAtMs).toLocaleString()} · Winner: <strong>{item.winnerName ?? "In-progress / aborted"}</strong> · {item.summary.totalEvents ?? 0} events
                    </div>
                  </div>
                  <div class="flex gap-2">
                    <a
                      href="/api/dev/telemetry/{encodeURIComponent(item.id)}/export"
                      download="mobius-telemetry-{item.roomCode}.json"
                      class="flex min-h-9 items-center rounded border-2 border-paper-ink bg-paper-ink px-3 text-xs font-bold text-paper hover:opacity-90"
                    >
                      Download JSON
                    </a>
                    <button
                      type="button"
                      class="min-h-9 rounded border-2 border-loss/70 bg-loss/10 px-2.5 text-xs font-bold text-loss hover:bg-loss/20"
                      onclick={() => void deleteTelemetry(item.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2 font-mono text-[10.5px] sm:grid-cols-4">
                  <div class="rounded border border-paper-rule bg-paper/70 px-2 py-1.5">
                    <div class="opacity-60">Turn ms (avg / med)</div>
                    <div class="font-bold">{item.summary.avgTurnMs ?? 0} / {item.summary.medianTurnMs ?? 0}</div>
                  </div>
                  <div class="rounded border border-paper-rule bg-paper/70 px-2 py-1.5">
                    <div class="opacity-60">Rings Unlocked</div>
                    <div class="font-bold">Mid R{item.summary.ringUnlockRounds?.mid ?? "—"} · Core R{item.summary.ringUnlockRounds?.inner ?? "—"}</div>
                  </div>
                  <div class="rounded border border-paper-rule bg-paper/70 px-2 py-1.5">
                    <div class="opacity-60">Era Switches</div>
                    <div class="font-bold">3d6 R{item.summary.eraSwitchRounds?.era2 ?? "—"} · 4d6 R{item.summary.eraSwitchRounds?.era3 ?? "—"}</div>
                  </div>
                  <div class="rounded border border-paper-rule bg-paper/70 px-2 py-1.5">
                    <div class="opacity-60">Escapes / Bankrupts</div>
                    <div class="font-bold">{item.summary.diagonalEscapes ?? 0} / {item.summary.bankruptcies?.length ?? 0}</div>
                  </div>
                </div>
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

        <h3 class="font-display text-lg font-bold">Classic Board (40 tiles)</h3>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {#each BOARD_SPACES as space}
            <div class="flex flex-col items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-line bg-[var(--tile-bg)] p-3 text-center text-[var(--tile-ink)]">
              <div class="flex h-12 w-full items-center justify-center overflow-hidden">
                <CompanyEmblem {space} size={40} />
              </div>
              <div class="text-xs font-bold leading-tight">{space.name}</div>
              <div class="font-mono text-[10px] opacity-60">#{space.position}</div>
            </div>
          {/each}
        </div>

        <h3 class="pt-2 font-display text-lg font-bold">Möbius-Only Tiles (X + Ring 1 &amp; 2 Crests)</h3>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {#each [MOBIUS_SPACES[19]!, ...MOBIUS_SPACES.slice(32)] as space (space.position)}
            <div class="flex flex-col items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-line bg-[var(--tile-bg)] p-3 text-center text-[var(--tile-ink)]">
              <div class="flex h-12 w-full items-center justify-center overflow-hidden">
                <CompanyEmblem {space} size={44} />
              </div>
              <div class="text-xs font-bold leading-tight">{space.name}</div>
              <div class="font-mono text-[10px] opacity-60">R{space.ring ?? 0} · #{space.position}</div>
            </div>
          {/each}
        </div>
      </section>
    {/if}
  </div>

  {#if casinoPreview}
    {#key casinoPreview.id}
      <CasinoRevealModal
        playerName={casinoPreview.playerName}
        betAmount={casinoPreview.betAmount}
        picks={casinoPreview.picks}
        rolled={casinoPreview.rolled}
        wonDie={casinoPreview.wonDie}
        diePayout={casinoPreview.diePayout}
        wonJackpot={casinoPreview.wonJackpot}
        jackpotPayout={casinoPreview.jackpotPayout}
        onDismiss={() => (casinoPreview = null)}
      />
    {/key}
  {/if}

  {#if tarotPreview}
    {#key tarotPreview.id}
      <TarotRevealModal
        cardId={tarotPreview.cardId}
        title={tarotPreview.title}
        description={tarotPreview.description}
        drawerName={tarotPreview.drawerName}
        onDismiss={() => (tarotPreview = null)}
      />
    {/key}
  {/if}

  {#if bankruptPreview}
    {#key bankruptPreview.id}
      <BankruptRevealModal
        playerName={bankruptPreview.playerName}
        creditorName={bankruptPreview.creditorName}
        inherited={bankruptPreview.inherited}
        cashTransferred={bankruptPreview.cashTransferred}
        propCount={bankruptPreview.propCount}
        onDismiss={() => (bankruptPreview = null)}
      />
    {/key}
  {/if}
{/if}

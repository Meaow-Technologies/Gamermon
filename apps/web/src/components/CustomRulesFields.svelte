<script lang="ts">
  import type { CustomRulesInput } from "@gamermon/shared";
  import CustomSelect from "./CustomSelect.svelte";

  let {
    rules = $bindable(),
    compact = false,
  }: {
    rules: CustomRulesInput;
    compact?: boolean;
  } = $props();

  const CASH_OPTIONS = [5000, 7500, 10000, 12500, 15000, 17500, 20000, 25000, 30000, 40000, 50000].map(
    (v) => ({ value: String(v), label: `$${v.toLocaleString()}` }),
  );
  const TURN_OPTIONS = [30, 45, 60, 75, 90, 120].map((v) => ({ value: String(v), label: `${v}s` }));
  const SALARY_OPTIONS = [15, 20, 30, 45, 60, 90, 120].map((v) => ({
    value: String(v),
    label: `${v} min`,
  }));
  const MORTGAGE_OPTIONS = [3, 5, 7, 10, 12, 15].map((v) => ({
    value: String(v),
    label: `${v} rounds`,
  }));
  const JOIN_ROUND_OPTIONS = [1, 3, 5, 8, 10, 12, 15, 21].map((v) => ({
    value: String(v),
    label: `Round ${v}`,
  }));
  const SELL_BACK_OPTIONS = [
    { value: "0.5", label: "50%" },
    { value: "0.75", label: "75%" },
    { value: "1", label: "100%" },
  ];

  function applyBasePreset(baseMode: "classic" | "speed"): void {
    if (baseMode === "speed") {
      rules = {
        ...rules,
        baseMode: "speed",
        startingCash: 17500,
        turnTimerSeconds: 45,
        salaryStopMinutes: 30,
        buildEvenly: false,
        speedDieEnabled: true,
        speedDieJoinRound: 8,
      };
    } else {
      rules = {
        ...rules,
        baseMode: "classic",
        startingCash: 15000,
        turnTimerSeconds: 75,
        salaryStopMinutes: 46,
        buildEvenly: true,
        speedDieEnabled: false,
        speedDieJoinRound: 8,
      };
    }
  }
</script>

<div class="space-y-3 rounded-[var(--radius-control)] border-2 border-paper-ink/25 bg-white/55 {compact ? 'p-3 text-xs' : 'p-4 text-xs'}">
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-paper-rule pb-2">
    <div>
      <div class="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-paper-ink">
        Custom Rules Builder
      </div>
      <div class="text-[10.5px] font-normal opacity-70">
        Tune economy, timers, building limits, Speed Die, and auction rules.
      </div>
    </div>
    <div class="flex overflow-hidden rounded-[var(--radius-control)] border-2 border-paper-ink text-[11px] font-bold">
      <button
        type="button"
        class="px-2.5 py-1 {(rules.baseMode ?? 'classic') === 'classic' ? 'bg-paper-ink text-paper' : 'bg-white text-paper-ink'}"
        onclick={() => applyBasePreset("classic")}
      >
        Classic base
      </button>
      <button
        type="button"
        class="px-2.5 py-1 {rules.baseMode === 'speed' ? 'bg-paper-ink text-paper' : 'bg-white text-paper-ink'}"
        onclick={() => applyBasePreset("speed")}
      >
        Speed base
      </button>
    </div>
  </div>

  <!-- Core numeric dropdowns (CustomSelect only — zero native selects) -->
  <div class="grid gap-2.5 sm:grid-cols-2">
    <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
      <span>Starting Cash</span>
      <CustomSelect
        label="Starting Cash"
        align="right"
        compact
        bind:value={
          () => String(rules.startingCash ?? 15000),
          (v) => (rules = { ...rules, startingCash: Number(v) })
        }
        options={CASH_OPTIONS}
      />
    </div>

    <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
      <span>Turn Timer</span>
      <CustomSelect
        label="Turn Timer"
        align="right"
        compact
        bind:value={
          () => String(rules.turnTimerSeconds ?? 75),
          (v) => (rules = { ...rules, turnTimerSeconds: Number(v) })
        }
        options={TURN_OPTIONS}
      />
    </div>

    <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
      <span>GO Salary Stops</span>
      <CustomSelect
        label="GO Salary Stops"
        align="right"
        compact
        bind:value={
          () => String(rules.salaryStopMinutes ?? 45),
          (v) => (rules = { ...rules, salaryStopMinutes: Number(v) })
        }
        options={SALARY_OPTIONS}
      />
    </div>

    <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
      <span>Mortgage Expiry</span>
      <CustomSelect
        label="Mortgage Expiry"
        align="right"
        compact
        bind:value={
          () => String(rules.mortgageDurationRounds ?? 7),
          (v) => (rules = { ...rules, mortgageDurationRounds: Number(v) })
        }
        options={MORTGAGE_OPTIONS}
      />
    </div>

    <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
      <span>Sell-Back Refund</span>
      <CustomSelect
        label="Sell-Back Refund"
        align="right"
        compact
        bind:value={
          () => String(rules.buildingSellBackRatio ?? 1),
          (v) => (rules = { ...rules, buildingSellBackRatio: Number(v) as 0.5 | 0.75 | 1 })
        }
        options={SELL_BACK_OPTIONS}
      />
    </div>

    {#if rules.speedDieEnabled}
      <div class="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1 font-bold">
        <span>Speed Die Enters</span>
        <CustomSelect
          label="Speed Die Join Round"
          align="right"
          compact
          bind:value={
            () => String(rules.speedDieJoinRound ?? 8),
            (v) => (rules = { ...rules, speedDieJoinRound: Number(v) })
          }
          options={JOIN_ROUND_OPTIONS}
        />
      </div>
    {/if}
  </div>

  <!-- Custom mechanic toggles -->
  <div class="grid gap-2 sm:grid-cols-2">
    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Speed Die (3rd die)</span>
      <input
        type="checkbox"
        checked={Boolean(rules.speedDieEnabled)}
        onchange={(e) =>
          (rules = { ...rules, speedDieEnabled: (e.currentTarget as HTMLInputElement).checked })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Build Evenly</span>
      <input
        type="checkbox"
        checked={rules.buildEvenly ?? true}
        onchange={(e) =>
          (rules = { ...rules, buildEvenly: (e.currentTarget as HTMLInputElement).checked })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Max 1 Build / Group / Turn</span>
      <input
        type="checkbox"
        checked={rules.oneBuildPerGroupPerTurn ?? true}
        onchange={(e) =>
          (rules = {
            ...rules,
            oneBuildPerGroupPerTurn: (e.currentTarget as HTMLInputElement).checked,
          })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Exclude Auction Decliner</span>
      <input
        type="checkbox"
        checked={rules.auctionExcludeDecliner ?? true}
        onchange={(e) =>
          (rules = {
            ...rules,
            auctionExcludeDecliner: (e.currentTarget as HTMLInputElement).checked,
          })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Allow Custom Auction Bids</span>
      <input
        type="checkbox"
        checked={rules.auctionAllowCustomBid ?? true}
        onchange={(e) =>
          (rules = {
            ...rules,
            auctionAllowCustomBid: (e.currentTarget as HTMLInputElement).checked,
          })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold">
      <span>Auction Own Mortgage</span>
      <input
        type="checkbox"
        checked={Boolean(rules.auctionOwnMortgage)}
        onchange={(e) =>
          (rules = {
            ...rules,
            auctionOwnMortgage: (e.currentTarget as HTMLInputElement).checked,
          })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>

    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-paper-rule bg-white/80 px-2.5 py-1.5 font-bold sm:col-span-2">
      <span>Field Destruction Mystery Card (Showdown 24th card)</span>
      <input
        type="checkbox"
        checked={Boolean(rules.fieldDestructionCard)}
        onchange={(e) =>
          (rules = {
            ...rules,
            fieldDestructionCard: (e.currentTarget as HTMLInputElement).checked,
          })}
        class="h-4 w-4 accent-paper-ink"
      />
    </label>
  </div>
</div>

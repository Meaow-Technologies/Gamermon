<script lang="ts">
  import type { RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash } from "./art/boardData.js";

  let { rules, onClose }: { rules: RulesConfig; onClose: () => void } = $props();
</script>

<div class="retro-shadow flex max-h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex shrink-0 items-center justify-between gap-3 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
    <div>
      <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">House Rules</div>
      <h3 class="font-display text-lg font-bold leading-tight">Table Rules</h3>
    </div>
    <button
      type="button"
      aria-label="Close rules"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-xs font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-[13px] leading-relaxed">
    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">Building ({rules.requireFullSetToBuild ? "Classic Full Set" : "Logic 1 Sector-Scaled"})</div>
      <p class="mt-0.5 opacity-80">
        {rules.requireFullSetToBuild
          ? "Full color set required before building."
          : "No full set needed: 1 owned → Lv 2 · 2 of 3 owned → Lv 3 · Full set → Lv 5 Corporation."}
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">Color-Set Bonus ({rules.setCompletionBonusEnabled ? "On" : "Off"})</div>
      <p class="mt-0.5 opacity-80">
        First player to complete each buildable color set receives a free one-time +1 level on every unmortgaged tile in that sector.
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">Unbiased Dice &amp; Reroll ({rules.rerollChargesEnabled ? "On" : "Off"})</div>
      <p class="mt-0.5 opacity-80">
        Pure unbiased 2d6 via CSPRNG + SHA-256 live table entropy and exact rejection sampling (no bag cushion, no streak guardrail). Passing GO while salary is active grants max 1 ⚡ Reroll Charge (kept even after salary ends).
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">Economy-Aware Anonymous Auctions</div>
      <p class="mt-0.5 opacity-80">
        Applies only to auctions (direct buys, rents, taxes, and events stay at 100%). Both the opening price and the max-decrease reserve floor scale intelligently from each company's base-price tier, table liquidity, scarcity, set heat, and rent-tax cooling (absolute $150 floor). Unaffordable lots go unsold. Opponents bid behind mythological masks until the gavel drops (teammates stay visible in 2v2).
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">Economy &amp; Rent Tax ({rules.rentTaxMode.toUpperCase()})</div>
      <p class="mt-0.5 opacity-80">
        GO salary {fmtCash(rules.goSalary)} (+{fmtCash(rules.goLandingBonus)} landing) stops at min {rules.salaryStopMinutes}.
        {#if rules.rentTaxMode === "off"}
          Rent tax is OFF (pure player-vs-player bankruptcies).
        {:else}
          Rent tax starts min {rules.rentTaxStartMinutes} at {Math.round(rules.rentTaxStartPercent * 100)}% → {Math.round(rules.rentTaxMaxPercent * 100)}% cap (owner payout only).
        {/if}
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">24-Card Mystery Deck (Public Reveal)</div>
      <p class="mt-0.5 opacity-80">
        24 standard cards (25 in Showdown / Field Destruction). Every drawn card is revealed to everyone — includes Shared Cash Gift ({fmtCash(rules.sharedCashGiftAmount)} each), Self/Other Level Up (bypasses Logic 1 cap), Self/Other Demolition, and Surprise Auction.
      </p>
    </div>
  </div>
</div>

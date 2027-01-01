<script lang="ts">
  import type { RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash } from "./art/boardData.js";

  let { rules, onClose }: { rules: RulesConfig; onClose: () => void } = $props();
</script>

<div
  class="flex max-h-full w-full flex-col overflow-hidden rounded-[6px] border-2 border-paper-ink bg-paper text-paper-ink"
  style="box-shadow: 0 0 28px -8px rgba(56,189,248,0.28), 0 18px 36px rgba(0,0,0,0.42);"
>
  <div class="flex shrink-0 items-center justify-between bg-paper-ink px-4 py-2.5 text-paper">
    <h3 class="font-display text-lg font-bold leading-tight">Table Rules</h3>
    <button
      type="button"
      class="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs font-bold text-paper hover:bg-white/25"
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
      <div class="font-bold">23-Card Mystery Deck (Public Reveal)</div>
      <p class="mt-0.5 opacity-80">
        Every drawn card is revealed to everyone. Includes Shared Cash Gift ({fmtCash(rules.sharedCashGiftAmount)} each), Self/Other Level Up (bypasses Logic 1 cap), and Self/Other Demolition.
      </p>
    </div>
  </div>
</div>

<script lang="ts">
  import type { RulesConfig } from "@gamermon/monopoly-engine";
  import { fmtCash } from "./art/boardData.js";

  let { rules, onClose }: { rules: RulesConfig; onClose: () => void } = $props();
</script>

<div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex items-center justify-between border-b-2 border-paper-rule px-3.5 py-2.5">
    <h3 class="font-display text-lg font-bold leading-tight">Table Rules</h3>
    <button
      type="button"
      class="flex h-8 w-8 items-center justify-center rounded border-2 border-paper-rule text-xs font-bold hover:border-paper-ink"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs leading-relaxed">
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
      <div class="font-bold">Hybrid Fate Dice &amp; Reroll ({rules.rerollChargesEnabled ? "On" : "Off"})</div>
      <p class="mt-0.5 opacity-80">
        75% shuffled 36-combo bag (reshuffled at ≤12 left) + 25% pure luck 2d6. Passing GO while salary is active grants max 1 ⚡ Reroll Charge (kept even after salary ends).
      </p>
    </div>

    <div class="rounded border border-paper-rule bg-white/60 p-2.5">
      <div class="font-bold">10%-Open Round-Robin Auctions</div>
      <p class="mt-0.5 opacity-80">
        Declined companies open at {Math.round(rules.auctionOpeningPriceRatio * 100)}% price with 20s turns and +$2/+$10/+$50/+$100 + custom bids.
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

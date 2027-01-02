<script lang="ts">
  import { prefs, setEdition } from "../lib/preferences.svelte.js";

  const TOP_COLORS = [
    "var(--sector-supermarkets)",
    "transparent",
    "var(--sector-supermarkets)",
    "transparent",
    "var(--sector-finance)",
    "var(--sector-apparel)",
    "transparent",
    "var(--sector-apparel)",
    "var(--sector-apparel)",
  ];
  const RIGHT_COLORS = [
    "var(--sector-cafes)",
    "var(--sector-industry)",
    "var(--sector-cafes)",
    "var(--sector-cafes)",
    "var(--sector-finance)",
    "var(--sector-social)",
    "transparent",
    "var(--sector-social)",
    "var(--sector-social)",
  ];
  const BOTTOM_COLORS = [
    "var(--sector-airlines)",
    "transparent",
    "var(--sector-airlines)",
    "var(--sector-airlines)",
    "var(--sector-finance)",
    "var(--sector-marketplaces)",
    "var(--sector-marketplaces)",
    "var(--sector-industry)",
    "var(--sector-marketplaces)",
  ];
  const LEFT_COLORS = [
    "var(--sector-automotive)",
    "var(--sector-automotive)",
    "transparent",
    "var(--sector-automotive)",
    "var(--sector-finance)",
    "transparent",
    "var(--sector-technology)",
    "transparent",
    "var(--sector-technology)",
  ];
</script>

<div class="retro-shadow rounded-[var(--radius-card)] border-2 border-line-strong bg-[var(--board-outer)] p-3 sm:p-4">
  <!-- Mini Board Preview -->
  <div class="grid aspect-square w-full grid-cols-11 grid-rows-11 gap-[2px] rounded-[var(--radius-control)] border-2 border-line-strong bg-[var(--board-cavity)] p-[2px]">
    <!-- Top row -->
    <div class="flex items-center justify-center rounded-[2px] bg-[var(--tile-bg)] font-mono text-[8px] font-extrabold text-[var(--tile-ink)]">
      GO
    </div>
    {#each TOP_COLORS as c}
      <div class="flex flex-col overflow-hidden rounded-[2px] bg-[var(--tile-bg)]">
        <div class="h-[30%] w-full" style="background:{c}"></div>
      </div>
    {/each}
    <div class="flex items-center justify-center rounded-[2px] bg-[var(--tile-bg)] font-mono text-[7px] font-extrabold text-[var(--tile-ink)]">
      JAIL
    </div>

    <!-- Center cavity + side rails -->
    {#each Array(9) as _, rowIdx}
      <div class="flex overflow-hidden rounded-[2px] bg-[var(--tile-bg)]">
        <div class="ml-auto h-full w-[30%]" style="background:{LEFT_COLORS[8 - rowIdx]}"></div>
      </div>

      {#if rowIdx === 0}
        <div
          class="col-span-9 row-span-9 flex flex-col items-center justify-center gap-3 p-3 text-center"
        >
          <div class="retro-shadow flex items-center gap-2">
            <div class="flex h-10 w-10 -rotate-6 items-center justify-center rounded-[6px] border-2 border-[var(--dice-pip)] bg-[var(--dice-face)] shadow-sm sm:h-12 sm:w-12">
              <div class="grid grid-cols-2 gap-1.5">
                <span class="h-1.5 w-1.5 rounded-full bg-[var(--dice-pip)] sm:h-2 sm:w-2"></span>
                <span class="h-1.5 w-1.5 rounded-full bg-[var(--dice-pip)] sm:h-2 sm:w-2"></span>
                <span class="h-1.5 w-1.5 rounded-full bg-[var(--dice-pip)] sm:h-2 sm:w-2"></span>
                <span class="h-1.5 w-1.5 rounded-full bg-[var(--dice-pip)] sm:h-2 sm:w-2"></span>
              </div>
            </div>
            <div class="flex h-10 w-10 rotate-6 items-center justify-center rounded-[6px] border-2 border-[var(--dice-pip)] bg-[var(--dice-face)] shadow-sm sm:h-12 sm:w-12">
              <span class="h-2.5 w-2.5 rounded-full bg-loss sm:h-3 sm:w-3"></span>
            </div>
          </div>

          <div class="rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper px-3 py-2 text-paper-ink sm:px-4">
            <div class="font-mono text-[10px] font-bold uppercase tracking-widest opacity-70">
              {prefs.edition === "vintage"
                ? "90s Vibrant Edition"
                : prefs.edition === "mythology"
                  ? "Mythology Edition"
                  : prefs.edition === "xianxia"
                    ? "Xianxia Edition"
                    : "Modern Edition"}
            </div>
            <div class="font-display text-sm font-bold sm:text-base">
              40 spaces · 24 Mystery cards
            </div>
          </div>

          <div class="flex flex-wrap justify-center gap-1.5">
            <button
              type="button"
              class="min-h-8 rounded-[var(--radius-control)] border-2 px-2.5 text-[11px] font-bold transition-colors {prefs.edition ===
              'modern'
                ? 'border-accent bg-accent text-accent-ink'
                : 'border-white/30 bg-black/25 text-white hover:bg-black/40'}"
              onclick={() => setEdition("modern")}
            >
              Modern
            </button>
            <button
              type="button"
              class="min-h-8 rounded-[var(--radius-control)] border-2 px-2.5 text-[11px] font-bold transition-colors {prefs.edition ===
              'vintage'
                ? 'border-[#1d1233] bg-[#ffd60a] text-[#1d1233]'
                : 'border-white/30 bg-black/25 text-white hover:bg-black/40'}"
              onclick={() => setEdition("vintage")}
            >
              Vintage
            </button>
            <button
              type="button"
              class="min-h-8 rounded-[var(--radius-control)] border-2 px-2.5 text-[11px] font-bold transition-colors {prefs.edition ===
              'mythology'
                ? 'border-[#3b2a1e] bg-[#d97706] text-white'
                : 'border-white/30 bg-black/25 text-white hover:bg-black/40'}"
              onclick={() => setEdition("mythology")}
            >
              Mythology
            </button>
            <button
              type="button"
              class="min-h-8 rounded-[var(--radius-control)] border-2 px-2.5 text-[11px] font-bold transition-colors {prefs.edition ===
              'xianxia'
                ? 'border-[#13312b] bg-[#0f766e] text-white'
                : 'border-white/30 bg-black/25 text-white hover:bg-black/40'}"
              onclick={() => setEdition("xianxia")}
            >
              Xianxia
            </button>
          </div>
        </div>
      {/if}

      <div class="flex overflow-hidden rounded-[2px] bg-[var(--tile-bg)]">
        <div class="h-full w-[30%]" style="background:{RIGHT_COLORS[rowIdx]}"></div>
      </div>
    {/each}

    <!-- Bottom row -->
    <div class="flex items-center justify-center rounded-[2px] bg-[var(--tile-bg)] font-mono text-[6px] font-extrabold text-[var(--tile-ink)]">
      GTJ
    </div>
    {#each BOTTOM_COLORS as c}
      <div class="flex flex-col overflow-hidden rounded-[2px] bg-[var(--tile-bg)]">
        <div class="mt-auto h-[30%] w-full" style="background:{c}"></div>
      </div>
    {/each}
    <div class="flex items-center justify-center rounded-[2px] bg-[var(--tile-bg)] font-mono text-[6px] font-extrabold text-[var(--tile-ink)]">
      777
    </div>
  </div>
</div>

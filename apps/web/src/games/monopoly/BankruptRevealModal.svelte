<script lang="ts">
  import { fmtCash } from "./art/boardData.js";

  let {
    playerName,
    creditorName = null,
    inherited = false,
    cashTransferred = 0,
    propCount = 0,
    onDismiss,
  }: {
    playerName: string;
    creditorName?: string | null;
    inherited?: boolean;
    cashTransferred?: number;
    propCount?: number;
    onDismiss: () => void;
  } = $props();

  let beat = $state<1 | 2 | 3>(1);

  $effect(() => {
    beat = 1;
    const t2 = setTimeout(() => {
      beat = 2;
    }, 1350);
    const t3 = creditorName
      ? setTimeout(() => {
          beat = 3;
        }, 2650)
      : null;
    return () => {
      clearTimeout(t2);
      if (t3) clearTimeout(t3);
    };
  });
</script>

<!-- Dramatic 3-Beat Bankruptcy Animation — shown to EVERYONE! -->
<div
  class="gm-bankrupt-scrim fixed inset-0 z-[76] flex flex-col items-center justify-center bg-black/82 p-4"
  role="dialog"
  aria-modal="true"
  aria-label={`${playerName} went bankrupt`}
  tabindex="0"
  onclick={onDismiss}
  onkeydown={(e) => {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") onDismiss();
  }}
>
  <!-- Preload beats 2 & 3 so cuts happen with zero flicker on mobile networks -->
  <img src="/memes/bankrupt-despair.jpg" alt="" class="hidden" aria-hidden="true" />
  {#if creditorName}
    <img src="/memes/bankrupt-collector.jpg" alt="" class="hidden" aria-hidden="true" />
  {/if}
  <div class="relative w-full max-w-sm">
    <!-- Animated stylized teardrops -->
    {#if beat === 1 || beat === 2}
      <div class="pointer-events-none absolute -top-4 inset-x-0 z-20 flex justify-around" aria-hidden="true">
        <span class="gm-tear" style="--delay: 0.1s;">💧</span>
        <span class="gm-tear" style="--delay: 0.45s;">💧</span>
        <span class="gm-tear" style="--delay: 0.8s;">💧</span>
        <span class="gm-tear" style="--delay: 1.1s;">💧</span>
      </div>
    {/if}

    {#if beat === 1}
      <!-- Beat 1: Lloyd sobbing into his hands -->
      <div class="gm-bankrupt-panel gm-lloyd-sob overflow-hidden rounded-[10px] border-4 border-loss bg-[#120b0c] shadow-2xl">
        <div class="relative aspect-[4/3] w-full overflow-hidden bg-black">
          <img
            src="/memes/bankrupt-sob.jpg"
            alt="Bankrupt player crying"
            class="h-full w-full object-cover object-center"
          />
          <div class="gm-stamp absolute left-1/2 top-3 -translate-x-1/2 rounded border-2 border-white bg-loss px-4 py-1 font-display text-2xl font-black uppercase tracking-wider text-white shadow-lg">
            BANKRUPT!
          </div>
        </div>
        <div class="space-y-1 bg-[#180c0e] p-3.5 text-center text-white">
          <div class="font-display text-xl font-bold leading-tight">{playerName}</div>
          <div class="font-mono text-xs font-bold uppercase tracking-wider text-red-300">
            Financial devastation…
          </div>
        </div>
      </div>
    {:else if beat === 2}
      <!-- Beat 2: Despair zoom-cut (cropped cleanly to hide comic reader chrome) -->
      <div class="gm-bankrupt-panel gm-lloyd-zoom overflow-hidden rounded-[10px] border-4 border-amber-400 bg-[#140906] shadow-2xl">
        <div class="relative aspect-[4/3] w-full overflow-hidden bg-black">
          <img
            src="/memes/bankrupt-despair.jpg"
            alt="Bankrupt player despairing"
            class="h-full w-full object-cover object-top"
          />
          <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-3 text-center">
            <span class="font-display text-2xl font-black uppercase tracking-wide text-amber-300">
              IT'S ALL GONE!
            </span>
          </div>
        </div>
        <div class="space-y-1 bg-[#1c0c08] p-3.5 text-center text-white">
          <div class="font-display text-lg font-bold leading-tight">
            {#if creditorName}
              {inherited
                ? `${creditorName} inherited everything!`
                : `${creditorName} wiped out ${playerName}!`}
            {:else}
              The Bank reclaimed everything!
            {/if}
          </div>
          {#if cashTransferred > 0 || propCount > 0}
            <div class="font-mono text-xs font-bold text-amber-200 tabular-nums">
              {fmtCash(cashTransferred)} · {propCount} propert{propCount === 1 ? "y" : "ies"} transferred
            </div>
          {/if}
        </div>
      </div>
    {:else}
      <!-- Beat 3: Creditor grin with shovel! -->
      <div class="gm-bankrupt-panel gm-lloyd-grin overflow-hidden rounded-[10px] border-4 border-gain bg-[#0b1510] shadow-2xl">
        <div class="relative aspect-[4/3] w-full overflow-hidden bg-black">
          <img
            src="/memes/bankrupt-collector.jpg"
            alt="Victorious creditor grinning"
            class="h-full w-full object-cover object-center"
          />
          <div class="absolute left-1/2 top-3 -translate-x-1/2 rounded border-2 border-white bg-gain px-3.5 py-1 font-mono text-xs font-black uppercase tracking-widest text-white shadow-lg">
            {inherited ? "INHERITED" : "CLAIMED!"}
          </div>
        </div>
        <div class="space-y-1 bg-[#0b1912] p-3.5 text-center text-white">
          <div class="font-display text-xl font-bold leading-tight text-emerald-300">{creditorName}</div>
          <div class="font-mono text-xs font-bold text-white/85 tabular-nums">
            Collected {fmtCash(cashTransferred)} &amp; {propCount} propert{propCount === 1 ? "y" : "ies"}
          </div>
        </div>
      </div>
    {/if}
  </div>

  <div class="mt-4 font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-400">
    Tap anywhere to skip
  </div>
</div>

<style>
  @keyframes gmBankruptScrimIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  .gm-bankrupt-scrim {
    animation: gmBankruptScrimIn 0.2s ease-out both;
  }

  @keyframes gmLloydSob {
    0% { opacity: 0; transform: scale(0.75) rotate(-4deg); }
    18% { opacity: 1; transform: scale(1.04) rotate(2deg); }
    32% { transform: scale(0.99) rotate(-2deg); }
    48% { transform: scale(1.01) rotate(1.5deg); }
    65% { transform: scale(1) rotate(-1deg); }
    82% { transform: scale(1) rotate(1deg); }
    100% { transform: scale(1) rotate(0deg); }
  }
  .gm-lloyd-sob {
    animation: gmLloydSob 0.9s linear both;
    will-change: transform, opacity;
  }

  @keyframes gmLloydZoom {
    0% { opacity: 0; transform: scale(1.18) rotate(2deg); }
    24% { opacity: 1; transform: scale(0.98) rotate(-1deg); }
    100% { opacity: 1; transform: scale(1) rotate(0deg); }
  }
  .gm-lloyd-zoom {
    animation: gmLloydZoom 0.48s cubic-bezier(0.22, 1, 0.36, 1) both;
    will-change: transform, opacity;
  }

  @keyframes gmLloydGrin {
    0% { opacity: 0; transform: translate3d(0, 34px, 0) scale(0.84) rotate(-3deg); }
    35% { opacity: 1; transform: translate3d(0, -6px, 0) scale(1.04) rotate(1.5deg); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1) rotate(0deg); }
  }
  .gm-lloyd-grin {
    animation: gmLloydGrin 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
    will-change: transform, opacity;
  }

  @keyframes gmStamp {
    0% { opacity: 0; transform: translate(-50%, -12px) scale(2.1) rotate(-12deg); }
    55% { opacity: 1; transform: translate(-50%, 0) scale(0.95) rotate(-4deg); }
    100% { opacity: 1; transform: translate(-50%, 0) scale(1) rotate(-5deg); }
  }
  .gm-stamp {
    animation: gmStamp 0.42s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both;
  }

  @keyframes gmTearDrop {
    0% { opacity: 0; transform: translate3d(0, 0, 0) scale(0.7); }
    25% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(0, 180px, 0) scale(1.1); }
  }
  .gm-tear {
    font-size: 1.4rem;
    animation: gmTearDrop 1.15s ease-in var(--delay, 0s) infinite both;
    will-change: transform, opacity;
  }
</style>

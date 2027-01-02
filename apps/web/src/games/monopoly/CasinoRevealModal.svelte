<script lang="ts">
  import { fmtCash } from "./art/boardData.js";

  let {
    playerName,
    betAmount,
    picks,
    rolled,
    wonDie,
    diePayout,
    wonJackpot,
    jackpotPayout,
    onDismiss,
  }: {
    playerName: string;
    betAmount: number;
    picks: number[];
    rolled: number;
    wonDie: boolean;
    diePayout: number;
    wonJackpot: boolean;
    jackpotPayout: number;
    onDismiss: () => void;
  } = $props();

  // Single 3D hexagonal reel drum: 6 faces spaced 60deg around X axis.
  // Face `n` (1..6) starts at rotateX((n - 1) * 60deg) translateZ(radius).
  // Spinning drum to -((rolled - 1) * 60 + 360 * 3) lands face `rolled` squarely in front.
  const FACES = [1, 2, 3, 4, 5, 6] as const;
  const DRUM_RADIUS_PX = 74;
  const targetAngleDeg = $derived(-((Math.max(1, Math.min(6, rolled)) - 1) * 60 + 360 * 3));

  let spinning = $state(false);
  let leverPulled = $state(false);
  let resultShown = $state(false);

  const totalWin = $derived(diePayout + jackpotPayout);
  const netDelta = $derived(totalWin - betAmount);
  const didLose = $derived(!wonDie && !wonJackpot);

  $effect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      spinning = true;
      resultShown = true;
      return;
    }

    // Beat 1: pull the 3D brass lever sharply forward & down
    const tLever = setTimeout(() => {
      leverPulled = true;
    }, 110);

    // Beat 2: kick the single 3D reel drum into fast spin
    const tSpin = setTimeout(() => {
      spinning = true;
    }, 240);

    // Beat 3: rebound lever back to upright
    const tRebound = setTimeout(() => {
      leverPulled = false;
    }, 520);

    // Beat 4: reveal win / red -$1,000 loss popup right as the drum locks on the rolled face
    const tReveal = setTimeout(() => {
      resultShown = true;
    }, 2280);

    return () => {
      clearTimeout(tLever);
      clearTimeout(tSpin);
      clearTimeout(tRebound);
      clearTimeout(tReveal);
    };
  });
</script>

<!-- 3D Vintage Brass & Burgundy Casino Machine Reveal (shown to EVERYONE at the table!) -->
<div
  class="gm-casino-scrim fixed inset-0 z-[75] flex flex-col items-center justify-center bg-black/78 p-4"
  role="dialog"
  aria-modal="true"
  aria-label={`Casino result for ${playerName}: rolled ${rolled}`}
  tabindex="0"
  onclick={onDismiss}
  onkeydown={(e) => {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") onDismiss();
  }}
>
  <div
    class="gm-casino-stage relative flex flex-col items-center select-none"
    role="presentation"
    onclick={(e) => e.stopPropagation()}
  >
    <!-- Header label above machine -->
    <div class="mb-3 flex max-w-full items-center gap-2 rounded-full border border-amber-300/40 bg-black/65 px-3.5 py-1 font-mono text-[10.5px] font-extrabold uppercase tracking-widest text-amber-200 shadow-lg">
      <span class="max-w-[11rem] truncate">{playerName}</span>
      <span class="opacity-45">·</span>
      <span class="shrink-0 text-amber-400">Casino Spin</span>
    </div>

    <!-- 3D Cabinet Wrapper (lever is positioned absolutely so the cabinet stays dead-center!) -->
    <div class="gm-casino-cabinet-wrap relative flex items-center justify-center">
      <!-- Main Vintage Brass & Burgundy Cabinet -->
      <div class="gm-casino-cabinet relative flex w-[min(17.25rem,calc(100vw-4.75rem))] flex-col items-center sm:w-[19rem]">
        <!-- Star Finial Crest -->
        <div class="gm-casino-star -mb-2 z-20 flex h-8 w-8 items-center justify-center">
          <svg viewBox="0 0 36 36" class="h-8 w-8 drop-shadow-[0_2px_6px_rgba(251,191,36,0.65)]" aria-hidden="true">
            <defs>
              <linearGradient id="gm-star-gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#fef08a" />
                <stop offset="45%" stop-color="#d97706" />
                <stop offset="100%" stop-color="#78350f" />
              </linearGradient>
            </defs>
            <polygon
              points="18,2 22.8,12.2 34,13.6 25.7,21.3 27.9,32.5 18,27 8.1,32.5 10.3,21.3 2,13.6 13.2,12.2"
              fill="url(#gm-star-gold)"
              stroke="#451a03"
              stroke-width="1.5"
              stroke-linejoin="round"
            />
          </svg>
        </div>

        <!-- Arched Marquee Sign -->
        <div class="gm-casino-marquee relative z-10 flex w-[92%] items-center justify-center px-4 pb-2.5 pt-3">
          <div class="gm-casino-marquee-inner flex w-full items-center justify-center py-2">
            <span class="gm-casino-neon font-display text-3xl font-bold italic tracking-wide sm:text-[2.15rem]">
              Casino
            </span>
          </div>
        </div>

        <!-- Brass Crown Cornice -->
        <div class="gm-casino-cornice relative z-20 -mt-0.5 h-3.5 w-[104%] rounded-[4px]"></div>

        <!-- Central Single-Reel Viewport Housing -->
        <div class="gm-casino-mid relative z-10 flex w-full flex-col items-center px-4 pb-3 pt-3.5">
          <!-- Side Chasing Bulbs inside upper frame? Keep clean brass recess around single drum! -->
          <div class="gm-casino-screen-bezel relative flex w-full items-center justify-center rounded-[10px] p-2">
            <!-- Dark Velvet Chamber -->
            <div class="gm-casino-chamber relative flex h-[7.25rem] w-full items-center justify-center overflow-hidden rounded-[6px]">
              <!-- Brass Side Drum Flanges -->
              <div class="pointer-events-none absolute inset-y-2 left-3 w-1.5 rounded-full bg-gradient-to-b from-amber-200/80 via-amber-700 to-amber-950"></div>
              <div class="pointer-events-none absolute inset-y-2 right-3 w-1.5 rounded-full bg-gradient-to-b from-amber-200/80 via-amber-700 to-amber-950"></div>

              <!-- Horizontal Payline Pointers -->
              <div class="pointer-events-none absolute left-5 top-1/2 z-30 h-0 w-0 -translate-y-1/2 border-y-[7px] border-l-[10px] border-y-transparent border-l-amber-400 drop-shadow"></div>
              <div class="pointer-events-none absolute right-5 top-1/2 z-30 h-0 w-0 -translate-y-1/2 border-y-[7px] border-r-[10px] border-y-transparent border-r-amber-400 drop-shadow"></div>

              <!-- Single 3D Cylindrical Drum (faces 1..6) -->
              <div class="gm-reel-perspective relative h-full w-[7.5rem] flex items-center justify-center">
                <div
                  class="gm-reel-drum relative h-[5.25rem] w-full"
                  style="transform: translateZ(-{DRUM_RADIUS_PX}px) rotateX({spinning ? targetAngleDeg : 0}deg);"
                >
                  {#each FACES as face (face)}
                    <div
                      class="gm-reel-face absolute inset-0 flex items-center justify-center rounded-[5px] border-x-2 border-amber-700/70 {resultShown && face === rolled ? (didLose ? 'gm-reel-face-lose' : 'gm-reel-face-win') : ''}"
                      style="transform: rotateX({(face - 1) * 60}deg) translateZ({DRUM_RADIUS_PX}px);"
                    >
                      <span class="font-display text-6xl font-black leading-none tracking-tight {resultShown && face === rolled ? (didLose ? 'text-red-700' : 'text-emerald-700') : 'text-rose-800'}">
                        {face}
                      </span>
                    </div>
                  {/each}
                </div>
              </div>

              <!-- Top/Bottom Cylindrical Vignette Shading & Glass Specular Sheen -->
              <div class="pointer-events-none absolute inset-0 z-20 rounded-[6px] bg-gradient-to-b from-black/75 via-transparent to-black/75"></div>
              <div class="pointer-events-none absolute inset-x-4 top-1.5 z-20 h-3 rounded-full bg-gradient-to-b from-white/30 to-transparent"></div>
            </div>
          </div>

          <!-- Illuminated Control Deck: 6 Number Pips (Picked Highlighted) + Spin Button -->
          <div class="gm-casino-deck mt-2.5 flex w-[104%] items-center justify-between gap-2 rounded-[6px] px-3 py-2">
            <div class="flex items-center gap-1" aria-label={`Picked numbers: ${picks.join(", ")}`}>
              {#each FACES as n (n)}
                <span
                  class="flex h-6 w-6 items-center justify-center rounded-[4px] border font-mono text-[11px] font-black transition-transform {resultShown && n === rolled && picks.includes(n)
                    ? 'scale-110 border-emerald-200 bg-emerald-500 text-white shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                    : picks.includes(n)
                      ? 'border-amber-200 bg-amber-300 text-amber-950 shadow-[0_0_6px_rgba(251,191,36,0.65)]'
                      : 'border-amber-950/70 bg-stone-200/80 text-stone-700 opacity-65'}"
                >
                  {n}
                </span>
              {/each}
            </div>
            <div
              class="gm-casino-spin-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-amber-950 {leverPulled ? 'translate-y-0.5 scale-95' : ''}"
              aria-hidden="true"
            >
              <span class="h-3 w-3 rounded-full bg-amber-200/75"></span>
            </div>
          </div>
        </div>

        <!-- Lower Burgundy Marquee Panel with Chasing Side Bulbs -->
        <div class="gm-casino-lower relative z-10 flex w-full flex-col items-center px-3 pb-3 pt-1">
          <div class="gm-casino-lower-frame relative flex w-full items-center justify-between rounded-[8px] px-2.5 py-2.5">
            <!-- Left chasing bulbs -->
            <div class="flex flex-col gap-1.5" aria-hidden="true">
              {#each [0, 1, 2, 3] as b (b)}
                <span
                  class="gm-casino-bulb h-2 w-2 rounded-full {resultShown && !didLose ? 'gm-casino-bulb-win' : ''}"
                  style="animation-delay: {b * 0.14}s;"
                ></span>
              {/each}
            </div>

            <!-- Center Velvet Emblem -->
            <div class="gm-casino-lower-velvet flex flex-1 flex-col items-center justify-center mx-2 rounded-[5px] px-2 py-2.5">
              <span class="gm-casino-neon-sm font-display text-xl font-bold italic tracking-wide">
                Gamermon
              </span>
              <span class="mt-0.5 font-mono text-[9.5px] font-bold uppercase tracking-widest text-amber-200/80">
                Bet {fmtCash(betAmount)} · {6 / Math.max(1, picks.length)}× Match
              </span>
            </div>

            <!-- Right chasing bulbs -->
            <div class="flex flex-col gap-1.5" aria-hidden="true">
              {#each [0, 1, 2, 3] as b (b)}
                <span
                  class="gm-casino-bulb h-2 w-2 rounded-full {resultShown && !didLose ? 'gm-casino-bulb-win' : ''}"
                  style="animation-delay: {(b + 2) * 0.14}s;"
                ></span>
              {/each}
            </div>
          </div>

          <!-- Recessed Coin Tray Base -->
          <div class="gm-casino-base mt-2 flex h-7 w-[104%] items-center justify-center rounded-[5px]">
            <div class="flex h-4 w-[62%] items-center justify-center rounded-[3px] border border-amber-500/40 bg-slate-950 font-mono text-[10px] font-black tracking-[0.22em] {resultShown ? (didLose ? 'text-red-400' : 'text-emerald-300') : 'text-sky-300'}">
              {resultShown
                ? wonJackpot
                  ? "JACKPOT!"
                  : wonDie
                    ? "WINNER!"
                    : "NO MATCH"
                : spinning
                  ? "SPINNING"
                  : "PULLING"}
            </div>
          </div>
        </div>
      </div>

      <!-- 3D Pull Lever (positioned outside flex flow so cabinet & result stay perfectly centered) -->
      <div class="gm-lever-mount pointer-events-none absolute left-[calc(100%-0.3rem)] top-[48%] flex h-[9.5rem] w-9 -translate-y-1/2 items-end justify-start pb-3" aria-hidden="true">
        <!-- Brass Pivot Socket -->
        <div class="gm-lever-socket relative z-10 h-11 w-5 rounded-r-[8px] border-2 border-l-0 border-amber-950"></div>
        <!-- Animated 3D Shaft + Red Ball Knob -->
        <div
          class="gm-lever-arm absolute bottom-[2.2rem] left-[0.45rem] flex origin-bottom flex-col items-center {leverPulled ? 'gm-lever-pulled' : ''}"
        >
          <div class="gm-lever-knob -mb-1 h-9 w-9 rounded-full border-2 border-red-950"></div>
          <div class="gm-lever-shaft h-[5.75rem] w-2.5 rounded-b-full border border-amber-950"></div>
        </div>
      </div>
    </div>

    <!-- Result Popup Banner (Red -$1,000 loss popup / Green or Gold win popup!) -->
    <div class="mt-4 flex min-h-[4.75rem] w-full items-center justify-center">
      {#if resultShown}
        {#if didLose}
          <div class="gm-casino-pop gm-casino-loss-popup flex flex-col items-center rounded-[10px] border-2 border-red-400 bg-red-950/95 px-6 py-2.5 text-center shadow-[0_12px_36px_rgba(220,38,38,0.55)]">
            <span class="font-display text-3xl font-black leading-none tracking-tight text-red-400 tabular-nums sm:text-4xl">
              -{fmtCash(betAmount)}
            </span>
            <span class="mt-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-red-200/90">
              Rolled {rolled} · Missed [{picks.join(", ")}]
            </span>
          </div>
        {:else if wonJackpot}
          <div class="gm-casino-pop flex flex-col items-center rounded-[10px] border-2 border-amber-300 bg-amber-950/95 px-6 py-2.5 text-center shadow-[0_12px_36px_rgba(251,191,36,0.6)]">
            <span class="font-display text-3xl font-black leading-none tracking-tight text-amber-300 tabular-nums sm:text-4xl">
              +{fmtCash(totalWin)}
            </span>
            <span class="mt-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-amber-100">
              JACKPOT! Rolled {rolled} {wonDie ? `· Die +${fmtCash(diePayout)}` : ""}
            </span>
          </div>
        {:else}
          <div class="gm-casino-pop flex flex-col items-center rounded-[10px] border-2 border-emerald-300 bg-emerald-950/95 px-6 py-2.5 text-center shadow-[0_12px_36px_rgba(16,185,129,0.55)]">
            <span class="font-display text-3xl font-black leading-none tracking-tight text-emerald-300 tabular-nums sm:text-4xl">
              +{fmtCash(diePayout)}
            </span>
            <span class="mt-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-100">
              Rolled {rolled} · Net {netDelta >= 0 ? `+${fmtCash(netDelta)}` : `-${fmtCash(Math.abs(netDelta))}`}
            </span>
          </div>
        {/if}
      {:else}
        <p class="font-mono text-[11px] font-bold uppercase tracking-widest text-amber-200/70">
          {playerName} bet {fmtCash(betAmount)} on [{picks.join(", ")}]…
        </p>
      {/if}
    </div>

    <button
      type="button"
      class="mt-3 font-mono text-[10.5px] font-bold uppercase tracking-widest text-white/55 transition-colors hover:text-white"
      onclick={onDismiss}
    >
      Tap anywhere to close
    </button>
  </div>
</div>

<style>
  .gm-casino-scrim {
    animation: gm-casino-fade 0.22s ease-out both;
  }

  .gm-casino-stage {
    perspective: 1150px;
  }

  .gm-casino-cabinet-wrap {
    transform-style: preserve-3d;
    animation: gm-casino-enter 0.45s cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }

  /* Vintage brass/copper + deep burgundy metallic cabinet surfaces */
  .gm-casino-cabinet {
    filter: drop-shadow(0 24px 38px rgba(0, 0, 0, 0.65));
  }

  .gm-casino-marquee {
    border-radius: 999px 999px 8px 8px / 68% 68% 10px 10px;
    border: 3px solid #59260a;
    background: linear-gradient(180deg, #f6c478 0%, #c87b35 32%, #8b4718 75%, #5c2a0b 100%);
    box-shadow:
      inset 0 2px 3px rgba(255, 244, 214, 0.7),
      inset 0 -3px 6px rgba(45, 18, 4, 0.6);
  }

  .gm-casino-marquee-inner {
    border-radius: 999px 999px 6px 6px / 65% 65% 8px 8px;
    border: 2px solid #f5be6b;
    background:
      radial-gradient(circle at 25% 30%, rgba(255, 224, 150, 0.22) 0 1px, transparent 2px),
      radial-gradient(circle at 75% 65%, rgba(255, 224, 150, 0.18) 0 1px, transparent 2px),
      linear-gradient(180deg, #6d1030 0%, #3d0719 100%);
    box-shadow: inset 0 4px 14px rgba(0, 0, 0, 0.65);
  }

  .gm-casino-neon {
    color: #fff6c9;
    text-shadow:
      0 0 8px rgba(251, 191, 36, 0.9),
      0 0 18px rgba(245, 158, 11, 0.7),
      0 2px 0 #5b1408;
  }

  .gm-casino-neon-sm {
    color: #ffe8a3;
    text-shadow:
      0 0 7px rgba(251, 191, 36, 0.75),
      0 1px 0 #450a1b;
  }

  .gm-casino-cornice {
    border: 2px solid #4a1d06;
    background: linear-gradient(180deg, #fde1a0 0%, #d4893b 45%, #7c3b11 100%);
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.45);
  }

  .gm-casino-mid {
    border-left: 3px solid #532108;
    border-right: 3px solid #532108;
    background: linear-gradient(90deg, #7c3d13 0%, #d68a40 12%, #f4c37b 50%, #c87b33 88%, #6d310d 100%);
  }

  .gm-casino-screen-bezel {
    border: 3px solid #451a04;
    background: linear-gradient(180deg, #32160a 0%, #1b0a05 100%);
    box-shadow: inset 0 5px 14px rgba(0, 0, 0, 0.85);
  }

  .gm-casino-chamber {
    border: 2px solid #b8732e;
    background: radial-gradient(circle at 50% 50%, #261420 0%, #0a060b 100%);
  }

  .gm-reel-perspective {
    perspective: 420px;
  }

  .gm-reel-drum {
    transform-style: preserve-3d;
    transition: transform 2s cubic-bezier(0.14, 0.88, 0.2, 1);
    will-change: transform;
  }

  .gm-reel-face {
    backface-visibility: hidden;
    background: linear-gradient(180deg, #dfd7c7 0%, #fffdf8 44%, #fffef9 56%, #d5cbb8 100%);
    box-shadow:
      inset 0 8px 12px rgba(60, 42, 20, 0.22),
      inset 0 -8px 12px rgba(60, 42, 20, 0.24);
  }

  .gm-reel-face-win {
    background: linear-gradient(180deg, #d1fae5 0%, #ffffff 50%, #a7f3d0 100%);
  }

  .gm-reel-face-lose {
    background: linear-gradient(180deg, #fee2e2 0%, #fffafa 50%, #fecaca 100%);
  }

  .gm-casino-deck {
    border: 2.5px solid #4a1e06;
    background: linear-gradient(180deg, #f3c179 0%, #c67630 58%, #773910 100%);
    box-shadow:
      inset 0 2px 2px rgba(255, 245, 219, 0.65),
      0 5px 10px rgba(0, 0, 0, 0.5);
  }

  .gm-casino-spin-btn {
    background: radial-gradient(circle at 38% 30%, #fecaca 0%, #ef4444 45%, #7f1d1d 100%);
    box-shadow: 0 2px 8px rgba(239, 68, 68, 0.7);
    transition: transform 0.14s ease-out;
  }

  .gm-casino-lower {
    border-left: 3px solid #532108;
    border-right: 3px solid #532108;
    border-bottom: 3px solid #451a04;
    border-radius: 0 0 12px 12px;
    background: linear-gradient(90deg, #743610 0%, #c97d36 16%, #efb86c 50%, #be702d 84%, #682e0b 100%);
  }

  .gm-casino-lower-frame {
    border: 2px solid #5c2708;
    background: linear-gradient(180deg, #6a310e 0%, #3d1806 100%);
    box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.55);
  }

  .gm-casino-lower-velvet {
    border: 1.5px solid rgba(245, 190, 107, 0.65);
    background: linear-gradient(180deg, #5d0c28 0%, #320514 100%);
    box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.6);
  }

  .gm-casino-bulb {
    background: radial-gradient(circle at 35% 30%, #fef9c3 0%, #f59e0b 65%, #78350f 100%);
    animation: gm-bulb-pulse 0.85s ease-in-out infinite alternate;
  }

  .gm-casino-bulb-win {
    background: radial-gradient(circle at 35% 30%, #fef9c3 0%, #34d399 60%, #065f46 100%);
    animation-duration: 0.32s;
  }

  .gm-casino-base {
    border: 2.5px solid #451a04;
    background: linear-gradient(180deg, #d89043 0%, #974f1a 55%, #5a2909 100%);
    box-shadow: inset 0 2px 2px rgba(255, 240, 200, 0.5);
  }

  /* 3D Pull Lever */
  .gm-lever-mount {
    perspective: 420px;
    transform-style: preserve-3d;
  }

  .gm-lever-socket {
    background: linear-gradient(180deg, #fde2a4 0%, #b46927 55%, #5a2908 100%);
    box-shadow: inset 0 2px 3px rgba(255, 245, 220, 0.65), 2px 4px 10px rgba(0, 0, 0, 0.5);
  }

  .gm-lever-arm {
    transform: rotateX(0deg) rotateZ(5deg);
    transition: transform 0.28s cubic-bezier(0.32, 0.08, 0.24, 1.3);
    will-change: transform;
  }

  .gm-lever-pulled {
    transform: rotateX(-76deg) rotateZ(5deg) scaleY(0.86);
    transition: transform 0.24s cubic-bezier(0.55, 0.05, 0.68, 0.19);
  }

  .gm-lever-knob {
    background: radial-gradient(circle at 33% 28%, #ffb4b4 0%, #e11d48 42%, #881337 86%, #4c0519 100%);
    box-shadow: 0 5px 12px rgba(0, 0, 0, 0.55);
  }

  .gm-lever-shaft {
    background: linear-gradient(90deg, #5e2908 0%, #f6c97f 45%, #8f4916 100%);
  }

  /* Popups */
  .gm-casino-pop {
    animation: gm-casino-pop-in 0.34s cubic-bezier(0.2, 1.18, 0.3, 1) both;
  }

  .gm-casino-loss-popup {
    animation: gm-casino-pop-in 0.32s cubic-bezier(0.2, 1.18, 0.3, 1) both, gm-casino-loss-shake 0.42s ease-in-out 0.12s;
  }

  @keyframes gm-casino-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @keyframes gm-casino-enter {
    from {
      opacity: 0;
      transform: scale(0.88) rotateX(12deg) translateY(18px);
    }
    to {
      opacity: 1;
      transform: scale(1) rotateX(2deg) translateY(0);
    }
  }

  @keyframes gm-bulb-pulse {
    from { opacity: 0.45; transform: scale(0.92); }
    to { opacity: 1; transform: scale(1.1); }
  }

  @keyframes gm-casino-pop-in {
    from { opacity: 0; transform: scale(0.72) translateY(10px); }
    to { opacity: 1; transform: scale(1) translateY(0); }
  }

  @keyframes gm-casino-loss-shake {
    0%, 100% { transform: translateX(0); }
    22% { transform: translateX(-7px); }
    48% { transform: translateX(6px); }
    74% { transform: translateX(-3px); }
  }

  @media (prefers-reduced-motion: reduce) {
    .gm-casino-scrim,
    .gm-casino-cabinet-wrap,
    .gm-casino-bulb,
    .gm-casino-pop,
    .gm-casino-loss-popup {
      animation: none;
    }
    .gm-reel-drum,
    .gm-lever-arm {
      transition: none;
    }
  }
</style>

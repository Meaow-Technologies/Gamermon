<script lang="ts">
  import { getTarotMeta } from "./art/tarotCards.js";

  let {
    cardId,
    title,
    description,
    drawerName,
    onDismiss,
  }: {
    cardId: string;
    title: string;
    description: string;
    drawerName: string;
    onDismiss: () => void;
  } = $props();

  const tarot = $derived(getTarotMeta(cardId));

  // Deterministic lightweight motif seed per cardId so each card's lost-civilization
  // filigree lines, meridian ticks, and corner notches feel subtly unique.
  const motifSeed = $derived.by(() => {
    let h = 2166136261;
    for (let i = 0; i < cardId.length; i++) {
      h ^= cardId.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  });
  const innerArcR = $derived(74 + (motifSeed % 18));
  const outerRot = $derived((motifSeed % 12) * 15);
  const crossAngle = $derived(22 + (motifSeed % 28));
  const sideTickStep = $derived(18 + (motifSeed % 7));
</script>

<!-- OLED-Black 3D Tarot Mystery Reveal — shown to EVERYONE at the table! -->
<div
  class="gm-tarot-scrim fixed inset-0 z-[75] flex flex-col items-center justify-center bg-black/78 p-4"
  role="dialog"
  aria-modal="true"
  aria-label={`Mystery tarot card: ${title}`}
  tabindex="0"
  onclick={onDismiss}
  onkeydown={(e) => {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") onDismiss();
  }}
>
  <!-- Background themed effect burst behind card (GPU-composited transform/opacity only) -->
  <div class="pointer-events-none relative flex items-center justify-center">
    {#if tarot.effect === "gold"}
      <div class="gm-fx-rays absolute h-80 w-80" aria-hidden="true">
        {#each [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as deg (deg)}
          <span
            class="absolute left-1/2 top-1/2 h-40 w-[2px] origin-bottom"
            style="background: linear-gradient(to top, {tarot.accent}99, transparent); transform: translate(-50%, -100%) rotate({deg}deg);"
          ></span>
        {/each}
      </div>
      {#each [0, 1, 2, 3, 4, 5, 6, 7] as idx (idx)}
        <span
          class="gm-fx-coin absolute h-3.5 w-3.5 rounded-full border border-amber-200 bg-amber-400"
          style="--dx: {(idx % 2 === 0 ? 1 : -1) * (48 + idx * 14)}px; --dy: {-95 - (idx % 3) * 28}px; --delay: {0.55 + idx * 0.06}s;"
          aria-hidden="true"
        ></span>
      {/each}
    {:else if tarot.effect === "drain"}
      <span
        class="gm-fx-ring absolute h-64 w-64 rounded-full border-2"
        style="border-color: {tarot.accent};"
        aria-hidden="true"
      ></span>
      {#each [-90, -30, 30, 90] as x (x)}
        <span
          class="gm-fx-drop absolute h-12 w-[2px]"
          style="background: linear-gradient(to bottom, transparent, {tarot.accent}); --dx: {x}px; --delay: {0.62 + Math.abs(x) * 0.002}s;"
          aria-hidden="true"
        ></span>
      {/each}
    {:else if tarot.effect === "portal"}
      <span
        class="gm-fx-orbit absolute h-72 w-72 rounded-full border border-dashed"
        style="border-color: {tarot.accent}88;"
        aria-hidden="true"
      ></span>
      <span
        class="gm-fx-orbit-rev absolute h-56 w-56 rounded-full border"
        style="border-color: {tarot.accent}66;"
        aria-hidden="true"
      ></span>
    {:else if tarot.effect === "upgrade"}
      {#each [-88, -44, 0, 44, 88] as x, i (x)}
        <span
          class="gm-fx-pillar absolute bottom-1/2 w-2 rounded-full"
          style="background: linear-gradient(to top, transparent, {tarot.accent}); height: {70 + (i % 2) * 35}px; --dx: {x}px; --delay: {0.58 + i * 0.07}s;"
          aria-hidden="true"
        ></span>
      {/each}
    {:else if tarot.effect === "demolish" || tarot.effect === "quake"}
      <span
        class="gm-fx-shockwave absolute h-60 w-60 rounded-full border-4"
        style="border-color: {tarot.accent};"
        aria-hidden="true"
      ></span>
      {#each [0, 1, 2, 3, 4, 5] as i (i)}
        <span
          class="gm-fx-shard absolute h-4 w-2"
          style="background: {tarot.accent}; --dx: {(i % 2 === 0 ? 1 : -1) * (55 + i * 18)}px; --dy: {i % 3 === 0 ? -90 : 75}px; --rot: {45 + i * 55}deg;"
          aria-hidden="true"
        ></span>
      {/each}
    {:else if tarot.effect === "jail"}
      <div class="gm-fx-bars absolute inset-x-0 -inset-y-12 flex justify-around opacity-0" aria-hidden="true">
        <span class="h-full w-2.5 bg-zinc-700/90"></span>
        <span class="h-full w-2.5 bg-zinc-700/90"></span>
        <span class="h-full w-2.5 bg-zinc-700/90"></span>
        <span class="h-full w-2.5 bg-zinc-700/90"></span>
      </div>
    {:else}
      <span
        class="gm-fx-ring absolute h-72 w-72 rounded-full border-2"
        style="border-color: {tarot.accent};"
        aria-hidden="true"
      ></span>
    {/if}

    <!-- 3D Perspective Tarot Card Stage -->
    <div class="gm-tarot-stage" style="--tarot-accent: {tarot.accent}; --tarot-glow: {tarot.glow};">
      <div class="gm-tarot-card {tarot.effect === 'demolish' || tarot.effect === 'quake' ? 'gm-tarot-shake' : ''}">
        <!-- BACK FACE: Opaque OLED-Black Lost-Civilization Astrolabe Back (completely distinct from front!) -->
        <div class="gm-tarot-face gm-tarot-back">
          <svg viewBox="0 0 220 340" class="block h-full w-full" aria-hidden="true">
            <rect x="0" y="0" width="220" height="340" fill="#040406" />
            <!-- Triple stepped relic border -->
            <rect x="6" y="6" width="208" height="328" rx="12" fill="#040406" stroke="#3a332b" stroke-width="1.8" />
            <rect x="12" y="12" width="196" height="316" rx="9" fill="none" stroke="#241f1c" stroke-width="1.2" />
            <rect x="18" y="18" width="184" height="304" rx="6" fill="none" stroke="#473c30" stroke-width="0.9" stroke-dasharray="2.5 3.5" />
            <rect x="24" y="24" width="172" height="292" rx="4" fill="none" stroke="#2a2420" stroke-width="0.9" />

            <!-- Stepped temple corner meanders -->
            <g fill="none" stroke="#5c4c39" stroke-width="1.15" stroke-linejoin="miter">
              <path d="M24 54 H38 V40 H52 V24 M28 48 H34 V34 H46 V28" />
              <path d="M196 54 H182 V40 H168 V24 M192 48 H186 V34 H174 V28" />
              <path d="M24 286 H38 V300 H52 V316 M28 292 H34 V306 H46 V312" />
              <path d="M196 286 H182 V300 H168 V316 M192 292 H186 V306 H174 V312" />
            </g>

            <!-- Ancient star-map meridian & ley lines -->
            <g fill="none" stroke="#2e2926" stroke-width="0.85">
              <line x1="110" y1="24" x2="110" y2="316" />
              <line x1="24" y1="170" x2="196" y2="170" />
              <line x1="24" y1="24" x2="196" y2="316" stroke-dasharray="2 6" />
              <line x1="196" y1="24" x2="24" y2="316" stroke-dasharray="2 6" />
              <path d="M24 92 L110 24 L196 92 L110 160 Z" />
              <path d="M24 248 L110 180 L196 248 L110 316 Z" />
              <path d="M52 170 Q110 34 168 170 Q110 306 52 170 Z" stroke="#3b322b" />
            </g>

            <!-- Top & bottom relic arches -->
            <g fill="none" stroke="#534535" stroke-width="1">
              <path d="M56 58 Q110 28 164 58" />
              <path d="M68 64 Q110 40 152 64" stroke-dasharray="2 3" />
              <path d="M56 282 Q110 312 164 282" />
              <path d="M68 276 Q110 300 152 276" stroke-dasharray="2 3" />
            </g>

            <!-- Central concentric lost-civilization astrolabe -->
            <circle cx="110" cy="170" r="64" fill="#060609" stroke="#524436" stroke-width="1.3" />
            <circle cx="110" cy="170" r="56" fill="none" stroke="#302923" stroke-width="1" stroke-dasharray="2 4" />
            <circle cx="110" cy="170" r="46" fill="none" stroke="#66533e" stroke-width="1" />
            <g stroke="#4a3e31" stroke-width="1" transform="translate(110 170)">
              <line x1="0" y1="-64" x2="0" y2="-46" />
              <line x1="0" y1="46" x2="0" y2="64" />
              <line x1="-64" y1="0" x2="-46" y2="0" />
              <line x1="46" y1="0" x2="64" y2="0" />
              <line x1="-45" y1="-45" x2="-32" y2="-32" />
              <line x1="45" y1="-45" x2="32" y2="-32" />
              <line x1="-45" y1="45" x2="-32" y2="32" />
              <line x1="45" y1="45" x2="32" y2="32" />
            </g>
            <!-- Interlocking sacred triangles -->
            <polygon points="110,118 155,196 65,196" fill="none" stroke="#5c4b39" stroke-width="1.15" />
            <polygon points="110,222 155,144 65,144" fill="none" stroke="#3c3228" stroke-width="1.15" />
            <!-- Inner relic eye -->
            <circle cx="110" cy="170" r="18" fill="#09080c" stroke="#755f47" stroke-width="1.3" />
            <path d="M95 170 Q110 155 125 170 Q110 185 95 170 Z" fill="#040406" stroke="#8a7153" stroke-width="1.2" />
            <circle cx="110" cy="170" r="3.6" fill="#a68a64" />

            <!-- Faint side rune markers -->
            <g fill="#4f4235">
              <polygon points="34,116 38,120 34,124 30,120" />
              <polygon points="34,166 38,170 34,174 30,170" />
              <polygon points="34,216 38,220 34,224 30,220" />
              <polygon points="186,116 190,120 186,124 182,120" />
              <polygon points="186,166 190,170 186,174 182,170" />
              <polygon points="186,216 190,220 186,224 182,220" />
            </g>
            <text x="110" y="76" text-anchor="middle" font-family="var(--font-mono)" font-size="8" letter-spacing="3.5" fill="#6d5b46">ARCANA</text>
            <text x="110" y="270" text-anchor="middle" font-family="var(--font-mono)" font-size="8" letter-spacing="3.5" fill="#6d5b46">MYSTERY</text>
          </svg>
        </div>

        <!-- FRONT FACE: OLED Black Tarot Card with original Lost-Civilization filigree engraving -->
        <div class="gm-tarot-face gm-tarot-front">
          <!-- Engraved lost-civilization geometric filigree layer (unique per card!) -->
          <svg viewBox="0 0 220 340" class="pointer-events-none absolute inset-0 z-0 h-full w-full" aria-hidden="true">
            <!-- Outer double relic frame -->
            <rect x="6" y="6" width="208" height="328" rx="12" fill="none" stroke="{tarot.accent}" stroke-opacity="0.32" stroke-width="1" />
            <rect x="12" y="12" width="196" height="316" rx="8" fill="none" stroke="{tarot.accent}" stroke-opacity="0.18" stroke-width="0.9" stroke-dasharray="3 3" />

            <!-- Stepped temple corners & keystone notches -->
            <g fill="none" stroke="{tarot.accent}" stroke-opacity="0.48" stroke-width="1.2">
              <path d="M12 42 H24 V28 H36 V12" />
              <path d="M208 42 H196 V28 H184 V12" />
              <path d="M12 298 H24 V312 H36 V328" />
              <path d="M208 298 H196 V312 H184 V328" />
              <polygon points="110,8 115,14 110,20 105,14" />
              <polygon points="110,320 115,326 110,332 105,326" />
              <polygon points="8,170 14,165 20,170 14,175" />
              <polygon points="200,170 206,165 212,170 206,175" />
            </g>

            <!-- Cryptic ley lines & angled meridian web (varies per card!) -->
            <g fill="none" stroke="{tarot.accent}" stroke-opacity="0.14" stroke-width="0.85">
              <line x1="110" y1="20" x2="110" y2="320" stroke-dasharray="2 5" />
              <line x1="20" y1="154" x2="200" y2="154" stroke-dasharray="2 5" />
              <g transform="translate(110 154) rotate({crossAngle})">
                <line x1="-130" y1="0" x2="130" y2="0" />
                <line x1="0" y1="-150" x2="0" y2="150" />
                <rect x="-56" y="-56" width="112" height="112" stroke-opacity="0.2" />
              </g>
              <g transform="translate(110 154) rotate({outerRot})">
                <circle cx="0" cy="0" r="{innerArcR}" stroke-opacity="0.22" stroke-dasharray="6 4 1.5 4" />
                <circle cx="0" cy="0" r="{innerArcR + 16}" stroke-opacity="0.12" />
              </g>
            </g>

            <!-- Side carved civilization glyph ticks -->
            <g stroke="{tarot.accent}" stroke-opacity="0.28" stroke-width="1">
              {#each [0, 1, 2, 3, 4, 5, 6] as idx (idx)}
                <line x1="12" y1={68 + idx * sideTickStep} x2="20" y2={68 + idx * sideTickStep} />
                <line x1="200" y1={68 + idx * sideTickStep} x2="208" y2={68 + idx * sideTickStep} />
              {/each}
            </g>

            <!-- Subtle fractured temple arches framing the emblem & footer -->
            <g fill="none" stroke="{tarot.accent}" stroke-opacity="0.2" stroke-width="1">
              <path d="M30 82 Q110 42 190 82" />
              <path d="M34 224 Q110 248 186 224" stroke-dasharray="4 3" />
              <line x1="28" y1="234" x2="192" y2="234" stroke-opacity="0.3" />
            </g>
          </svg>

          <div class="pointer-events-none absolute inset-0 overflow-hidden rounded-[12px]" aria-hidden="true">
            <div class="gm-tarot-sheen"></div>
          </div>
          <div class="relative z-10 flex h-full flex-col justify-between px-5 pb-7 pt-6 text-center">
            <!-- Header numeral + arcana -->
            <div>
              <div class="font-mono text-[10px] font-bold uppercase tracking-[0.28em]" style="color: {tarot.accent}">
                {tarot.numeral} · {drawerName}
              </div>
              <div class="mt-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-[0.22em] text-zinc-400">
                {tarot.arcana}
              </div>
            </div>

            <!-- Central animated tarot sigil -->
            <div class="relative mx-auto my-2 flex h-28 w-28 items-center justify-center">
              <svg viewBox="0 0 120 120" class="h-full w-full" aria-hidden="true">
                <circle cx="60" cy="60" r="54" fill="#09090d" stroke="{tarot.accent}" stroke-opacity="0.35" stroke-width="1.2" />
                <circle cx="60" cy="60" r="46" fill="none" stroke="{tarot.accent}" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="3 4" />
                {#if tarot.effect === "gold"}
                  <circle cx="60" cy="60" r="24" fill="{tarot.accent}" fill-opacity="0.16" stroke="{tarot.accent}" stroke-width="2.4" />
                  <text x="60" y="68" text-anchor="middle" font-family="var(--font-mono)" font-size="26" font-weight="900" fill="{tarot.accent}">$</text>
                {:else if tarot.effect === "drain"}
                  <path d="M62 24 L42 62 L58 62 L52 96 L78 52 L60 52 Z" fill="{tarot.accent}" />
                {:else if tarot.effect === "jail"}
                  <rect x="30" y="28" width="60" height="64" rx="4" fill="none" stroke="{tarot.accent}" stroke-width="2.5" />
                  <path d="M44 28v64M60 28v64M76 28v64M30 58h60" stroke="{tarot.accent}" stroke-width="2.2" />
                {:else if tarot.effect === "upgrade"}
                  <path d="M60 22 L84 62 H70 V94 H50 V62 H36 Z" fill="{tarot.accent}" fill-opacity="0.25" stroke="{tarot.accent}" stroke-width="2.4" stroke-linejoin="round" />
                {:else if tarot.effect === "demolish" || tarot.effect === "quake"}
                  <path d="M38 92 L46 34 L60 26 L74 34 L82 92 Z" fill="{tarot.accent}" fill-opacity="0.18" stroke="{tarot.accent}" stroke-width="2.2" />
                  <path d="M56 30 L48 56 L66 64 L54 90" fill="none" stroke="#fff" stroke-width="2" />
                {:else if tarot.effect === "gift"}
                  <circle cx="48" cy="58" r="16" fill="{tarot.accent}" fill-opacity="0.22" stroke="{tarot.accent}" stroke-width="2.2" />
                  <circle cx="72" cy="58" r="16" fill="{tarot.accent}" fill-opacity="0.22" stroke="{tarot.accent}" stroke-width="2.2" />
                  <path d="M60 46 L63 54 L71 54 L65 59 L67 67 L60 62 L53 67 L55 59 L49 54 L57 54 Z" fill="{tarot.accent}" />
                {:else if tarot.effect === "auction"}
                  <rect x="34" y="42" width="52" height="36" rx="4" fill="#130d1e" stroke="{tarot.accent}" stroke-width="2.2" />
                  <path d="M34 44 L60 64 L86 44" fill="none" stroke="{tarot.accent}" stroke-width="2" />
                  <circle cx="60" cy="64" r="8" fill="{tarot.accent}" />
                {:else if tarot.effect === "key"}
                  <circle cx="46" cy="52" r="14" fill="none" stroke="{tarot.accent}" stroke-width="3" />
                  <path d="M58 58 L88 84 M78 76 L85 68 M71 70 L78 62" stroke="{tarot.accent}" stroke-width="3" stroke-linecap="round" />
                {:else}
                  <polygon points="60,22 92,60 60,98 28,60" fill="{tarot.accent}" fill-opacity="0.16" stroke="{tarot.accent}" stroke-width="2.2" />
                  <circle cx="60" cy="60" r="10" fill="{tarot.accent}" />
                {/if}
              </svg>
            </div>

            <!-- Title, tagline, and effect text -->
            <div class="space-y-1.5 border-t border-zinc-800/90 pt-3">
              <h2 class="font-display text-xl font-bold leading-tight text-zinc-50">{title}</h2>
              <div class="font-mono text-[9.5px] font-semibold uppercase tracking-widest opacity-80" style="color: {tarot.accent}">
                {tarot.tagline}
              </div>
              <p class="line-clamp-3 text-[11.5px] leading-snug text-zinc-300">
                {description}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="relative z-10 mt-7 font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-400">
    Tap anywhere to continue
  </div>
</div>

<style>
  @keyframes gmTarotScrimIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  .gm-tarot-scrim {
    animation: gmTarotScrimIn 0.25s ease-out both;
  }

  @keyframes gmTarotStageFade {
    0% { opacity: 0; }
    22%, 100% { opacity: 1; }
  }

  .gm-tarot-stage {
    perspective: 1400px;
    width: min(17.5rem, 78vw);
    aspect-ratio: 22 / 34;
    position: relative;
    z-index: 2;
    animation: gmTarotStageFade 1.15s ease-out both;
  }

  /* IMPORTANT: Never animate `opacity` on a `preserve-3d` container — CSS spec flattens it to 2D
     and causes the front face to render mirrored through the back face during flip! */
  @keyframes gmTarotFlip {
    0% {
      transform: translate3d(0, 48px, -120px) scale(0.72) rotateY(180deg) rotateZ(-6deg);
    }
    22% {
      transform: translate3d(0, -10px, 30px) scale(0.96) rotateY(180deg) rotateZ(2deg);
    }
    46% {
      transform: translate3d(0, -14px, 70px) scale(1.04) rotateY(90deg) rotateZ(0deg);
    }
    74% {
      transform: translate3d(0, -4px, 28px) scale(1.03) rotateY(-8deg) rotateZ(0deg);
    }
    100% {
      transform: translate3d(0, 0, 0) scale(1) rotateY(0deg) rotateZ(0deg);
    }
  }

  .gm-tarot-card {
    width: 100%;
    height: 100%;
    position: relative;
    transform-style: preserve-3d;
    -webkit-transform-style: preserve-3d;
    animation: gmTarotFlip 1.15s linear both;
    will-change: transform;
  }

  /* Hard visibility swap at exact edge-on midpoint (46% = rotateY(90deg)) guarantees
     ONLY the ornate lost-civilization back shows first, then ONLY the card info shows after. */
  @keyframes gmTarotBackSwap {
    0%, 45.9% { visibility: visible; }
    46%, 100% { visibility: hidden; }
  }
  @keyframes gmTarotFrontSwap {
    0%, 45.9% { visibility: hidden; }
    46%, 100% { visibility: visible; }
  }

  @keyframes gmTarotQuake {
    0%, 66%, 100% { transform: translate3d(0, 0, 0) rotateY(0deg); }
    72% { transform: translate3d(-6px, 2px, 0) rotateZ(-1.5deg); }
    78% { transform: translate3d(6px, -2px, 0) rotateZ(1.5deg); }
    84% { transform: translate3d(-4px, 1px, 0) rotateZ(-1deg); }
    90% { transform: translate3d(3px, -1px, 0); }
  }
  .gm-tarot-shake {
    animation: gmTarotFlip 1.15s linear both, gmTarotQuake 1.65s ease-out 0.05s both;
  }

  .gm-tarot-face {
    position: absolute;
    inset: 0;
    border-radius: 14px;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    background: #040406;
  }

  .gm-tarot-back {
    transform: rotateY(180deg) translateZ(2px);
    border: 2px solid #3c3329;
    box-shadow: 0 22px 48px rgba(0, 0, 0, 0.85);
    animation: gmTarotBackSwap 1.15s step-end both;
  }

  .gm-tarot-front {
    transform: rotateY(0deg) translateZ(2px);
    border: 2px solid var(--tarot-accent, #d4af37);
    box-shadow: 0 0 38px -6px var(--tarot-glow, rgba(212, 175, 55, 0.45)), 0 24px 52px rgba(0, 0, 0, 0.85);
    background:
      radial-gradient(circle at 50% 44%, color-mix(in srgb, var(--tarot-accent) 16%, transparent), transparent 62%),
      linear-gradient(180deg, #07070c 0%, #030305 55%, #090912 100%);
    animation: gmTarotFrontSwap 1.15s step-end both;
  }

  @keyframes gmSheenSweep {
    0%, 42% { transform: translate3d(-120%, -120%, 0) rotate(24deg); opacity: 0; }
    58% { opacity: 0.35; }
    100% { transform: translate3d(130%, 130%, 0) rotate(24deg); opacity: 0; }
  }
  .gm-tarot-sheen {
    position: absolute;
    inset: -30%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent);
    pointer-events: none;
    animation: gmSheenSweep 1.9s ease-out 0.1s both;
  }

  /* Themed effect bursts (transform + opacity only for 60fps!) */
  @keyframes gmRaysSpin {
    0% { opacity: 0; transform: scale(0.4) rotate(0deg); }
    45% { opacity: 0.9; }
    100% { opacity: 0; transform: scale(1.25) rotate(42deg); }
  }
  .gm-fx-rays {
    animation: gmRaysSpin 1.9s ease-out 0.55s both;
  }

  @keyframes gmCoinPop {
    0% { opacity: 0; transform: translate3d(0, 0, 0) scale(0.5); }
    35% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(var(--dx), var(--dy), 0) scale(1.1); }
  }
  .gm-fx-coin {
    animation: gmCoinPop 1.2s ease-out var(--delay, 0.55s) both;
  }

  @keyframes gmRingBurst {
    0% { opacity: 0; transform: scale(0.55); }
    40% { opacity: 0.9; }
    100% { opacity: 0; transform: scale(1.38); }
  }
  .gm-fx-ring {
    animation: gmRingBurst 1.3s ease-out 0.58s both;
  }

  @keyframes gmShockwave {
    0% { opacity: 0; transform: scale(0.4); }
    30% { opacity: 1; }
    100% { opacity: 0; transform: scale(1.65); }
  }
  .gm-fx-shockwave {
    animation: gmShockwave 0.95s ease-out 0.65s both;
  }

  @keyframes gmShardFly {
    0% { opacity: 0; transform: translate3d(0, 0, 0) rotate(0deg); }
    25% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(var(--dx), var(--dy), 0) rotate(var(--rot)); }
  }
  .gm-fx-shard {
    animation: gmShardFly 1.1s ease-out 0.68s both;
  }

  @keyframes gmOrbit {
    from { opacity: 0.1; transform: rotate(0deg) scale(0.82); }
    50% { opacity: 0.85; transform: rotate(180deg) scale(1.06); }
    to { opacity: 0.25; transform: rotate(360deg) scale(1.15); }
  }
  .gm-fx-orbit { animation: gmOrbit 2.4s linear 0.35s both; }
  .gm-fx-orbit-rev { animation: gmOrbit 2.2s linear reverse 0.35s both; }

  @keyframes gmPillarRise {
    0% { opacity: 0; transform: translate3d(var(--dx), 70px, 0) scaleY(0.3); }
    40% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(var(--dx), -110px, 0) scaleY(1.2); }
  }
  .gm-fx-pillar {
    animation: gmPillarRise 1.25s ease-out var(--delay, 0.55s) both;
  }

  @keyframes gmDropFall {
    0% { opacity: 0; transform: translate3d(var(--dx), -120px, 0); }
    40% { opacity: 1; }
    100% { opacity: 0; transform: translate3d(var(--dx), 120px, 0); }
  }
  .gm-fx-drop {
    animation: gmDropFall 1.05s ease-in var(--delay, 0.6s) both;
  }

  @keyframes gmBarsSlam {
    0% { opacity: 0; transform: translate3d(0, -140px, 0); }
    42% { opacity: 0.9; transform: translate3d(0, 0, 0); }
    80% { opacity: 0.7; transform: translate3d(0, 0, 0); }
    100% { opacity: 0; transform: translate3d(0, 0, 0); }
  }
  .gm-fx-bars {
    animation: gmBarsSlam 1.6s cubic-bezier(0.22, 1, 0.36, 1) 0.62s both;
  }
</style>

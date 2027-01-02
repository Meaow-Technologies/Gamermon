<script lang="ts">
  import type { TarotMeta } from "./art/tarotCards.js";

  let {
    cardId,
    tarot,
  }: {
    cardId: string;
    tarot: TarotMeta;
  } = $props();

  // Deterministic per-card seed so EVERY single card (all 25!) gets its own distinct
  // combination of corner ornament, orbital rhythm, spoke geometry, and effect emblem.
  const seed = $derived.by(() => {
    let h = 2166136261;
    for (let i = 0; i < cardId.length; i++) {
      h ^= cardId.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  });

  const cornerStyle = $derived(seed % 4);
  const spokeCount = $derived([6, 8, 10, 12][seed % 4]!);
  const spokeAngles = $derived(
    Array.from({ length: spokeCount }, (_, i) => (i * 360) / spokeCount + (seed % 15)),
  );
  const ringR = $derived(58 + (seed % 10));
  const outerDash = $derived(seed % 2 === 0 ? "3 4" : "6 3 1.5 3");
</script>

<svg viewBox="0 0 220 340" class="block h-full w-full" aria-hidden="true">
  <rect x="0" y="0" width="220" height="340" fill="#040406" />

  <!-- Outer stepped relic frame tinted subtly to this card's own accent -->
  <rect x="6" y="6" width="208" height="328" rx="12" fill="#040406" stroke={tarot.accent} stroke-opacity="0.45" stroke-width="1.6" />
  <rect x="12" y="12" width="196" height="316" rx="9" fill="none" stroke={tarot.accent} stroke-opacity="0.18" stroke-width="1" />
  <rect x="18" y="18" width="184" height="304" rx="6" fill="none" stroke={tarot.accent} stroke-opacity="0.34" stroke-width="0.9" stroke-dasharray={outerDash} />
  <rect x="24" y="24" width="172" height="292" rx="4" fill="none" stroke={tarot.accent} stroke-opacity="0.16" stroke-width="0.9" />

  <!-- Per-card corner ornament style (4 distinct lost-civilization motifs) -->
  {#if cornerStyle === 0}
    <g fill="none" stroke={tarot.accent} stroke-opacity="0.52" stroke-width="1.15">
      <path d="M24 54 H38 V40 H52 V24 M28 48 H34 V34 H46 V28" />
      <path d="M196 54 H182 V40 H168 V24 M192 48 H186 V34 H174 V28" />
      <path d="M24 286 H38 V300 H52 V316 M28 292 H34 V306 H46 V312" />
      <path d="M196 286 H182 V300 H168 V316 M192 292 H186 V306 H174 V312" />
    </g>
  {:else if cornerStyle === 1}
    <g fill="none" stroke={tarot.accent} stroke-opacity="0.5" stroke-width="1.1">
      <path d="M24 56 L56 24 M24 44 L44 24 M34 34 L46 46" />
      <path d="M196 56 L164 24 M196 44 L176 24 M186 34 L174 46" />
      <path d="M24 284 L56 316 M24 296 L44 316 M34 306 L46 294" />
      <path d="M196 284 L164 316 M196 296 L176 316 M186 306 L174 294" />
    </g>
  {:else if cornerStyle === 2}
    <g fill="none" stroke={tarot.accent} stroke-opacity="0.48" stroke-width="1.15">
      <path d="M24 62 Q48 56 56 24 M24 48 Q40 42 44 24" />
      <path d="M196 62 Q172 56 164 24 M196 48 Q180 42 176 24" />
      <path d="M24 278 Q48 284 56 316 M24 292 Q40 298 44 316" />
      <path d="M196 278 Q172 284 164 316 M196 292 Q180 298 176 316" />
    </g>
  {:else}
    <g fill="none" stroke={tarot.accent} stroke-opacity="0.5" stroke-width="1.15">
      <polygon points="36,30 42,36 36,42 30,36" />
      <path d="M24 36 H54 M36 24 V54" />
      <polygon points="184,30 190,36 184,42 178,36" />
      <path d="M196 36 H166 M184 24 V54" />
      <polygon points="36,298 42,304 36,310 30,304" />
      <path d="M24 304 H54 M36 316 V286" />
      <polygon points="184,298 190,304 184,310 178,304" />
      <path d="M196 304 H166 M184 316 V286" />
    </g>
  {/if}

  <!-- Faint radiating spoke halo (spoke count & angle unique per cardId) -->
  <g transform="translate(110 170)" stroke={tarot.accent} stroke-opacity="0.22" stroke-width="0.9">
    {#each spokeAngles as deg (deg)}
      <line x1="0" y1={-ringR + 10} x2="0" y2={-ringR - 14} transform="rotate({deg})" />
    {/each}
  </g>

  <!-- Subtle outer cardinal diamond / rune markers -->
  <g fill={tarot.accent} fill-opacity="0.38">
    <polygon points="32,166 36,170 32,174 28,170" />
    <polygon points="188,166 192,170 188,174 184,170" />
    <polygon points="110,22 114,27 110,32 106,27" />
    <polygon points="110,308 114,313 110,318 106,313" />
  </g>

  <!-- Bespoke lost-civilization centerpiece emblem inspired by the card's front effect -->
  {#if tarot.effect === "gold"}
    <!-- Solar Mint / Ancient Treasury Sunburst -->
    <g fill="none" stroke={tarot.accent}>
      <circle cx="110" cy="170" r="62" stroke-opacity="0.4" stroke-width="1.2" />
      <circle cx="110" cy="170" r="50" stroke-opacity="0.25" stroke-dasharray="2 3" stroke-width="1" />
      <polygon points="110,88 128,144 184,170 128,196 110,252 92,196 36,170 92,144" stroke-opacity="0.5" stroke-width="1.2" fill={tarot.accent} fill-opacity="0.06" />
      <polygon points="110,108 148,170 110,232 72,170" stroke-opacity="0.55" stroke-width="1.2" />
      <circle cx="110" cy="170" r="22" stroke-opacity="0.72" stroke-width="1.6" fill="#050507" />
      <circle cx="110" cy="170" r="14" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="2 2" />
      <text x="110" y="177" text-anchor="middle" font-family="var(--font-mono)" font-size="18" font-weight="900" fill={tarot.accent} fill-opacity="0.88">$</text>
      <path d="M56 76 Q110 46 164 76 M56 264 Q110 294 164 264" stroke-opacity="0.34" stroke-width="1" />
    </g>

  {:else if tarot.effect === "drain"}
    <!-- Fractured Hourglass / Vault Tribute Siphon -->
    <g fill="none" stroke={tarot.accent}>
      <path d="M62 84 H158 L110 170 L158 256 H62 L110 170 Z" stroke-opacity="0.48" stroke-width="1.35" fill={tarot.accent} fill-opacity="0.05" />
      <path d="M76 96 H144 L110 156 Z" stroke-opacity="0.34" stroke-width="1" />
      <path d="M76 244 H144 L110 184 Z" stroke-opacity="0.34" stroke-width="1" />
      <path d="M110 120 V220" stroke-opacity="0.55" stroke-dasharray="3 3" stroke-width="1.2" />
      <path d="M100 132 L110 144 L120 132 M100 198 L110 210 L120 198" stroke-opacity="0.65" stroke-width="1.3" />
      <circle cx="110" cy="170" r="12" stroke-opacity="0.72" stroke-width="1.4" fill="#050507" />
      <circle cx="110" cy="170" r="56" stroke-opacity="0.22" stroke-dasharray="4 4" stroke-width="1" />
    </g>

  {:else if tarot.effect === "jail"}
    <!-- Iron Sanctuary / Interlocking Cage Lattice -->
    <g fill="none" stroke={tarot.accent}>
      <rect x="64" y="96" width="92" height="148" rx="44" stroke-opacity="0.5" stroke-width="1.4" fill={tarot.accent} fill-opacity="0.04" />
      <rect x="74" y="108" width="72" height="124" rx="34" stroke-opacity="0.32" stroke-width="1" />
      <path d="M84 102 V238 M101 97 V243 M119 97 V243 M136 102 V238" stroke-opacity="0.48" stroke-width="1.5" />
      <path d="M64 146 H156 M64 194 H156" stroke-opacity="0.46" stroke-width="1.4" />
      <path d="M36 90 L184 250 M184 90 L36 250" stroke-opacity="0.2" stroke-dasharray="3 5" stroke-width="1" />
      <circle cx="110" cy="170" r="16" stroke-opacity="0.78" stroke-width="1.8" fill="#040406" />
      <path d="M104 170 A6 6 0 1 1 116 170 L114 182 H106 Z" stroke-opacity="0.82" stroke-width="1.2" />
    </g>

  {:else if tarot.effect === "upgrade"}
    <!-- Ascending Ziggurat / Monument Spire -->
    <g fill="none" stroke={tarot.accent}>
      <path d="M44 252 H176 V236 H162 V216 H148 V196 H134 V172 H122 V142 L110 92 L98 142 H86 V172 H72 V196 H58 V216 H44 Z" stroke-opacity="0.48" stroke-width="1.3" fill={tarot.accent} fill-opacity="0.06" />
      <path d="M110 74 L132 112 H118 V152 H102 V112 H88 Z" stroke-opacity="0.72" stroke-width="1.3" fill={tarot.accent} fill-opacity="0.14" />
      <path d="M64 166 L110 120 L156 166 M50 198 L110 138 L170 198" stroke-opacity="0.3" stroke-width="1" />
      <line x1="110" y1="62" x2="110" y2="262" stroke-opacity="0.34" stroke-dasharray="3 4" stroke-width="1" />
      <circle cx="110" cy="170" r="64" stroke-opacity="0.18" stroke-width="1" />
    </g>

  {:else if tarot.effect === "demolish"}
    <!-- Shattered Monolith / Cracked Relic Tower -->
    <g fill="none" stroke={tarot.accent}>
      <path d="M68 254 L80 112 L110 86 L140 112 L152 254 Z" stroke-opacity="0.44" stroke-width="1.3" fill={tarot.accent} fill-opacity="0.05" />
      <path d="M112 88 L98 134 L126 154 L94 198 L118 222 L106 254" stroke-opacity="0.86" stroke-width="1.8" stroke-linejoin="bevel" />
      <path d="M98 134 L72 152 M126 154 L154 140 M94 198 L62 214" stroke-opacity="0.48" stroke-width="1" />
      <polygon points="56,118 68,108 64,126" fill={tarot.accent} fill-opacity="0.28" stroke-opacity="0.6" />
      <polygon points="158,102 170,118 152,122" fill={tarot.accent} fill-opacity="0.25" stroke-opacity="0.55" />
      <polygon points="164,194 176,184 170,204" fill={tarot.accent} fill-opacity="0.22" stroke-opacity="0.5" />
      <path d="M40 254 H180" stroke-opacity="0.5" stroke-width="1.4" />
    </g>

  {:else if tarot.effect === "quake"}
    <!-- The Eclipse / Seismic Fault Rings -->
    <g fill="none" stroke={tarot.accent}>
      <circle cx="110" cy="170" r="68" stroke-opacity="0.24" stroke-dasharray="6 3" stroke-width="1.2" />
      <circle cx="110" cy="170" r="52" stroke-opacity="0.38" stroke-width="1.3" />
      <circle cx="110" cy="170" r="36" stroke-opacity="0.62" stroke-width="1.8" fill="#030305" />
      <circle cx="120" cy="162" r="28" fill="#040406" stroke={tarot.accent} stroke-opacity="0.35" stroke-width="1" />
      <path d="M28 170 L56 158 L72 178 L90 156 L110 170 L132 184 L150 158 L168 178 L192 170" stroke-opacity="0.68" stroke-width="1.35" />
      <path d="M42 110 L82 138 M178 110 L138 138 M42 230 L82 202 M178 230 L138 202" stroke-opacity="0.36" stroke-width="1" />
    </g>

  {:else if tarot.effect === "gift"}
    <!-- Twin Chalice / Interlocking Pact (Vesica Piscis) -->
    <g fill="none" stroke={tarot.accent}>
      <circle cx="88" cy="170" r="46" stroke-opacity="0.48" stroke-width="1.3" fill={tarot.accent} fill-opacity="0.04" />
      <circle cx="132" cy="170" r="46" stroke-opacity="0.48" stroke-width="1.3" fill={tarot.accent} fill-opacity="0.04" />
      <path d="M110 100 Q152 170 110 240 Q68 170 110 100 Z" stroke-opacity="0.56" stroke-width="1.2" />
      <path d="M62 108 Q110 144 158 108 M62 232 Q110 196 158 232" stroke-opacity="0.35" stroke-width="1" />
      <polygon points="110,148 117,163 133,165 121,176 124,192 110,184 96,192 99,176 87,165 103,163" stroke-opacity="0.78" stroke-width="1.2" fill={tarot.accent} fill-opacity="0.18" />
    </g>

  {:else if tarot.effect === "auction"}
    <!-- Masked Conclave / Wax-Sealed Envelope -->
    <g fill="none" stroke={tarot.accent}>
      <rect x="44" y="114" width="132" height="112" rx="8" stroke-opacity="0.55" stroke-width="1.5" fill={tarot.accent} fill-opacity="0.05" />
      <path d="M44 118 L110 178 L176 118" stroke-opacity="0.65" stroke-width="1.4" />
      <path d="M44 222 L90 166 M176 222 L130 166" stroke-opacity="0.38" stroke-width="1.1" />
      <path d="M74 84 Q110 62 146 84 M74 256 Q110 278 146 256" stroke-opacity="0.4" stroke-width="1.1" />
      <circle cx="110" cy="176" r="18" fill="#07040c" stroke-opacity="0.85" stroke-width="1.8" />
      <polygon points="110,164 119,176 110,188 101,176" fill={tarot.accent} fill-opacity="0.42" stroke-opacity="0.85" />
    </g>

  {:else if tarot.effect === "key"}
    <!-- Astral Key / Starlight Lock -->
    <g fill="none" stroke={tarot.accent}>
      <circle cx="110" cy="126" r="30" stroke-opacity="0.68" stroke-width="1.8" fill={tarot.accent} fill-opacity="0.06" />
      <circle cx="110" cy="126" r="18" stroke-opacity="0.42" stroke-dasharray="2 3" stroke-width="1" />
      <path d="M110 156 V256 M110 218 H134 M110 236 H128 M110 250 H122" stroke-opacity="0.78" stroke-width="2" stroke-linecap="round" />
      <path d="M110 74 L114 86 L126 90 L114 94 L110 106 L106 94 L94 90 L106 86 Z" fill={tarot.accent} fill-opacity="0.52" stroke-opacity="0.8" />
      <circle cx="110" cy="170" r="64" stroke-opacity="0.22" stroke-dasharray="3 4" stroke-width="1" />
      <path d="M58 170 Q110 68 162 170 Q110 272 58 170 Z" stroke-opacity="0.28" stroke-width="1" />
    </g>

  {:else}
    <!-- Astrolabe Gate / Ley-Line Compass (portal cards) -->
    <g fill="none" stroke={tarot.accent}>
      <circle cx="110" cy="170" r="62" stroke-opacity="0.42" stroke-width="1.3" />
      <circle cx="110" cy="170" r="48" stroke-opacity="0.28" stroke-dasharray="3 4" stroke-width="1" />
      <ellipse cx="110" cy="170" rx="64" ry="26" transform="rotate(28 110 170)" stroke-opacity="0.45" stroke-width="1.1" />
      <ellipse cx="110" cy="170" rx="64" ry="26" transform="rotate(-28 110 170)" stroke-opacity="0.45" stroke-width="1.1" />
      <polygon points="110,98 122,158 182,170 122,182 110,242 98,182 38,170 98,158" stroke-opacity="0.58" stroke-width="1.15" fill={tarot.accent} fill-opacity="0.06" />
      <circle cx="110" cy="170" r="15" fill="#050507" stroke-opacity="0.8" stroke-width="1.5" />
      <circle cx="110" cy="170" r="4.5" fill={tarot.accent} fill-opacity="0.82" />
    </g>
  {/if}

  <!-- Engraved card numeral at top & inverted bottom like an authentic arcane deck -->
  <text x="110" y="50" text-anchor="middle" font-family="var(--font-mono)" font-size="9" font-weight="700" letter-spacing="3.5" fill={tarot.accent} fill-opacity="0.78">
    {tarot.numeral}
  </text>
  <text x="110" y="295" text-anchor="middle" font-family="var(--font-mono)" font-size="9" font-weight="700" letter-spacing="3.5" fill={tarot.accent} fill-opacity="0.78" transform="rotate(180 110 291)">
    {tarot.numeral}
  </text>
</svg>

<script lang="ts">
  /**
   * Company & mythic faction logos (29 SVGs + 22 studio-generated transparent WebPs) served from
   * /logos/ with automatic build-time SHA-256 `?h=` cache-busting via `assetUrl()`, plus
   * graceful monogram fallback and crisp fluid SVGs for corners, Mystery, Warp Gates, and Tax tiles.
   */
  import { assetUrl } from "../../../lib/assetUrl.js";
  import type { BoardSpace } from "./boardData.js";
  import { COMPANY_MONOGRAMS } from "./boardData.js";

  /** Bespoke studio-generated transparent WebP logo assets (tight-cropped to real aspect ratios). */
  const WEBP_LOGOS = new Set([
    "asgard",
    "buddhist_sect",
    "chaos_void",
    "chronos_order",
    "demonic_cult",
    "eden",
    "emperors_court",
    "eternal_dao",
    "heavenly_court",
    "jade_palace",
    "kim_dokja_company",
    "kunlun_palace",
    "murim_alliance",
    "olympus",
    "pangu_domain",
    "river_styx",
    "secretive_conclave",
    "star_stream_bureau",
    "underworld",
    "vedas",
    "void_sovereign",
    "yggdrasil_root",
  ]);

  let {
    space,
    size = 28,
    logoFileOverride = null,
  }: {
    space: BoardSpace;
    size?: number;
    logoFileOverride?: string | null;
  } = $props();
  let imgFailed = $state(false);

  const logoSrc = $derived.by(() => {
    if (space.kind !== "company") return "";
    if (logoFileOverride) return assetUrl(`/logos/${logoFileOverride}`);
    const ext = WEBP_LOGOS.has(space.id) ? "webp" : "svg";
    return assetUrl(`/logos/${space.id}.${ext}`);
  });

  $effect(() => {
    if (space.kind === "company") void space.id;
    void logoFileOverride;
    imgFailed = false;
  });
</script>

{#if space.kind === "go"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <rect x="2" y="2" width="36" height="36" rx="8" fill="#15803d" stroke="#0b3b1e" stroke-width="2" />
    <path d="M9 20h19m0 0-6.5-6.5M28 20l-6.5 6.5" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
    <text x="20" y="12.5" text-anchor="middle" font-family="var(--font-mono)" font-size="7.5" font-weight="900" fill="#dcfce7">GO</text>
  </svg>
{:else if space.kind === "jail"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <rect x="2" y="2" width="36" height="36" rx="8" fill="#1e293b" stroke="#0f172a" stroke-width="2" />
    <path d="M2 2 L38 38" stroke="#f59e0b" stroke-width="2.5" />
    <path d="M8 22v14M13 22v14M18 22v14M6 27h14" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round" />
    <circle cx="29" cy="11" r="4.5" fill="#f472b6" />
    <circle cx="29" cy="11" r="1.8" fill="#1e293b" />
  </svg>
{:else if space.kind === "casino"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <rect x="2" y="4" width="36" height="32" rx="8" fill="#6d28d9" stroke="#1e1b4b" stroke-width="2" />
    <rect x="6" y="12" width="8.5" height="16" rx="2" fill="#fffdf7" />
    <rect x="15.75" y="12" width="8.5" height="16" rx="2" fill="#fffdf7" />
    <rect x="25.5" y="12" width="8.5" height="16" rx="2" fill="#fffdf7" />
    <text x="10.25" y="23.5" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="900" fill="#dc2626">7</text>
    <text x="20" y="23.5" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="900" fill="#dc2626">7</text>
    <text x="29.75" y="23.5" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="900" fill="#dc2626">7</text>
  </svg>
{:else if space.kind === "go_to_jail"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <rect x="2" y="2" width="36" height="36" rx="8" fill="#991b1b" stroke="#450a0a" stroke-width="2" />
    <polygon points="20,6 34,31 6,31" fill="#fde047" stroke="#450a0a" stroke-width="2" stroke-linejoin="round" />
    <path d="M20 14v8M20 26v.8" stroke="#450a0a" stroke-width="3.2" stroke-linecap="round" />
  </svg>
{:else if space.kind === "chance"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <text x="20" y="31" text-anchor="middle" font-family="var(--font-display)" font-size="32" font-weight="900" fill="#6366f1">?</text>
  </svg>
{:else if space.kind === "tax"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <circle cx="20" cy="20" r="15" fill="#dc2626" fill-opacity="0.14" stroke="#dc2626" stroke-width="2.5" />
    <text x="20" y="26" text-anchor="middle" font-family="var(--font-mono)" font-size="18" font-weight="900" fill="#dc2626">$</text>
  </svg>
{:else if space.kind === "warp_gate"}
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    class="h-full w-full object-contain"
    style="max-width: {size}px; max-height: {size}px;"
  >
    <rect x="2" y="2" width="36" height="36" rx="8" fill={space.targetRing === 0 ? "#0f172a" : "#1e1b4b"} stroke={space.targetRing === 0 ? "#f59e0b" : "#a855f7"} stroke-width="2" />
    <ellipse cx="20" cy="20" rx="12" ry="6.5" transform="rotate(-32 20 20)" stroke={space.targetRing === 0 ? "#fbbf24" : "#38bdf8"} stroke-width="2" />
    <ellipse cx="20" cy="20" rx="12" ry="6.5" transform="rotate(32 20 20)" stroke={space.targetRing === 0 ? "#34d399" : "#c084fc"} stroke-width="2" />
    <circle cx="20" cy="20" r="3.5" fill={space.targetRing === 0 ? "#fef08a" : "#e9d5ff"} />
  </svg>
{:else if space.kind === "company"}
  {#if !imgFailed}
    <img
      src={logoSrc}
      alt={space.name}
      loading="eager"
      decoding="async"
      draggable="false"
      class="pointer-events-none h-full w-full max-h-full max-w-full select-none object-contain"
      onerror={() => (imgFailed = true)}
    />
  {:else}
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      class="h-full w-full object-contain"
      style="max-width: {size}px; max-height: {size}px;"
    >
      <rect
        x="3"
        y="3"
        width="30"
        height="30"
        rx="7"
        fill="var(--sector-{space.group})"
        fill-opacity="0.18"
        stroke="var(--sector-{space.group})"
        stroke-width="2.2"
      />
      <text
        x="18"
        y="22.2"
        text-anchor="middle"
        font-family="var(--font-mono)"
        font-size="12"
        font-weight="800"
        fill="var(--tile-ink)"
      >
        {COMPANY_MONOGRAMS[space.id] ?? space.name.slice(0, 2).toUpperCase()}
      </text>
    </svg>
  {/if}
{/if}

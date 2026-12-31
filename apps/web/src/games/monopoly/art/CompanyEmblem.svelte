<script lang="ts">
  /**
   * 100% original Gamermon vector emblems for sectors, corners, Mystery & Tax tiles.
   * Zero third-party brand SVGs and zero assets from Monopolymon.
   */
  import type { BoardSpace } from "./boardData.js";
  import { COMPANY_MONOGRAMS } from "./boardData.js";

  let { space, size = 24 }: { space: BoardSpace; size?: number } = $props();
</script>

{#if space.kind === "go"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="14" fill="var(--gm-gain)" stroke="var(--tile-ink)" stroke-width="2" />
    <path d="M11 18h13m0 0-5-5m5 5-5 5" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{:else if space.kind === "jail"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="6" y="6" width="24" height="24" rx="4" fill="#f97316" fill-opacity="0.2" stroke="var(--tile-ink)" stroke-width="2" />
    <path d="M12 6v24M18 6v24M24 6v24M6 18h24" stroke="var(--tile-ink)" stroke-width="2" />
  </svg>
{:else if space.kind === "casino"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="4" y="6" width="28" height="24" rx="5" fill="#7c3aed" stroke="var(--tile-ink)" stroke-width="2" />
    <text x="18" y="22.5" text-anchor="middle" font-family="var(--font-mono)" font-size="11.5" font-weight="800" fill="#fde047">777</text>
  </svg>
{:else if space.kind === "go_to_jail"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <polygon points="18,4 32,29 4,29" fill="var(--gm-loss)" stroke="var(--tile-ink)" stroke-width="2" stroke-linejoin="round" />
    <path d="M18 13v7M18 24.5v.5" stroke="#fff" stroke-width="3" stroke-linecap="round" />
  </svg>
{:else if space.kind === "chance"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="6" y="4" width="24" height="28" rx="4" fill="var(--gm-accent)" stroke="var(--tile-ink)" stroke-width="2" />
    <text x="18" y="24" text-anchor="middle" font-family="var(--font-display)" font-size="18" font-weight="800" fill="var(--gm-accent-ink)">?</text>
  </svg>
{:else if space.kind === "tax"}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="13" fill="var(--gm-loss)" fill-opacity="0.16" stroke="var(--gm-loss)" stroke-width="2" />
    <text x="18" y="22.5" text-anchor="middle" font-family="var(--font-mono)" font-size="13" font-weight="800" fill="var(--gm-loss)">$</text>
  </svg>
{:else if space.kind === "company"}
  {@const code = COMPANY_MONOGRAMS[space.id] ?? space.name.slice(0, 2).toUpperCase()}
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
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
      {code}
    </text>
  </svg>
{/if}

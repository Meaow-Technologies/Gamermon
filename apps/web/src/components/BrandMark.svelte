<script lang="ts">
  /**
   * Original Gamermon emblem: geometric faceted die/token badge crafted for this project.
   * Uses CSS custom properties so it adapts cleanly across Light/Dark & Modern/90s Vintage.
   */
  let { size = 32 }: { size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 40 40"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  aria-hidden="true"
  class="shrink-0"
>
  <rect
    x="2.5"
    y="2.5"
    width="35"
    height="35"
    rx="6"
    fill="var(--gm-accent)"
    stroke="var(--gm-line-strong)"
    stroke-width="2.5"
  />
  <polygon
    points="20,7 31,13.5 31,26.5 20,33 9,26.5 9,13.5"
    fill="var(--gm-paper)"
    stroke="var(--gm-paper-ink)"
    stroke-width="2"
    stroke-linejoin="round"
  />
  <circle cx="15.5" cy="17.5" r="2.1" fill="var(--gm-paper-ink)" />
  <circle cx="24.5" cy="17.5" r="2.1" fill="var(--gm-paper-ink)" />
  <circle cx="20" cy="23.5" r="2.1" fill="var(--gm-loss)" />
</svg>

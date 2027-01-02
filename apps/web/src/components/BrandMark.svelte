<script lang="ts">
  /**
   * Gamermon brand avatar mark (`/brand.jpg`).
   * Framed cleanly with a crisp retro border that adapts across Light/Dark & Vintage themes.
   */
  import { assetUrl } from "../lib/assetUrl.js";
  let { size = 32 }: { size?: number } = $props();
</script>

<span
  class="inline-flex shrink-0 overflow-hidden rounded-[8px] border-2 border-line-strong bg-surface-2 shadow-sm"
  style="width: {size}px; height: {size}px;"
>
  <img
    src={assetUrl("/brand.jpg")}
    alt="Gamermon"
    width={size}
    height={size}
    class="h-full w-full select-none object-cover object-center"
    draggable="false"
  />
</span>

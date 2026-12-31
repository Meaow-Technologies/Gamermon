<script lang="ts">
  import type { SpeedDieFace } from "@gamermon/monopoly-engine";

  let {
    value,
    speed = false,
    size = 44,
  }: { value: number | SpeedDieFace; speed?: boolean; size?: number } = $props();

  const PIPS: Record<number, Array<[number, number]>> = {
    1: [[18, 18]],
    2: [[10, 10], [26, 26]],
    3: [[10, 10], [18, 18], [26, 26]],
    4: [[10, 10], [26, 10], [10, 26], [26, 26]],
    5: [[10, 10], [26, 10], [18, 18], [10, 26], [26, 26]],
    6: [[10, 9], [26, 9], [10, 18], [26, 18], [10, 27], [26, 27]],
  };

  const numericVal = $derived(typeof value === "number" ? value : Number(value));
  const isText = $derived(value === "bus" || value === "m1");
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 36 36"
  fill="none"
  class="shrink-0 drop-shadow-sm"
  aria-label={speed ? `Speed die ${String(value).toUpperCase()}` : `Die ${value}`}
>
  <rect
    x="2"
    y="2"
    width="32"
    height="32"
    rx="7"
    fill={speed ? "var(--dice-speed)" : "var(--dice-face)"}
    stroke={speed ? "#111827" : "var(--dice-pip)"}
    stroke-width="2.4"
  />
  {#if isText}
    <text
      x="18"
      y="22.5"
      text-anchor="middle"
      font-family="var(--font-mono)"
      font-size={value === "bus" ? "10.5" : "13"}
      font-weight="800"
      fill="#ffffff"
    >
      {value === "bus" ? "BUS" : "M1"}
    </text>
  {:else if PIPS[numericVal]}
    {#each PIPS[numericVal] as [cx, cy]}
      <circle
        {cx}
        {cy}
        r="3.1"
        fill={speed ? "#ffffff" : numericVal === 1 ? "var(--gm-loss)" : "var(--dice-pip)"}
      />
    {/each}
  {/if}
</svg>

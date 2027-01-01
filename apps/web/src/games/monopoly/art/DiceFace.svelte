<script lang="ts">
  import type { SpeedDieFace } from "@gamermon/monopoly-engine";

  let {
    value,
    speed = false,
    size = 44,
    rolling = false,
    settleKey = 0,
    delayMs = 0,
  }: {
    value: number | SpeedDieFace;
    speed?: boolean;
    size?: number;
    rolling?: boolean;
    settleKey?: number;
    delayMs?: number;
  } = $props();

  const SPEED_FACES: SpeedDieFace[] = ["1", "2", "3", "bus", "m1"];
  let scrambleFace = $state<number | SpeedDieFace | null>(null);

  $effect(() => {
    if (!rolling) {
      scrambleFace = null;
      return;
    }
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      scrambleFace = null;
      return;
    }
    let idx = Math.floor(Math.random() * (speed ? SPEED_FACES.length : 6));
    const pick = () => {
      idx = (idx + 1 + Math.floor(Math.random() * 2)) % (speed ? SPEED_FACES.length : 6);
      scrambleFace = speed ? SPEED_FACES[idx]! : idx + 1;
    };
    pick();
    const timer = setInterval(pick, 68);
    return () => clearInterval(timer);
  });

  const displayValue = $derived(rolling && scrambleFace !== null ? scrambleFace : value);

  const PIPS: Record<number, Array<[number, number]>> = {
    1: [[18, 18]],
    2: [[10, 10], [26, 26]],
    3: [[10, 10], [18, 18], [26, 26]],
    4: [[10, 10], [26, 10], [10, 26], [26, 26]],
    5: [[10, 10], [26, 10], [18, 18], [10, 26], [26, 26]],
    6: [[10, 9], [26, 9], [10, 18], [26, 18], [10, 27], [26, 27]],
  };

  const numericVal = $derived(typeof displayValue === "number" ? displayValue : Number(displayValue));
  const isText = $derived(displayValue === "bus" || displayValue === "m1");
</script>

{#key rolling ? "rolling" : settleKey}
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    style="animation-delay: {delayMs}ms;"
    class="shrink-0 drop-shadow-sm {rolling ? 'gm-die-tumble' : settleKey > 0 ? 'gm-die-settle' : ''}"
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
        font-size={displayValue === "bus" ? "10.5" : "13"}
        font-weight="800"
        fill="#ffffff"
      >
        {displayValue === "bus" ? "BUS" : "M1"}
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
{/key}

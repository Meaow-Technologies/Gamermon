<script lang="ts">
  import type { SpeedDieFace } from "@gamermon/monopoly-engine";

  let {
    value,
    speed = false,
    size = 56,
    rolling = false,
    variant = 0,
  }: {
    value: number | SpeedDieFace;
    speed?: boolean;
    size?: number;
    rolling?: boolean;
    variant?: 0 | 1 | 2;
  } = $props();

  const half = $derived(size / 2);

  // Target Euler rotation bringing each face value directly to the front (+Z).
  // Face layout (standard opposite sides = 7):
  // front=1, back=6, right=3, left=4, top=5, bottom=2
  const TARGET_ROT: Record<string, { x: number; y: number; z: number }> = {
    "1": { x: 0, y: 0, z: 0 },
    "6": { x: 0, y: 180, z: 0 },
    "3": { x: 0, y: -90, z: 0 },
    "4": { x: 0, y: 90, z: 0 },
    "5": { x: -90, y: 0, z: 0 },
    "2": { x: 90, y: 0, z: 0 },
    bus: { x: 0, y: 180, z: 0 },
    m1: { x: 0, y: 90, z: 0 },
  };

  // Speed die face assignments: front=1, bottom=2, right=3, left=m1, top=bus, back=bus
  const SPEED_ROT: Record<string, { x: number; y: number; z: number }> = {
    "1": { x: 0, y: 0, z: 0 },
    "2": { x: 90, y: 0, z: 0 },
    "3": { x: 0, y: -90, z: 0 },
    m1: { x: 0, y: 90, z: 0 },
    bus: { x: -90, y: 0, z: 0 },
  };

  const rot = $derived((speed ? SPEED_ROT[String(value)] : TARGET_ROT[String(value)]) ?? { x: 0, y: 0, z: 0 });
  const endRotStyle = $derived(
    `--rx: ${rot.x + (variant === 1 ? -8 : variant === 2 ? 6 : 4)}deg; --ry: ${rot.y + (variant === 1 ? 10 : variant === 2 ? -8 : -6)}deg; --rz: ${variant === 0 ? -7 : variant === 1 ? 9 : -4}deg; --end-rx: ${rot.x}deg; --end-ry: ${rot.y}deg; --end-rz: ${variant === 0 ? -5 : variant === 1 ? 7 : -2}deg;`,
  );

  const PIPS: Record<number, Array<[number, number]>> = {
    1: [[50, 50]],
    2: [[26, 26], [74, 74]],
    3: [[25, 25], [50, 50], [75, 75]],
    4: [[26, 26], [74, 26], [26, 74], [74, 74]],
    5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
    6: [[28, 22], [72, 22], [28, 50], [72, 50], [28, 78], [72, 78]],
  };

  const faces = $derived(
    speed
      ? [
          { key: "front", val: "1", tf: `translateZ(${half}px)` },
          { key: "back", val: "bus", tf: `rotateY(180deg) translateZ(${half}px)` },
          { key: "right", val: "3", tf: `rotateY(90deg) translateZ(${half}px)` },
          { key: "left", val: "m1", tf: `rotateY(-90deg) translateZ(${half}px)` },
          { key: "top", val: "bus", tf: `rotateX(90deg) translateZ(${half}px)` },
          { key: "bottom", val: "2", tf: `rotateX(-90deg) translateZ(${half}px)` },
        ]
      : [
          { key: "front", val: "1", tf: `translateZ(${half}px)` },
          { key: "back", val: "6", tf: `rotateY(180deg) translateZ(${half}px)` },
          { key: "right", val: "3", tf: `rotateY(90deg) translateZ(${half}px)` },
          { key: "left", val: "4", tf: `rotateY(-90deg) translateZ(${half}px)` },
          { key: "top", val: "5", tf: `rotateX(90deg) translateZ(${half}px)` },
          { key: "bottom", val: "2", tf: `rotateX(-90deg) translateZ(${half}px)` },
        ],
  );
</script>

<div
  class="gm-die3d-slot relative flex items-center justify-center"
  style="width: {size}px; height: {size}px; perspective: {size * 5.2}px;"
  aria-label={speed ? `Speed die ${String(value).toUpperCase()}` : `Die ${value}`}
>
  <!-- Grounded soft felt shadow (radial-gradient instead of expensive blur filter!) -->
  <div
    class="pointer-events-none absolute -bottom-2.5 h-3.5 w-[96%] rounded-full {rolling
      ? variant === 0
        ? 'gm-die3d-shadow-a'
        : variant === 1
          ? 'gm-die3d-shadow-b'
          : 'gm-die3d-shadow-c'
      : 'opacity-55'}"
    style="background: radial-gradient(closest-side, rgba(0,0,0,0.6), rgba(0,0,0,0.18) 55%, transparent);"
  ></div>

  <!-- 3D Cube -->
  <div
    class="gm-die3d-cube relative h-full w-full {rolling
      ? variant === 0
        ? 'gm-die3d-throw-a'
        : variant === 1
          ? 'gm-die3d-throw-b'
          : 'gm-die3d-throw-c'
      : ''}"
    style="transform-style: preserve-3d; {endRotStyle} transform: rotateX({rot.x}deg) rotateY({rot.y}deg) rotateZ({variant === 0 ? -5 : variant === 1 ? 7 : -2}deg);"
  >
    {#each faces as f (f.key)}
      <div
        class="gm-die3d-face absolute inset-0 flex items-center justify-center rounded-[18%] border-[2px] {speed
          ? 'border-white/40 bg-[var(--dice-speed)] text-white'
          : 'border-black/25 bg-[var(--dice-face)] text-[var(--dice-pip)]'}"
        style="transform: {f.tf}; backface-visibility: hidden; background-image: linear-gradient(145deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.12) 100%);"
      >
        {#if f.val === "bus" || f.val === "m1"}
          <span class="font-mono font-extrabold tracking-tight text-white" style="font-size: {Math.round(size * (f.val === 'bus' ? 0.28 : 0.34))}px;">
            {f.val === "bus" ? "BUS" : "M1"}
          </span>
        {:else}
          <svg viewBox="0 0 100 100" class="h-full w-full">
            {#each PIPS[Number(f.val)] ?? [] as [cx, cy]}
              <circle
                {cx}
                {cy}
                r="10.5"
                fill={speed ? "#ffffff" : f.val === "1" ? "var(--gm-loss)" : "var(--dice-pip)"}
              />
            {/each}
          </svg>
        {/if}
      </div>
    {/each}
  </div>
</div>

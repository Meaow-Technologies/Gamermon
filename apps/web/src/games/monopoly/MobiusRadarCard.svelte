<script lang="ts">
  import { getMobiusRing, MOBIUS_RINGS, type PlayerState } from "@gamermon/monopoly-engine";
  import { getSeatToken } from "./art/tokens.js";

  let {
    players,
    currentPlayerId,
    unlockedRings = 1,
    activeRing = 0,
    peekRing = $bindable<0 | 1 | 2 | null>(null),
    seatColorIndexById = {},
    visualPositions = {},
  }: {
    players: PlayerState[];
    currentPlayerId: string;
    unlockedRings?: 1 | 2 | 3;
    activeRing?: 0 | 1 | 2;
    peekRing?: 0 | 1 | 2 | null;
    seatColorIndexById?: Record<string, number>;
    visualPositions?: Record<string, number>;
  } = $props();

  const viewRing = $derived<0 | 1 | 2>(peekRing ?? activeRing);

  function ringRectDotPos(pos: number): { x: number; y: number } {
    const rIdx = getMobiusRing(pos);
    const meta = MOBIUS_RINGS[rIdx]!;
    const frac = (pos - meta.startPos) / meta.tileCount;
    const cx = 60;
    const half = rIdx === 0 ? 48 : rIdx === 1 ? 33 : 18;
    if (frac < 0.25) return { x: cx - half + (frac / 0.25) * (2 * half), y: cx - half };
    if (frac < 0.5) return { x: cx + half, y: cx - half + ((frac - 0.25) / 0.25) * (2 * half) };
    if (frac < 0.75) return { x: cx + half - ((frac - 0.5) / 0.25) * (2 * half), y: cx + half };
    return { x: cx - half, y: cx + half - ((frac - 0.75) / 0.25) * (2 * half) };
  }

  const dots = $derived(
    players
      .map((p, idx) => {
        if (p.bankrupt) return null;
        const pt = ringRectDotPos(visualPositions[p.id] ?? p.position);
        const tok = getSeatToken(seatColorIndexById[p.id] ?? idx);
        return { id: p.id, name: p.name, x: pt.x, y: pt.y, color: tok.color, active: p.id === currentPlayerId };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  );
</script>

<div class="rounded-[var(--radius-control)] border-2 border-line-strong bg-surface p-2.5">
  <div class="mb-1.5 flex items-center justify-between font-mono text-[10px] font-extrabold uppercase tracking-wider text-muted">
    <span>3-Ring Live Map</span>
    {#if peekRing !== null && peekRing !== activeRing}
      <button
        type="button"
        class="rounded border border-amber-400/70 bg-amber-400/20 px-1.5 py-0.5 text-[9px] text-amber-300 hover:bg-amber-400/30"
        onclick={() => (peekRing = null)}
      >
        Follow
      </button>
    {:else}
      <span class="text-[9px] opacity-75">Tap ring</span>
    {/if}
  </div>

  <svg viewBox="0 0 120 120" class="mx-auto block aspect-square w-full max-w-[168px] rounded-[6px] bg-[#080b14]" aria-label="Interactive 3-ring Möbius live map">
    <!-- Diagonal Escape Seam -->
    <line x1="12" y1="12" x2="108" y2="108" stroke="#fbbf24" stroke-width="1.6" stroke-dasharray="3.5 3" stroke-opacity="0.6" />

    <!-- Ring 0 (Outer) -->
    <rect
      x="12" y="12" width="96" height="96" rx="6"
      fill={viewRing === 0 ? "rgba(16,185,129,0.09)" : "none"}
      stroke={viewRing === 0 ? "#10b981" : "rgba(16,185,129,0.5)"}
      stroke-width={viewRing === 0 ? "3.2" : "2"}
      class="cursor-pointer transition-all"
      role="button"
      tabindex="0"
      onclick={() => (peekRing = 0)}
      onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 0; }}
    />
    <!-- Ring 1 (Mid) -->
    <rect
      x="27" y="27" width="66" height="66" rx="5"
      fill={viewRing === 1 ? "rgba(168,85,247,0.12)" : "none"}
      stroke={unlockedRings >= 2 ? (viewRing === 1 ? "#a855f7" : "rgba(168,85,247,0.55)") : "rgba(148,163,184,0.32)"}
      stroke-width={viewRing === 1 ? "3.2" : "2"}
      stroke-dasharray={unlockedRings >= 2 ? undefined : "4 3"}
      class="cursor-pointer transition-all"
      role="button"
      tabindex="0"
      onclick={() => (peekRing = 1)}
      onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 1; }}
    />
    <!-- Ring 2 (Inner Core) -->
    <rect
      x="42" y="42" width="36" height="36" rx="4"
      fill={viewRing === 2 ? "rgba(245,158,11,0.16)" : "none"}
      stroke={unlockedRings >= 3 ? (viewRing === 2 ? "#f59e0b" : "rgba(245,158,11,0.6)") : "rgba(148,163,184,0.3)"}
      stroke-width={viewRing === 2 ? "3.2" : "2"}
      stroke-dasharray={unlockedRings >= 3 ? undefined : "3 3"}
      class="cursor-pointer transition-all"
      role="button"
      tabindex="0"
      onclick={() => (peekRing = 2)}
      onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") peekRing = 2; }}
    />

    <!-- Live player dots across all 3 rings -->
    {#each dots as dot (dot.id)}
      <circle
        cx={dot.x}
        cy={dot.y}
        r={dot.active ? 5.2 : 3.8}
        fill={dot.color}
        stroke="#ffffff"
        stroke-width={dot.active ? 1.8 : 1.1}
      >
        <title>{dot.name}</title>
      </circle>
    {/each}
  </svg>

  <div class="mt-2 grid grid-cols-3 gap-1 font-mono text-[9px] font-bold uppercase">
    {#each MOBIUS_RINGS as rm (rm.index)}
      <button
        type="button"
        class="rounded border px-1 py-0.5 text-center transition-colors {viewRing === rm.index
          ? 'border-white/50 text-white'
          : 'border-line text-muted hover:text-foreground'}"
        style={viewRing === rm.index ? `background: color-mix(in srgb, ${rm.accent} 38%, #0f172a); border-color: ${rm.accent};` : ""}
        onclick={() => (peekRing = rm.index === activeRing ? null : rm.index)}
      >
        {rm.index === 0 ? "Outer" : rm.index === 1 ? "Mid" : "Core"}{rm.index + 1 > unlockedRings ? " 🔒" : ""}
      </button>
    {/each}
  </div>
</div>

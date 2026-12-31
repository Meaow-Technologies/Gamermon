<script lang="ts">
  import { COMPANY_SPACES, PROPERTY_GROUPS, type PropertyGroupId, type PropertyState } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";

  let {
    viewerId,
    properties,
    onInspect,
    onClose,
  }: {
    viewerId: string;
    properties: Record<number, PropertyState>;
    onInspect: (position: number) => void;
    onClose: () => void;
  } = $props();

  const grouped = $derived.by(() => {
    const map = new Map<PropertyGroupId, typeof COMPANY_SPACES[number][]>();
    for (const c of COMPANY_SPACES) {
      if (properties[c.position]?.ownerId !== viewerId) continue;
      const list = map.get(c.group) ?? [];
      list.push(c);
      map.set(c.group, list);
    }
    return [...map.entries()].map(([groupId, items]) => ({
      groupId,
      info: PROPERTY_GROUPS[groupId],
      items: items.map((company) => ({ company, prop: properties[company.position]! })),
    }));
  });

  const totalOwned = $derived(grouped.reduce((sum, g) => sum + g.items.length, 0));
</script>

<div class="flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex items-center justify-between border-b-2 border-paper-rule px-3.5 py-2.5">
    <div>
      <h3 class="font-display text-lg font-bold leading-tight">Your Properties</h3>
      <p class="font-mono text-[10px] opacity-70">{totalOwned} owned · tap any row for deed</p>
    </div>
    <button
      type="button"
      class="flex h-8 w-8 items-center justify-center rounded border-2 border-paper-rule text-xs font-bold hover:border-paper-ink"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
    {#if grouped.length === 0}
      <p class="py-8 text-center opacity-70">You don't own any companies yet.</p>
    {:else}
      {#each grouped as grp (grp.groupId)}
        <div class="rounded border border-paper-rule bg-white/60 p-2">
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <span class="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
              <span class="h-2.5 w-2.5 rounded-sm" style="background: {getSectorVar(grp.groupId)}"></span>
              {grp.info.name}
            </span>
            <span class="font-mono text-[10px] font-bold opacity-75">
              {grp.items.length}/{grp.info.positions.length}
            </span>
          </div>
          <div class="space-y-1">
            {#each grp.items as entry (entry.company.position)}
              <button
                type="button"
                class="flex min-h-9 w-full items-center justify-between rounded border border-paper-rule/70 bg-paper px-2.5 py-1 text-left hover:border-paper-ink"
                onclick={() => onInspect(entry.company.position)}
              >
                <span class="font-bold">{entry.company.name}</span>
                <span class="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
                  {#if entry.prop.mortgaged}
                    <span class="rounded bg-loss px-1.5 py-0.5 font-bold text-white">M · {entry.prop.mortgageRoundsLeft ?? 0}r</span>
                  {:else if entry.prop.buildingLevel === 5}
                    <span class="rounded bg-gain px-1.5 py-0.5 font-bold text-white">Corp</span>
                  {:else if entry.prop.buildingLevel > 0}
                    <span class="rounded bg-paper-ink px-1.5 py-0.5 font-bold text-paper">Lv {entry.prop.buildingLevel}</span>
                  {/if}
                  <span class="opacity-70">{fmtCash(entry.company.price)}</span>
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

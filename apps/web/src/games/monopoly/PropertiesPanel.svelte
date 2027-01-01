<script lang="ts">
  import { COMPANY_SPACES, PROPERTY_GROUPS, type PropertyGroupId, type PropertyState } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";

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

<div
  class="flex max-h-full w-full flex-col overflow-hidden rounded-[6px] border-2 border-paper-ink bg-paper text-paper-ink"
  style="box-shadow: 0 0 28px -8px rgba(56,189,248,0.28), 0 18px 36px rgba(0,0,0,0.42);"
>
  <div class="flex shrink-0 items-center justify-between bg-paper-ink px-4 py-2.5 text-paper">
    <div>
      <h3 class="font-display text-lg font-bold leading-tight">Your Properties</h3>
      <p class="font-mono text-[10px] opacity-75">{totalOwned} owned · tap any row for deed</p>
    </div>
    <button
      type="button"
      class="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10 text-xs font-bold text-paper hover:bg-white/25"
      onclick={onClose}
    >
      ✕
    </button>
  </div>

  <div class="flex-1 space-y-2.5 overflow-y-auto p-3 text-[13px]">
    {#if grouped.length === 0}
      <p class="py-8 text-center opacity-70">You don't own any companies yet.</p>
    {:else}
      {#each grouped as grp (grp.groupId)}
        <div class="rounded border border-paper-rule bg-white/60 p-2">
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <span class="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase">
              <span class="h-2.5 w-2.5 rounded-sm" style="background: {getSectorVar(grp.groupId)}"></span>
              {grp.info.name}
            </span>
            <span class="font-mono text-[10px] font-bold opacity-75">
              {grp.items.length}/{grp.info.positions.length}
            </span>
          </div>
          <div class="space-y-1.5">
            {#each grp.items as entry (entry.company.position)}
              <button
                type="button"
                class="flex min-h-11 w-full items-center justify-between gap-2 rounded border border-paper-rule/80 bg-paper px-2.5 py-1.5 text-left hover:border-paper-ink"
                onclick={() => onInspect(entry.company.position)}
              >
                <span class="flex min-w-0 items-center gap-2.5">
                  <span class="flex h-8 w-10 shrink-0 items-center justify-center rounded border border-paper-rule/80 bg-white p-1">
                    <CompanyEmblem space={entry.company} size={24} />
                  </span>
                  <span class="truncate text-sm font-bold">{entry.company.name}</span>
                </span>
                <span class="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
                  {#if entry.prop.mortgaged}
                    <span class="rounded bg-loss px-1.5 py-0.5 font-bold text-white">M · {entry.prop.mortgageRoundsLeft ?? 0}r</span>
                  {:else if entry.prop.buildingLevel === 5}
                    <span class="rounded bg-gain px-1.5 py-0.5 font-bold text-white">Corp</span>
                  {:else if entry.prop.buildingLevel > 0}
                    <span class="rounded bg-paper-ink px-1.5 py-0.5 font-bold text-paper">Lv {entry.prop.buildingLevel}</span>
                  {/if}
                  <span class="font-semibold opacity-75">{fmtCash(entry.company.price)}</span>
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

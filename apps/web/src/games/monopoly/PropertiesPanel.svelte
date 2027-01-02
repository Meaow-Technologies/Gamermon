<script lang="ts">
  import { getCompaniesFor, getGroupsFor, type BoardLayout, type CompanySpace, type PropertyGroupId, type PropertyState } from "@gamermon/monopoly-engine";
  import { fmtCash, getSectorVar } from "./art/boardData.js";
  import CompanyEmblem from "./art/CompanyEmblem.svelte";

  let {
    viewerId,
    properties,
    layout = "classic40",
    onInspect,
    onClose,
  }: {
    viewerId: string;
    properties: Record<number, PropertyState>;
    layout?: BoardLayout;
    onInspect: (position: number) => void;
    onClose: () => void;
  } = $props();

  const grouped = $derived.by(() => {
    const companies = getCompaniesFor(layout);
    const groups = getGroupsFor(layout);
    const map = new Map<PropertyGroupId, CompanySpace[]>();
    for (const c of companies) {
      if (properties[c.position]?.ownerId !== viewerId) continue;
      const list = map.get(c.group) ?? [];
      list.push(c);
      map.set(c.group, list);
    }
    return [...map.entries()].map(([groupId, items]) => ({
      groupId,
      info: groups[groupId],
      items: items.map((company) => ({ company, prop: properties[company.position]! })),
    }));
  });

  const totalOwned = $derived(grouped.reduce((sum, g) => sum + g.items.length, 0));
</script>

<div class="retro-shadow flex max-h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper text-paper-ink">
  <div class="flex shrink-0 items-center justify-between gap-3 border-b-2 border-paper-ink bg-paper px-4 py-2.5">
    <div>
      <div class="font-mono text-[9.5px] font-bold uppercase tracking-widest text-paper-ink/60">Owned Assets</div>
      <h3 class="font-display text-lg font-bold leading-tight">Your Properties</h3>
      <p class="font-mono text-[9.5px] text-paper-ink/65">{totalOwned} owned · tap any row for deed</p>
    </div>
    <button
      type="button"
      aria-label="Close properties"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-ink/35 bg-white/75 text-xs font-bold text-paper-ink transition-colors hover:border-paper-ink hover:bg-white"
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

<script lang="ts" generics="T extends string">
  let {
    id,
    label,
    ariaLabel,
    value = $bindable(),
    options,
    variant = "paper",
    align = "left",
    fullWidth = false,
    compact = false,
  }: {
    id?: string;
    label?: string;
    ariaLabel?: string;
    value: T;
    options: ReadonlyArray<{ value: T; label: string; sub?: string }>;
    variant?: "paper" | "surface";
    align?: "left" | "right";
    fullWidth?: boolean;
    compact?: boolean;
  } = $props();

  let open = $state(false);
  let activeIndex = $state(0);
  let rootEl = $state<HTMLDivElement | null>(null);

  const selected = $derived(options.find((o) => o.value === value) ?? options[0]);
  const selectedIndex = $derived(Math.max(0, options.findIndex((o) => o.value === value)));

  function toggle(): void {
    if (open) {
      open = false;
      return;
    }
    activeIndex = selectedIndex;
    open = true;
  }

  function choose(next: T): void {
    value = next;
    open = false;
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activeIndex = selectedIndex;
        open = true;
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      open = false;
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % options.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + options.length) % options.length;
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) choose(opt.value);
    }
  }

  $effect(() => {
    if (!open || typeof window === "undefined") return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootEl && !rootEl.contains(e.target as Node)) {
        open = false;
      }
    };
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") open = false;
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onGlobalKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onGlobalKey);
    };
  });

  const isPaper = $derived(variant === "paper");
</script>

<div bind:this={rootEl} class="relative {fullWidth ? 'w-full' : 'inline-block max-w-full'}">
  <button
    {id}
    type="button"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={ariaLabel ?? label}
    class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-2 text-left font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent {fullWidth
      ? 'w-full'
      : ''} {compact
      ? 'min-h-8 px-2.5 text-xs'
      : 'min-h-10 px-3 text-xs sm:text-[13px]'} {isPaper
      ? 'border-paper-ink bg-white text-paper-ink hover:bg-paper-rule/25'
      : 'border-line-strong bg-surface text-foreground hover:bg-surface-2'}"
    onclick={toggle}
    onkeydown={handleKeydown}
  >
    <span class="truncate">{selected?.label ?? "Select…"}</span>
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="shrink-0 opacity-75 transition-transform duration-150 {open ? 'rotate-180' : ''}"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </button>

  {#if open}
    <!-- Desktop anchored retro popover -->
    <div
      role="listbox"
      aria-label={ariaLabel ?? label ?? "Options"}
      class="retro-shadow absolute z-50 mt-1.5 hidden max-h-64 min-w-[12.5rem] overflow-y-auto rounded-[var(--radius-control)] border-2 p-1 sm:block {fullWidth
        ? 'inset-x-0'
        : align === 'right'
          ? 'right-0'
          : 'left-0'} {isPaper
        ? 'border-paper-ink bg-paper text-paper-ink'
        : 'border-line-strong bg-surface text-foreground'}"
    >
      {#each options as opt, idx (opt.value)}
        <button
          type="button"
          role="option"
          aria-selected={opt.value === value}
          class="flex min-h-9 w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-2 text-left text-xs font-bold transition-colors {opt.value === value
            ? isPaper
              ? 'bg-paper-ink text-paper'
              : 'bg-accent text-accent-ink'
            : idx === activeIndex
              ? isPaper
                ? 'bg-paper-rule/45 text-paper-ink'
                : 'bg-surface-2 text-foreground'
              : isPaper
                ? 'hover:bg-paper-rule/35'
                : 'hover:bg-surface-2'}"
          onmouseenter={() => (activeIndex = idx)}
          onclick={() => choose(opt.value)}
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate">{opt.label}</span>
            {#if opt.sub}
              <span class="block text-[10.5px] font-medium opacity-70">{opt.sub}</span>
            {/if}
          </span>
          {#if opt.value === value}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Mobile styled retro bottom sheet (replaces ugly native OS picker!) -->
    <div
      class="gm-backdrop-in fixed inset-0 z-[70] flex items-end justify-center bg-black/55 p-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) open = false;
      }}
    >
      <div
        role="listbox"
        aria-label={ariaLabel ?? label ?? "Options"}
        class="gm-sheet-up retro-shadow w-full max-w-md overflow-hidden rounded-[var(--radius-card)] border-2 {isPaper
          ? 'border-paper-ink bg-paper text-paper-ink'
          : 'border-line-strong bg-surface text-foreground'}"
      >
        <div
          class="flex items-center justify-between border-b-2 px-4 py-2.5 {isPaper
            ? 'border-paper-rule bg-white/60'
            : 'border-line bg-surface-2'}"
        >
          <span class="font-mono text-[11px] font-extrabold uppercase tracking-widest opacity-75">
            {label ?? ariaLabel ?? "Choose option"}
          </span>
          <button
            type="button"
            aria-label="Close options"
            class="flex h-7 w-7 items-center justify-center rounded border text-xs font-bold {isPaper
              ? 'border-paper-ink/40 hover:bg-paper-rule/30'
              : 'border-line-strong hover:bg-surface'}"
            onclick={() => (open = false)}
          >
            ✕
          </button>
        </div>
        <div class="max-h-[55dvh] space-y-1.5 overflow-y-auto p-3">
          {#each options as opt (opt.value)}
            <button
              type="button"
              role="option"
              aria-selected={opt.value === value}
              class="flex min-h-12 w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border-2 px-3.5 py-2.5 text-left text-sm font-bold transition-colors active:scale-[0.99] {opt.value === value
                ? isPaper
                  ? 'border-paper-ink bg-paper-ink text-paper'
                  : 'border-accent bg-accent text-accent-ink'
                : isPaper
                  ? 'border-paper-rule bg-white text-paper-ink hover:border-paper-ink'
                  : 'border-line bg-surface-2/60 text-foreground hover:border-line-strong'}"
              onclick={() => choose(opt.value)}
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate">{opt.label}</span>
                {#if opt.sub}
                  <span class="block text-[11px] font-medium opacity-75">{opt.sub}</span>
                {/if}
              </span>
              {#if opt.value === value}
                <span
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-current"
                  aria-hidden="true"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              {:else}
                <span class="h-5 w-5 shrink-0 rounded-full border-2 border-current opacity-35" aria-hidden="true"></span>
              {/if}
            </button>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

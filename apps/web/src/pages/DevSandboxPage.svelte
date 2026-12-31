<script lang="ts">
  import NotFoundPage from "./NotFoundPage.svelte";

  let status = $state<"checking" | "allowed" | "denied">("checking");
  let actorId = $state<string | null>(null);

  $effect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/dev/me", { credentials: "same-origin" });
        if (!res.ok) {
          status = "denied";
          return;
        }
        const data = (await res.json()) as { ok: boolean; actorId: string | null };
        actorId = data.actorId;
        status = data.ok ? "allowed" : "denied";
      } catch {
        status = "denied";
      }
    })();
  });
</script>

{#if status === "denied"}
  <!-- Standard 404 keeps /dev stealth to unauthorized users -->
  <NotFoundPage />
{:else if status === "allowed"}
  <div class="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
    <header class="border-b-2 border-line-strong pb-4">
      <div class="font-mono text-xs font-bold uppercase tracking-widest text-loss">
        Restricted Testing Console
      </div>
      <h1 class="mt-1 font-display text-3xl font-bold">Gamermon /dev</h1>
      <p class="mt-1 text-sm text-muted">Authenticated as {actorId}. Zero stats or XP are ever recorded here.</p>
    </header>
    <div class="rounded-[var(--radius-card)] border-2 border-line-strong bg-surface p-6 text-sm text-muted">
      Server gate verified! Phase 3 adds the Bot Sandbox Launcher, in-browser AI-vs-AI Simulation Runner, Mystery card god-controls, and 4-theme Asset Lab right here.
    </div>
  </div>
{/if}

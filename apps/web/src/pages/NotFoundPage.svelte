<script lang="ts">
  import { navigate } from "../lib/router.svelte.js";
</script>

<div class="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-xl items-center px-4 py-12 text-center">
  <div class="retro-shadow w-full rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-8 text-paper-ink">
    <div class="font-mono text-5xl font-extrabold opacity-30">404</div>
    <h1 class="mt-2 font-display text-3xl font-bold">Page not found</h1>
    <p class="mt-2 text-sm opacity-80">
      That route doesn't exist or isn't available to your account.
    </p>
    <button
      type="button"
      class="mt-6 min-h-11 rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-5 text-sm font-bold text-paper"
      onclick={() => navigate("/")}
    >
      Back to Home
    </button>
  </div>
</div>

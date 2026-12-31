<script lang="ts">
  import { fade, scale } from "svelte/transition";
  import { auth, closeAuthModal, loginAsGuest, startDiscordLogin } from "../lib/auth.svelte.js";

  let nickname = $state("");

  async function submitGuest(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const ok = await loginAsGuest(nickname);
    if (ok) nickname = "";
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape" && auth.modalOpen) closeAuthModal();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if auth.modalOpen}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
    transition:fade={{ duration: 140 }}
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeAuthModal();
    }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      transition:scale={{ start: 0.96, duration: 160 }}
      class="retro-shadow w-full max-w-md rounded-[var(--radius-card)] border-2 border-paper-ink bg-paper p-5 text-paper-ink shadow-2xl sm:p-6"
    >
      <div class="flex items-start justify-between gap-4 border-b-2 border-paper-rule pb-3">
        <div>
          <h2 id="auth-modal-title" class="font-display text-2xl font-bold leading-tight">
            Join the Table
          </h2>
          <p class="mt-1 text-sm opacity-80">
            Pick a guest nickname to play right away, or sign in with Discord.
          </p>
        </div>
        <button
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border-2 border-paper-rule font-bold hover:border-paper-ink"
          aria-label="Close dialog"
          onclick={closeAuthModal}
        >
          ✕
        </button>
      </div>

      {#if auth.notice}
        <div class="mt-4 rounded-[var(--radius-control)] border-2 border-paper-ink/40 bg-paper-rule/30 p-3 text-xs font-medium leading-relaxed">
          {auth.notice}
        </div>
      {/if}

      {#if auth.error}
        <div class="mt-4 rounded-[var(--radius-control)] border-2 border-loss bg-loss/10 p-3 text-xs font-bold text-loss">
          {auth.error}
        </div>
      {/if}

      <form class="mt-5 space-y-3" onsubmit={submitGuest}>
        <label class="block text-xs font-extrabold uppercase tracking-wider" for="guest-nickname">
          Guest Nickname
        </label>
        <input
          id="guest-nickname"
          type="text"
          maxlength="20"
          autocomplete="nickname"
          placeholder="e.g. AceTrader"
          bind:value={nickname}
          class="min-h-12 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-white px-3.5 text-base font-semibold text-paper-ink placeholder:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper-ink"
        />
        <button
          type="submit"
          disabled={auth.busy}
          class="min-h-12 w-full rounded-[var(--radius-control)] border-2 border-paper-ink bg-paper-ink px-4 text-sm font-bold text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {auth.busy ? "Setting up…" : "Continue as Guest"}
        </button>
      </form>

      <div class="my-4 flex items-center gap-3 text-xs font-bold uppercase tracking-widest opacity-55">
        <span class="h-px flex-1 bg-paper-rule"></span>
        <span>or</span>
        <span class="h-px flex-1 bg-paper-rule"></span>
      </div>

      <button
        type="button"
        class="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[var(--radius-control)] border-2 border-paper-ink bg-[#5865F2] px-4 text-sm font-bold text-white transition-opacity hover:opacity-90"
        onclick={startDiscordLogin}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path
            d="M20.32 4.37a19.8 19.8 0 0 0-4.9-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.27 18.27 0 0 0-5.46 0 12.64 12.64 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.9 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.12c.13-.1.25-.2.37-.3a.07.07 0 0 1 .08-.01c3.93 1.8 8.18 1.8 12.06 0a.07.07 0 0 1 .08.01c.12.1.25.2.37.3a.08.08 0 0 1 0 .12c-.6.35-1.22.66-1.88.9a.08.08 0 0 0-.04.1c.36.7.77 1.36 1.22 2a.08.08 0 0 0 .09.02 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.22 0 2.18 1.1 2.16 2.42 0 1.34-.94 2.42-2.16 2.42Z"
          />
        </svg>
        <span>Log in with Discord</span>
      </button>

      <p class="mt-3 text-center text-[11px] opacity-70">
        Zero cosmetics · Guest stats seamlessly carry over if you link Discord later.
      </p>
    </div>
  </div>
{/if}

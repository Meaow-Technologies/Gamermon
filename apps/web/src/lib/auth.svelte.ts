import { GuestLoginSchema, type SessionUser } from "@gamermon/shared";
import { clearActiveRoom } from "./activeRoom.svelte.js";

export const auth = $state({
  user: null as SessionUser | null,
  loaded: false,
  discordConfigured: false,
  modalOpen: false,
  busy: false,
  error: null as string | null,
  notice: null as string | null,
});

export function openAuthModal(notice: string | null = null): void {
  auth.error = null;
  auth.notice = notice;
  auth.modalOpen = true;
}

export function closeAuthModal(): void {
  auth.modalOpen = false;
  auth.error = null;
  auth.notice = null;
}

export async function loadSession(): Promise<void> {
  const maxAttempts = 3;
  try {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6_000);
      try {
        const res = await fetch("/api/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.status >= 500 && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
          continue;
        }
        if (!res.ok) return;
        const data = (await res.json()) as { user: SessionUser | null; discordConfigured?: boolean };
        auth.user = data.user;
        auth.discordConfigured = Boolean(data.discordConfigured);
        return;
      } catch {
        if (attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
          continue;
        }
        // Running offline or preview without API proxy
      } finally {
        clearTimeout(timeout);
      }
    }
  } finally {
    auth.loaded = true;
  }
}

export async function loginAsGuest(nickname: string): Promise<boolean> {
  auth.error = null;
  const parsed = GuestLoginSchema.safeParse({ nickname });
  if (!parsed.success) {
    auth.error = parsed.error.issues[0]?.message ?? "Invalid nickname.";
    return false;
  }

  auth.busy = true;
  try {
    const res = await fetch("/api/auth/guest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ nickname: parsed.data.nickname }),
    });
    const data = (await res.json().catch(() => null)) as
      | { user?: SessionUser; error?: string }
      | null;
    if (!res.ok || !data?.user) {
      auth.error = data?.error ?? "Could not start guest session. Start the API server to persist profiles.";
      return false;
    }
    auth.user = data.user;
    closeAuthModal();
    return true;
  } catch {
    auth.error = "Unable to reach the server. Please try again in a moment.";
    return false;
  } finally {
    auth.busy = false;
  }
}

export async function logout(): Promise<void> {
  auth.busy = true;
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    // Ignore network error on clear
  } finally {
    auth.user = null;
    clearActiveRoom();
    auth.busy = false;
  }
}

export function startDiscordLogin(): void {
  auth.error = null;
  if (!auth.discordConfigured) {
    auth.notice =
      "Discord login is wired and ready, but credentials aren't added yet. Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in Worker secrets (or apps/server/.dev.vars) to enable it.";
    return;
  }
  window.location.href = "/api/auth/discord";
}

export interface ActiveRoomRef {
  code: string;
  status: "lobby" | "playing" | "ended";
  updatedAtMs: number;
}

const STORAGE_KEY = "gamermon_active_room";

function loadStored(): ActiveRoomRef | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveRoomRef>;
    if (
      typeof parsed.code === "string" &&
      /^[A-Z0-9]{6}$/.test(parsed.code) &&
      (parsed.status === "lobby" || parsed.status === "playing" || parsed.status === "ended")
    ) {
      return {
        code: parsed.code,
        status: parsed.status,
        updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export const activeRoom = $state<{ current: ActiveRoomRef | null }>({
  current: loadStored(),
});

export function setActiveRoom(code: string, status: ActiveRoomRef["status"]): void {
  const upper = code.toUpperCase();
  if (status === "ended") {
    clearActiveRoom();
    return;
  }
  const next: ActiveRoomRef = { code: upper, status, updatedAtMs: Date.now() };
  activeRoom.current = next;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode
  }
}

export function clearActiveRoom(): void {
  activeRoom.current = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

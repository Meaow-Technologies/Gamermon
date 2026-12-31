import type { Env } from "../index.js";
import { parseCookies, timingSafeEqualStrings } from "../auth/crypto.js";
import { getAuthenticatedPlayerId } from "../auth/routes.js";

export const DEV_TOKEN_COOKIE = "gm_dev_token";

/**
 * Strictly checks whether a request is authorized for the secret `/dev` console.
 * Unauthorized callers ALWAYS receive `404 Not Found` (never `403`).
 */
export async function isDevAuthorized(req: Request, env: Env): Promise<{ ok: boolean; actorId: string | null }> {
  const playerId = await getAuthenticatedPlayerId(req, env).catch(() => null);

  // 1. Check allowlisted player IDs or Discord IDs
  const rawAllowlist = env.DEV_ACCESS_IDS?.trim();
  if (rawAllowlist && playerId) {
    const allowed = new Set(
      rawAllowlist
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    if (allowed.has(playerId)) {
      return { ok: true, actorId: playerId };
    }
    // Check linked discord_id in D1 if available
    try {
      const row = await env.DB.prepare(`SELECT discord_id FROM players WHERE id = ?1`)
        .bind(playerId)
        .first<{ discord_id: string | null }>();
      if (row?.discord_id && allowed.has(row.discord_id)) {
        return { ok: true, actorId: playerId };
      }
    } catch {
      // Ignore D1 errors and deny access safely
    }
  }

  // 2. Check optional DEV_ACCESS_TOKEN (header or cookie) with timing-safe equality
  const expectedToken = env.DEV_ACCESS_TOKEN?.trim();
  if (expectedToken && expectedToken.length >= 8) {
    const authHeader = req.headers.get("authorization");
    const bearer = authHeader?.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : null;
    const headerToken = req.headers.get("x-dev-token")?.trim() ?? null;
    const cookieToken = parseCookies(req.headers.get("cookie"))[DEV_TOKEN_COOKIE] ?? null;

    const candidate = bearer ?? headerToken ?? cookieToken;
    if (candidate && timingSafeEqualStrings(candidate, expectedToken)) {
      return { ok: true, actorId: playerId ?? "dev_token" };
    }
  }

  return { ok: false, actorId: null };
}

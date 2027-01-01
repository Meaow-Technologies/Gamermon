import { Hono } from "hono";
import { GuestLoginSchema } from "@gamermon/shared";
import type { Env } from "../index.js";
import {
  OAUTH_STATE_COOKIE_NAME,
  parseCookies,
  randomTokenHex,
  resolveSessionSecret,
  serializeCookie,
  SESSION_COOKIE_NAME,
  signSession,
  signToken,
  timingSafeEqualStrings,
  verifySession,
  verifyToken,
} from "./crypto.js";
import {
  createGuestPlayer,
  getSessionUserById,
  updateGuestNickname,
  upsertDiscordPlayer,
} from "./store.js";

const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const STATE_MAX_AGE = 60 * 10; // 10 minutes

export function isDiscordConfigured(env: Env): boolean {
  return Boolean(
    env.DISCORD_CLIENT_ID &&
      env.DISCORD_CLIENT_SECRET &&
      !env.DISCORD_CLIENT_ID.startsWith("your-") &&
      !env.DISCORD_CLIENT_SECRET.startsWith("your-"),
  );
}

function isSecureRequest(url: string): boolean {
  return url.startsWith("https://");
}

export function isSameOriginMutation(req: Request, env: Env): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Non-browser clients / same-origin curl
  const reqOrigin = new URL(req.url).origin;
  if (origin === reqOrigin) return true;
  if (env.APP_ORIGIN && origin === env.APP_ORIGIN) return true;
  return false;
}

export async function getAuthenticatedPlayerId(req: Request, env: Env): Promise<string | null> {
  const cookies = parseCookies(req.headers.get("cookie"));
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  const secret = resolveSessionSecret(env.SESSION_SECRET, req.url);
  const payload = await verifySession(token, secret);
  return payload?.pid ?? null;
}

export const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.get("/me", async (c) => {
  const discordConfigured = isDiscordConfigured(c.env);
  try {
    const playerId = await getAuthenticatedPlayerId(c.req.raw, c.env);
    if (!playerId) return c.json({ user: null, discordConfigured });
    const user = await getSessionUserById(c.env.DB, playerId);
    return c.json({ user, discordConfigured });
  } catch {
    return c.json({ user: null, discordConfigured });
  }
});

authRoutes.post("/guest", async (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = GuestLoginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid nickname." }, 400);
  }

  const secret = resolveSessionSecret(c.env.SESSION_SECRET, c.req.url);
  const existingId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  const existingUser = existingId
    ? await updateGuestNickname(c.env.DB, existingId, parsed.data.nickname)
    : null;
  const user = existingUser ?? (await createGuestPlayer(c.env.DB, parsed.data.nickname));

  const sessionToken = await signSession(user.id, secret, SESSION_MAX_AGE);
  c.header(
    "set-cookie",
    serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
      maxAgeSeconds: SESSION_MAX_AGE,
      secure: isSecureRequest(c.req.url),
    }),
  );
  return c.json({ user });
});

authRoutes.post("/logout", (c) => {
  if (!isSameOriginMutation(c.req.raw, c.env)) {
    return c.json({ error: "Cross-origin request rejected." }, 403);
  }
  c.header(
    "set-cookie",
    serializeCookie(SESSION_COOKIE_NAME, "", {
      maxAgeSeconds: 0,
      secure: isSecureRequest(c.req.url),
    }),
  );
  return c.json({ ok: true });
});

authRoutes.get("/discord", async (c) => {
  if (!isDiscordConfigured(c.env)) {
    return c.json(
      {
        error: "discord_not_configured",
        message:
          "Discord OAuth credentials are not configured yet. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET to enable Discord sign-in.",
      },
      503,
    );
  }

  const secret = resolveSessionSecret(c.env.SESSION_SECRET, c.req.url);
  const nonce = randomTokenHex(16);
  const signedState = await signToken(nonce, secret);
  const redirectUri = c.env.DISCORD_REDIRECT_URI ?? `${new URL(c.req.url).origin}/api/auth/discord/callback`;

  const authorizeUrl = new URL("https://discord.com/api/oauth2/authorize");
  authorizeUrl.searchParams.set("client_id", c.env.DISCORD_CLIENT_ID!);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "identify");
  authorizeUrl.searchParams.set("state", nonce);

  c.header(
    "set-cookie",
    serializeCookie(OAUTH_STATE_COOKIE_NAME, signedState, {
      maxAgeSeconds: STATE_MAX_AGE,
      secure: isSecureRequest(c.req.url),
    }),
  );
  return c.redirect(authorizeUrl.toString(), 302);
});

interface DiscordTokenResponse {
  access_token?: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

authRoutes.get("/discord/callback", async (c) => {
  if (!isDiscordConfigured(c.env)) {
    return c.json({ error: "discord_not_configured" }, 503);
  }

  const code = c.req.query("code");
  const returnedState = c.req.query("state");
  const cookies = parseCookies(c.req.raw.headers.get("cookie"));
  const stateCookie = cookies[OAUTH_STATE_COOKIE_NAME];
  const appOrigin = c.env.APP_ORIGIN ?? new URL(c.req.url).origin;
  const secure = isSecureRequest(c.req.url);

  // Clear one-time state cookie immediately
  c.header(
    "set-cookie",
    serializeCookie(OAUTH_STATE_COOKIE_NAME, "", { maxAgeSeconds: 0, secure }),
    { append: true },
  );

  if (!code || !returnedState || !stateCookie) {
    return c.redirect(`${appOrigin}/?authError=invalid_state`, 302);
  }

  const secret = resolveSessionSecret(c.env.SESSION_SECRET, c.req.url);
  const expectedNonce = await verifyToken(stateCookie, secret);
  if (!expectedNonce || !timingSafeEqualStrings(expectedNonce, returnedState)) {
    return c.redirect(`${appOrigin}/?authError=state_mismatch`, 302);
  }

  const redirectUri = c.env.DISCORD_REDIRECT_URI ?? `${new URL(c.req.url).origin}/api/auth/discord/callback`;
  const formBody = new URLSearchParams({
    client_id: c.env.DISCORD_CLIENT_ID!,
    client_secret: c.env.DISCORD_CLIENT_SECRET!,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  }).toString();

  let tokenRes: Response;
  try {
    tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
        "user-agent": "Gamermon/1.0 (+https://github.com/Meaow-Technologies/Gamermon)",
      },
      body: formBody,
    });
  } catch (err) {
    console.error("Discord token fetch failed:", err instanceof Error ? err.message : "unknown");
    return c.redirect(`${appOrigin}/?authError=discord_unreachable`, 302);
  }
  if (!tokenRes.ok) {
    console.error("Discord token exchange HTTP status:", tokenRes.status);
    return c.redirect(`${appOrigin}/?authError=token_exchange_failed`, 302);
  }

  const tokenData = (await tokenRes.json()) as DiscordTokenResponse;
  if (!tokenData.access_token) {
    return c.redirect(`${appOrigin}/?authError=missing_access_token`, 302);
  }

  let userRes: Response;
  try {
    userRes = await fetch("https://discord.com/api/users/@me", {
      headers: {
        authorization: `Bearer ${tokenData.access_token}`,
        accept: "application/json",
        "user-agent": "Gamermon/1.0 (+https://github.com/Meaow-Technologies/Gamermon)",
      },
    });
  } catch (err) {
    console.error("Discord profile fetch failed:", err instanceof Error ? err.message : "unknown");
    return c.redirect(`${appOrigin}/?authError=discord_unreachable`, 302);
  }
  if (!userRes.ok) {
    console.error("Discord profile HTTP status:", userRes.status);
    return c.redirect(`${appOrigin}/?authError=discord_profile_failed`, 302);
  }

  const discordUser = (await userRes.json()) as DiscordUserResponse;
  const rawHandle =
    (discordUser.global_name ?? discordUser.username)
      .replace(/[\x00-\x1f\x7f]/g, "")
      .trim()
      .slice(0, 20) || "Player";
  const avatarUrl = discordUser.avatar
    ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(discordUser.id) >> 22n) % 6n)}.png`;

  const existingGuestId = await getAuthenticatedPlayerId(c.req.raw, c.env).catch(() => null);
  const player = await upsertDiscordPlayer(
    c.env.DB,
    { id: discordUser.id, handle: rawHandle, avatarUrl },
    existingGuestId,
  );

  const sessionToken = await signSession(player.id, secret, SESSION_MAX_AGE);
  c.header(
    "set-cookie",
    serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
      maxAgeSeconds: SESSION_MAX_AGE,
      secure,
    }),
    { append: true },
  );
  return c.redirect(`${appOrigin}/?auth=ok`, 302);
});

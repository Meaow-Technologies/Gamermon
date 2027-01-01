/**
 * Web Crypto HMAC-SHA256 session & OAuth state helpers.
 * Zero Node dependencies — works identically in Cloudflare Workers and Bun.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const SESSION_COOKIE_NAME = "gm_session";
export const OAUTH_STATE_COOKIE_NAME = "gm_oauth_state";
const DEV_FALLBACK_SECRET = "gamermon-local-dev-secret-change-in-production";

export interface SessionPayload {
  pid: string;
  exp: number; // unix seconds
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** Resolves signing secret (never allows blank/placeholder secret silently when prod origin is HTTPS). */
export function resolveSessionSecret(configured: string | undefined, requestUrl: string): string {
  if (configured && configured.length >= 16 && !configured.startsWith("replace-with-")) {
    return configured;
  }
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(requestUrl);
  if (isLocal) {
    return DEV_FALLBACK_SECRET;
  }
  throw new Error("SESSION_SECRET must be configured with at least 16 characters in production.");
}

export function randomTokenHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signToken(payload: string, secret: string): Promise<string> {
  const encodedPayload = bytesToBase64Url(textEncoder.encode(payload));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, textEncoder.encode(encodedPayload));
  return `${encodedPayload}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

export async function verifyToken(token: string, secret: string): Promise<string | null> {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const encodedPayload = token.slice(0, dot);
  const encodedSig = token.slice(dot + 1);
  const sigBytes = base64UrlToBytes(encodedSig);
  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!sigBytes || !payloadBytes) return null;
  if (!timingSafeEqualStrings(bytesToBase64Url(sigBytes), encodedSig)) return null;

  const key = await importHmacKey(secret);
  const sigBuffer = sigBytes.buffer.slice(
    sigBytes.byteOffset,
    sigBytes.byteOffset + sigBytes.byteLength,
  ) as ArrayBuffer;
  const valid = await crypto.subtle.verify("HMAC", key, sigBuffer, textEncoder.encode(encodedPayload));
  if (!valid) return null;
  return textDecoder.decode(payloadBytes);
}

export async function signSession(playerId: string, secret: string, ttlSeconds = 60 * 60 * 24 * 30): Promise<string> {
  const payload: SessionPayload = {
    pid: playerId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  return signToken(JSON.stringify(payload), secret);
}

export async function verifySession(
  token: string,
  secret: string,
  nowUnixSeconds = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  const raw = await verifyToken(token, secret);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionPayload>;
    if (typeof parsed.pid !== "string" || parsed.pid.length < 4 || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= nowUnixSeconds) return null;
    return { pid: parsed.pid, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const ab = textEncoder.encode(a);
  const bb = textEncoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i]! ^ bb[i]!;
  return diff === 0;
}

export function parseCookies(header: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        // Ignore malformed percent-encoding instead of crashing requests with URIError
        result[key] = val;
      }
    }
  }
  return result;
}

export function serializeCookie(
  name: string,
  value: string,
  options: { maxAgeSeconds: number; secure: boolean; sameSite?: "Lax" | "Strict"; path?: string },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? "/"}`,
    `Max-Age=${options.maxAgeSeconds}`,
    `HttpOnly`,
    `SameSite=${options.sameSite ?? "Lax"}`,
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

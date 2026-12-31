import { describe, expect, it } from "vitest";
import {
  parseCookies,
  resolveSessionSecret,
  serializeCookie,
  signSession,
  signToken,
  timingSafeEqualStrings,
  verifySession,
  verifyToken,
} from "../src/auth/crypto.js";

describe("auth crypto helpers", () => {
  const secret = "unit-test-secret-with-plenty-of-entropy-1234";

  it("signs and verifies session cookies and rejects tampered or expired tokens", async () => {
    const token = await signSession("gst_abcdef123456", secret, 60);
    const verified = await verifySession(token, secret);
    expect(verified?.pid).toBe("gst_abcdef123456");

    // Tamper signature
    const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(await verifySession(tampered, secret)).toBeNull();

    // Wrong secret
    expect(await verifySession(token, "wrong-secret-00000000000000")).toBeNull();

    // Expired
    expect(await verifySession(token, secret, (verified?.exp ?? 0) + 10)).toBeNull();
  });

  it("signs and verifies OAuth CSRF state tokens safely", async () => {
    const signed = await signToken("nonce_12345", secret);
    expect(await verifyToken(signed, secret)).toBe("nonce_12345");
    expect(timingSafeEqualStrings("abc", "abc")).toBe(true);
    expect(timingSafeEqualStrings("abc", "abd")).toBe(false);
    expect(timingSafeEqualStrings("abc", "abcd")).toBe(false);
  });

  it("parses and serializes HttpOnly cookies cleanly", () => {
    const header = serializeCookie("gm_session", "a.b+c", {
      maxAgeSeconds: 3600,
      secure: true,
    });
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Secure");
    expect(parseCookies(header.split(";")[0]!)).toEqual({ gm_session: "a.b+c" });
  });

  it("refuses blank or placeholder secrets on non-local HTTPS origins", () => {
    expect(() => resolveSessionSecret(undefined, "https://gamermon.example.com/api/auth/me")).toThrow();
    expect(() =>
      resolveSessionSecret("replace-with-a-long-random-secret", "https://gamermon.example.com/"),
    ).toThrow();
    expect(resolveSessionSecret(undefined, "http://localhost:8787/api/auth/me").length).toBeGreaterThanOrEqual(
      16,
    );
  });
});

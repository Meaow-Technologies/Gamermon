import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  dismissRoomInvite,
  getFriendsOverview,
  removeFriendOrCancel,
  respondFriendRequest,
  searchPlayersByHandle,
  sendFriendRequest,
  sendRoomInvite,
} from "../src/friends/store.js";

function createFakeD1(sqlite: Database): D1Database {
  const wrap = (sql: string, params: unknown[] = []) => ({
    bind: (...next: unknown[]) => wrap(sql, next),
    all: async <T = unknown>() => {
      const results = sqlite.query(sql).all(...(params as any[])) as T[];
      return { results, success: true, meta: {} };
    },
    first: async <T = unknown>() => {
      return (sqlite.query(sql).get(...(params as any[])) as T | undefined) ?? null;
    },
    run: async () => {
      sqlite.query(sql).run(...(params as any[]));
      return { results: [], success: true, meta: {} };
    },
  });
  return {
    prepare: (sql: string) => wrap(sql),
    batch: async (stmts: Array<{ all: () => Promise<unknown> }>) =>
      Promise.all(stmts.map((s) => s.all())),
  } as unknown as D1Database;
}

test("friends SQLite store handles search, canonical requests, auto-accept, and room invites", async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0001_init.sql"), "utf8"));
  sqlite.exec(readFileSync(join(import.meta.dir, "../migrations/0002_friends.sql"), "utf8"));

  const db = createFakeD1(sqlite);
  const now = 1_700_000_000_000;

  sqlite.exec(`
    INSERT INTO players (id, handle, provider, discord_id, created_at_ms, updated_at_ms) VALUES
      ('dsc_alice', 'Alice', 'discord', '101', ${now}, ${now}),
      ('dsc_bob', 'Bobby', 'discord', '102', ${now}, ${now}),
      ('dsc_charlie', 'Charlie', 'discord', '103', ${now}, ${now}),
      ('gst_dan', 'DanGuest', 'guest', NULL, ${now}, ${now});
  `);

  const s1 = await searchPlayersByHandle(db, "dsc_alice", "bo");
  expect(s1.length).toBe(1);
  expect(s1[0]?.handle).toBe("Bobby");
  expect(s1[0]?.relation).toBe("none");

  const gFail = await sendFriendRequest(db, "dsc_alice", "gst_dan", now);
  expect(gFail.ok).toBe(false);

  const r1 = await sendFriendRequest(db, "dsc_alice", "dsc_bob", now);
  expect(r1).toEqual({ ok: true, status: "pending" });

  // Mirror request auto-accepts
  const r2 = await sendFriendRequest(db, "dsc_bob", "dsc_alice", now + 1000);
  expect(r2).toEqual({ ok: true, status: "accepted" });

  const inv = await sendRoomInvite(db, "dsc_alice", "dsc_bob", "AB12CD", now + 2000);
  expect(inv.ok).toBe(true);

  const invBad = await sendRoomInvite(db, "dsc_alice", "dsc_charlie", "AB12CD", now + 2000);
  expect(invBad.ok).toBe(false);

  const bobView = await getFriendsOverview(db, "dsc_bob", now + 3000);
  expect(bobView.friends.map((f) => f.id)).toEqual(["dsc_alice"]);
  expect(bobView.invites.map((i) => i.roomCode)).toEqual(["AB12CD"]);

  await dismissRoomInvite(db, "dsc_bob", bobView.invites[0]!.id);
  const bobAfterDismiss = await getFriendsOverview(db, "dsc_bob", now + 3000);
  expect(bobAfterDismiss.invites).toHaveLength(0);

  await sendFriendRequest(db, "dsc_charlie", "dsc_alice", now + 4000);
  const acc = await respondFriendRequest(db, "dsc_alice", "dsc_charlie", true, now + 5000);
  expect(acc.ok).toBe(true);
  await removeFriendOrCancel(db, "dsc_alice", "dsc_charlie");
  const aliceFinal = await getFriendsOverview(db, "dsc_alice", now + 6000);
  expect(aliceFinal.friends).toHaveLength(1);
});

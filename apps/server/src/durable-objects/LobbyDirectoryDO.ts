import { DurableObject } from "cloudflare:workers";
import { ChatMessageSchema, type ChatMessage, type RoomSummary, type ServerLobbyMessage } from "@gamermon/shared";
import type { Env } from "../index.js";

const MAX_CHAT_HISTORY = 60;
const STALE_ROOM_MS = 1000 * 60 * 60 * 6; // 6 hours

interface SocketMeta {
  userId: string;
  handle: string;
  lastChatAtMs: number;
}

/**
 * Global open-room directory and lobby chat using WebSocket Hibernation API.
 * Private and `/dev` sandbox rooms are never registered here.
 */
export class LobbyDirectoryDO extends DurableObject<Env> {
  private rooms: Map<string, RoomSummary> = new Map();
  private chat: ChatMessage[] = [];
  private loaded = false;

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    const savedRooms = await this.ctx.storage.get<Record<string, RoomSummary>>("rooms");
    if (savedRooms) {
      this.rooms = new Map(Object.entries(savedRooms));
    }
    const savedChat = await this.ctx.storage.get<ChatMessage[]>("chat");
    if (savedChat) {
      this.chat = savedChat.slice(-MAX_CHAT_HISTORY);
    }
    this.pruneStaleRooms();
    this.loaded = true;
  }

  private pruneStaleRooms(): boolean {
    const cutoff = Date.now() - STALE_ROOM_MS;
    let removed = false;
    for (const [code, summary] of this.rooms) {
      if (summary.status === "ended" || summary.createdAtMs < cutoff) {
        this.rooms.delete(code);
        removed = true;
      }
    }
    return removed;
  }

  private async persistRooms(): Promise<void> {
    await this.ctx.storage.put("rooms", Object.fromEntries(this.rooms));
  }

  private getSortedPublicRooms(): RoomSummary[] {
    this.pruneStaleRooms();
    return [...this.rooms.values()]
      .filter((r) => !r.isPrivate)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  private broadcast(payload: ServerLobbyMessage): void {
    const raw = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(raw);
      } catch {
        // Closed socket will be cleaned up automatically
      }
    }
  }

  private broadcastRooms(exclude?: WebSocket): void {
    const activeCount = this.ctx.getWebSockets().filter((ws) => ws !== exclude).length;
    // Omit full chat history on updates — connected clients already hold it (only initial connect sends chat).
    const raw = JSON.stringify({
      type: "rooms",
      rooms: this.getSortedPublicRooms(),
      onlineCount: activeCount,
    } satisfies ServerLobbyMessage);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      try {
        ws.send(raw);
      } catch {
        // Closed socket will be cleaned up automatically
      }
    }
  }

  override async fetch(request: Request): Promise<Response> {
    await this.ensureLoaded();
    const url = new URL(request.url);

    // WebSocket upgrade for live lobby updates & chat
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const userId = url.searchParams.get("uid") ?? `anon_${crypto.randomUUID().slice(0, 8)}`;
      const handle = (url.searchParams.get("handle") ?? "Visitor").slice(0, 20);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

      this.ctx.acceptWebSocket(server, [userId]);
      server.serializeAttachment({ userId, handle, lastChatAtMs: 0 } satisfies SocketMeta);
      server.send(
        JSON.stringify({
          type: "rooms",
          rooms: this.getSortedPublicRooms(),
          onlineCount: this.ctx.getWebSockets().length,
          chat: this.chat,
        } satisfies ServerLobbyMessage),
      );
      this.broadcastRooms(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    // Internal/API routes
    if (request.method === "GET" && url.pathname.endsWith("/rooms")) {
      return Response.json({
        rooms: this.getSortedPublicRooms(),
        onlineCount: this.ctx.getWebSockets().length,
      });
    }

    if (request.method === "POST" && url.pathname.endsWith("/upsert")) {
      const summary = (await request.json()) as RoomSummary;
      if (summary.isPrivate || summary.status === "ended") {
        if (this.rooms.delete(summary.code)) {
          await this.persistRooms();
          this.broadcastRooms();
        }
      } else {
        this.rooms.set(summary.code, summary);
        await this.persistRooms();
        this.broadcastRooms();
      }
      return Response.json({ ok: true });
    }

    if (request.method === "POST" && url.pathname.endsWith("/remove")) {
      const { code } = (await request.json()) as { code: string };
      if (this.rooms.delete(code)) {
        await this.persistRooms();
        this.broadcastRooms();
      }
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.ensureLoaded();
    if (typeof message !== "string" || message.length > 2048) return;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON payload." } satisfies ServerLobbyMessage));
      return;
    }

    if ((parsedJson as { type?: string })?.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", serverTimeMs: Date.now() } satisfies ServerLobbyMessage));
      return;
    }

    const chatParsed = ChatMessageSchema.safeParse(parsedJson);
    if (!chatParsed.success) {
      ws.send(JSON.stringify({ type: "error", message: "Invalid chat message." } satisfies ServerLobbyMessage));
      return;
    }

    const meta = (ws.deserializeAttachment() as SocketMeta | null) ?? {
      userId: "anon",
      handle: "Visitor",
      lastChatAtMs: 0,
    };
    const now = Date.now();
    // Simple 800ms chat rate limit per socket
    if (now - meta.lastChatAtMs < 800) {
      ws.send(JSON.stringify({ type: "error", message: "Slow down a bit before sending another message." } satisfies ServerLobbyMessage));
      return;
    }
    meta.lastChatAtMs = now;
    ws.serializeAttachment(meta);

    const chatMsg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: meta.userId,
      senderName: meta.handle,
      text: chatParsed.data.text,
      timestampMs: now,
    };
    this.chat = [...this.chat.slice(-(MAX_CHAT_HISTORY - 1)), chatMsg];
    await this.ctx.storage.put("chat", this.chat);
    this.broadcast({ type: "chat_message", message: chatMsg });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.ensureLoaded();
    this.broadcastRooms(ws);
  }
}

/**
 * Auto-reconnecting WebSocket client helper with server clock offset tracking.
 */

export interface ManagedSocketOptions<TServerMsg> {
  path: string;
  onMessage: (msg: TServerMsg) => void;
  onStatus?: (status: "connecting" | "open" | "closed") => void;
  /** Return false to suppress automatic reconnection (e.g. kicked/banned close codes). */
  onClose?: (event: CloseEvent) => boolean | void;
}

export class ManagedSocket<TServerMsg> {
  private ws: WebSocket | null = null;
  private closedByCaller = false;
  private retryMs = 600;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  public clockOffsetMs = 0;

  constructor(private readonly options: ManagedSocketOptions<TServerMsg>) {}

  connect(): void {
    if (typeof window === "undefined") return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }
    this.closedByCaller = false;
    this.options.onStatus?.("connecting");

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}${this.options.path}`;
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      this.retryMs = 600;
      this.options.onStatus?.("open");
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      try {
        const msg = JSON.parse(event.data) as TServerMsg & { serverTimeMs?: number };
        if (typeof msg.serverTimeMs === "number") {
          this.clockOffsetMs = msg.serverTimeMs - Date.now();
        }
        this.options.onMessage(msg);
      } catch {
        // Ignore malformed payloads
      }
    };

    socket.onclose = (event) => {
      this.stopHeartbeat();
      this.options.onStatus?.("closed");
      const shouldReconnect = this.options.onClose?.(event) !== false;
      if (!this.closedByCaller && shouldReconnect) {
        this.reconnectTimer = setTimeout(() => {
          this.retryMs = Math.min(8000, Math.round(this.retryMs * 1.6));
          this.connect();
        }, this.retryMs);
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  send(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.send({ type: "ping" });
    }, 25_000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  destroy(): void {
    this.closedByCaller = true;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }
  }
}

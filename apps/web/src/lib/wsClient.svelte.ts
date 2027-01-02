/**
 * Resilient auto-reconnecting WebSocket client with handshake timeout,
 * ping/pong silence watchdog, visibility/online wake-up, and server clock offset tracking.
 */

export interface ManagedSocketOptions<TServerMsg> {
  path: string;
  onMessage: (msg: TServerMsg) => void;
  onStatus?: (status: "connecting" | "open" | "closed") => void;
  /** Return false to suppress automatic reconnection (e.g. kicked/banned close codes). */
  onClose?: (event: CloseEvent) => boolean | void;
}

const CONNECT_TIMEOUT_MS = 6_000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const STALE_AFTER_MS = 50_000;
const MAX_RETRY_MS = 5_000;

export class ManagedSocket<TServerMsg> {
  private ws: WebSocket | null = null;
  private closedByCaller = false;
  private retryMs = 600;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastInboundAtMs = 0;
  private listenersAttached = false;
  public clockOffsetMs = 0;

  constructor(private readonly options: ManagedSocketOptions<TServerMsg>) {}

  private readonly handleOnline = (): void => {
    if (this.closedByCaller) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.retryMs = 600;
      this.connect();
    }
  };

  private readonly handleVisibility = (): void => {
    if (this.closedByCaller || typeof document === "undefined" || document.hidden) return;
    const stale = this.lastInboundAtMs > 0 && Date.now() - this.lastInboundAtMs > 15_000;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || stale) {
      this.retryMs = 600;
      this.connect();
    }
  };

  private attachBrowserListeners(): void {
    if (this.listenersAttached || typeof window === "undefined") return;
    window.addEventListener("online", this.handleOnline);
    document.addEventListener("visibilitychange", this.handleVisibility);
    this.listenersAttached = true;
  }

  private detachBrowserListeners(): void {
    if (!this.listenersAttached || typeof window === "undefined") return;
    window.removeEventListener("online", this.handleOnline);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.listenersAttached = false;
  }

  reconnectNow(): void {
    if (this.closedByCaller) return;
    this.retryMs = 600;
    this.connect();
  }

  connect(): void {
    if (typeof window === "undefined") return;
    this.attachBrowserListeners();
    this.clearTimers();
    this.teardownSocket();
    this.closedByCaller = false;
    this.options.onStatus?.("connecting");

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}${this.options.path}`;
    const socket = new WebSocket(url);
    this.ws = socket;

    // Abort hung CONNECTING handshakes (common during deploy rollovers / mobile carrier drops).
    this.connectTimer = setTimeout(() => {
      if (this.ws === socket && socket.readyState === WebSocket.CONNECTING) {
        this.teardownSocket();
        this.options.onStatus?.("closed");
        this.scheduleReconnect();
      }
    }, CONNECT_TIMEOUT_MS);

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.clearConnectTimer();
      this.retryMs = 600;
      this.lastInboundAtMs = Date.now();
      this.options.onStatus?.("open");
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket || typeof event.data !== "string") return;
      this.lastInboundAtMs = Date.now();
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
      if (this.ws !== socket) return;
      this.ws = null;
      this.clearTimers();
      this.options.onStatus?.("closed");
      const shouldReconnect = this.options.onClose?.(event) !== false;
      if (!this.closedByCaller && shouldReconnect) {
        this.scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // onclose (or connectTimer if handshake hangs) handles reconnect cleanly
    };
  }

  private scheduleReconnect(): void {
    if (this.closedByCaller || this.reconnectTimer) return;
    const jitter = Math.floor(Math.random() * 250);
    const delay = Math.min(MAX_RETRY_MS, this.retryMs) + jitter;
    this.retryMs = Math.min(MAX_RETRY_MS, Math.round(this.retryMs * 1.5));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedByCaller) this.connect();
    }, delay);
  }

  send(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (this.closedByCaller || !this.ws) return;
      // Detect half-open zombie connections that never received a pong or broadcast.
      if (this.lastInboundAtMs > 0 && Date.now() - this.lastInboundAtMs > STALE_AFTER_MS) {
        this.teardownSocket();
        this.options.onStatus?.("closed");
        this.scheduleReconnect();
        return;
      }
      this.send({ type: "ping" });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    this.clearConnectTimer();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private teardownSocket(): void {
    if (!this.ws) return;
    const prev = this.ws;
    this.ws = null;
    prev.onopen = null;
    prev.onmessage = null;
    prev.onclose = null;
    prev.onerror = null;
    try {
      prev.close();
    } catch {
      // Ignore already-closing socket
    }
  }

  destroy(): void {
    this.closedByCaller = true;
    this.detachBrowserListeners();
    this.clearTimers();
    this.teardownSocket();
  }
}

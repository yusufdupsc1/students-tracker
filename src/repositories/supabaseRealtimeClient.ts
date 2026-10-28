import { reportError } from "../lib/errorReporter";
import { normalizeServerRecord } from "./supabaseSyncGateway";

export type RealtimeTable =
  | "schools"
  | "students"
  | "attendance"
  | "fln_phases"
  | "mtr_records"
  | "profiles";

export interface RealtimeChangeEvent {
  readonly table: RealtimeTable;
  readonly eventType: "INSERT" | "UPDATE" | "DELETE";
  readonly record?: Record<string, unknown> | undefined;
  readonly oldRecord?: Record<string, unknown> | undefined;
}

export interface SupabaseRealtimeConfig {
  readonly baseUrl: string;
  readonly anonKey: string;
  readonly schoolId: string;
  readonly getAccessToken: () =>
    Promise<string | undefined> | string | undefined;
  readonly onChange: (event: RealtimeChangeEvent) => void;
  readonly onStatusChange?: ((connected: boolean) => void) | undefined;
  readonly webSocketCtor?: typeof WebSocket | undefined;
  readonly heartbeatMs?: number | undefined;
  readonly maxReconnectDelayMs?: number | undefined;
}

interface PhoenixMessage {
  topic?: string;
  event?: string;
  payload?: Record<string, unknown>;
  ref?: string | null;
}

const VALID_TABLES = new Set<string>([
  "schools",
  "students",
  "attendance",
  "fln_phases",
  "mtr_records",
  "profiles",
]);

function toRealtimeWsUrl(baseUrl: string, anonKey: string): string {
  const wsBase = baseUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/^https:\/\//i, "wss://")
    .replace(/^http:\/\//i, "ws://");
  return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;
}

export function parsePostgresChangeMessage(
  msg: PhoenixMessage,
): RealtimeChangeEvent | null {
  if (msg.event !== "postgres_changes" || !msg.payload) return null;
  const data = msg.payload.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== "object") return null;

  const table = typeof data.table === "string" ? data.table : "";
  if (!VALID_TABLES.has(table)) return null;

  const rawType = typeof data.type === "string" ? data.type.toUpperCase() : "";
  if (rawType !== "INSERT" && rawType !== "UPDATE" && rawType !== "DELETE") {
    return null;
  }

  const rawRecord =
    data.record && typeof data.record === "object"
      ? (data.record as Record<string, unknown>)
      : undefined;
  const rawOld =
    data.old_record && typeof data.old_record === "object"
      ? (data.old_record as Record<string, unknown>)
      : undefined;

  return {
    table: table as RealtimeTable,
    eventType: rawType,
    record: normalizeServerRecord(rawRecord),
    oldRecord: normalizeServerRecord(rawOld),
  };
}

/**
 * Parses a Supabase Realtime Broadcast `sync_ping` frame sent immediately after
 * a device commits a mutation to Postgres (<50ms cross-device delivery).
 */
export function parseBroadcastSyncMessage(
  msg: PhoenixMessage,
): RealtimeChangeEvent | null {
  if (msg.event !== "broadcast" || !msg.payload) return null;
  if (msg.payload.event !== "sync_ping") return null;
  const inner = msg.payload.payload as Record<string, unknown> | undefined;
  if (!inner || typeof inner !== "object") return null;

  const table = typeof inner.table === "string" ? inner.table : "";
  if (!VALID_TABLES.has(table)) return null;

  const rawType =
    typeof inner.eventType === "string" ? inner.eventType.toUpperCase() : "";
  if (rawType !== "INSERT" && rawType !== "UPDATE" && rawType !== "DELETE") {
    return null;
  }

  const rawRecord =
    inner.record && typeof inner.record === "object"
      ? (inner.record as Record<string, unknown>)
      : undefined;
  const rawOld =
    inner.oldRecord && typeof inner.oldRecord === "object"
      ? (inner.oldRecord as Record<string, unknown>)
      : undefined;

  return {
    table: table as RealtimeTable,
    eventType: rawType,
    record: normalizeServerRecord(rawRecord),
    oldRecord: normalizeServerRecord(rawOld),
  };
}

/**
 * Lightweight, zero-dependency WebSocket client for Supabase Realtime (Postgres Changes).
 * Streams cross-device INSERT/UPDATE/DELETE events in real time using the authenticated JWT
 * so Postgres RLS policies remain strictly enforced.
 */
export function createSupabaseRealtimeClient(config: SupabaseRealtimeConfig) {
  const WsCtor =
    config.webSocketCtor ??
    (typeof WebSocket !== "undefined" ? WebSocket : undefined);
  const heartbeatMs = Math.max(5_000, config.heartbeatMs ?? 25_000);
  const maxReconnectDelayMs = Math.max(
    1_000,
    config.maxReconnectDelayMs ?? 30_000,
  );
  const topic = `realtime:public:${config.schoolId}`;

  let socket: WebSocket | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let connected = false;
  let refCounter = 1;
  let reconnectAttempt = 0;

  function nextRef(): string {
    refCounter += 1;
    return String(refCounter);
  }

  function setConnected(next: boolean): void {
    if (connected === next) return;
    connected = next;
    config.onStatusChange?.(next);
  }

  function clearTimers(): void {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function sendJson(msg: PhoenixMessage): void {
    if (!socket || socket.readyState !== 1) return;
    try {
      socket.send(JSON.stringify(msg));
    } catch (err) {
      reportError(err, "supabaseRealtime.send");
    }
  }

  const isOnlineNow = () =>
    typeof navigator === "undefined" || navigator.onLine !== false;
  const isTabVisible = () =>
    typeof document === "undefined" || !document.hidden;

  function scheduleReconnect(): void {
    if (stopped || reconnectTimer !== null) return;
    if (!isOnlineNow()) return;
    const delay = Math.min(
      maxReconnectDelayMs,
      1_000 * Math.pow(2, Math.min(reconnectAttempt, 5)),
    );
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delay);
  }

  async function connect(): Promise<void> {
    if (stopped || !WsCtor) return;
    if (!isOnlineNow() || !isTabVisible()) return;
    if (socket && (socket.readyState === 0 || socket.readyState === 1)) return;

    const token = await config.getAccessToken();
    if (!token || stopped) return;

    try {
      const wsUrl = toRealtimeWsUrl(config.baseUrl, config.anonKey);
      const ws = new WsCtor(wsUrl);
      socket = ws;
      let broadcastOnlyFallbackSent = false;

      ws.onopen = () => {
        if (stopped || socket !== ws) {
          ws.close();
          return;
        }
        reconnectAttempt = 0;
        const schoolFilter = `school_id=eq.${config.schoolId}`;
        sendJson({
          topic,
          event: "phx_join",
          payload: {
            config: {
              broadcast: { self: false, ack: false },
              presence: { key: "" },
              postgres_changes: [
                {
                  event: "*",
                  schema: "public",
                  table: "students",
                  filter: schoolFilter,
                },
                {
                  event: "*",
                  schema: "public",
                  table: "attendance",
                  filter: schoolFilter,
                },
                {
                  event: "*",
                  schema: "public",
                  table: "fln_phases",
                  filter: schoolFilter,
                },
                {
                  event: "*",
                  schema: "public",
                  table: "mtr_records",
                  filter: schoolFilter,
                },
                {
                  event: "*",
                  schema: "public",
                  table: "schools",
                  filter: `id=eq.${config.schoolId}`,
                },
                {
                  event: "*",
                  schema: "public",
                  table: "profiles",
                  filter: schoolFilter,
                },
              ],
            },
            access_token: token,
          },
          ref: nextRef(),
        });

        clearTimers();
        heartbeatTimer = setInterval(() => {
          sendJson({
            topic: "phoenix",
            event: "heartbeat",
            payload: {},
            ref: nextRef(),
          });
        }, heartbeatMs);
      };

      ws.onmessage = (ev) => {
        if (stopped || typeof ev.data !== "string") return;
        try {
          const msg = JSON.parse(ev.data) as PhoenixMessage;
          if (msg.event === "phx_reply" && msg.topic === topic) {
            if (msg.payload?.status === "ok") {
              setConnected(true);
              return;
            }
            if (msg.payload?.status === "error" && !broadcastOnlyFallbackSent) {
              broadcastOnlyFallbackSent = true;
              sendJson({
                topic,
                event: "phx_join",
                payload: {
                  config: {
                    broadcast: { self: false, ack: false },
                    presence: { key: "" },
                  },
                  access_token: token,
                },
                ref: nextRef(),
              });
              return;
            }
          }
          const change =
            parsePostgresChangeMessage(msg) ?? parseBroadcastSyncMessage(msg);
          if (change) {
            config.onChange(change);
          }
        } catch (err) {
          reportError(err, "supabaseRealtime.onmessage");
        }
      };

      ws.onerror = () => {
        setConnected(false);
      };

      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
        }
        setConnected(false);
        clearTimers();
        scheduleReconnect();
      };
    } catch (err) {
      reportError(err, "supabaseRealtime.connect");
      setConnected(false);
      scheduleReconnect();
    }
  }

  async function refreshToken(): Promise<void> {
    if (stopped) return;
    const token = await config.getAccessToken();
    if (!token) return;
    if (socket && socket.readyState === 1) {
      sendJson({
        topic,
        event: "access_token",
        payload: { access_token: token },
        ref: nextRef(),
      });
    } else {
      void connect();
    }
  }

  function disconnect(): void {
    stopped = true;
    clearTimers();
    setConnected(false);
    if (socket) {
      try {
        socket.close();
      } catch {
        // ignore close errors during teardown
      }
      socket = null;
    }
  }

  function reconnectNow(): void {
    if (stopped) return;
    reconnectAttempt = 0;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    void connect();
  }

  function sendBroadcast(event: RealtimeChangeEvent): void {
    if (stopped || !socket || socket.readyState !== 1) return;
    sendJson({
      topic,
      event: "broadcast",
      payload: {
        type: "broadcast",
        event: "sync_ping",
        payload: event,
      },
      ref: nextRef(),
    });
  }

  return {
    connect,
    disconnect,
    refreshToken,
    reconnectNow,
    sendBroadcast,
    isConnected: () => connected,
  };
}

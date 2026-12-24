import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseRealtimeClient,
  parsePostgresChangeMessage,
  type RealtimeChangeEvent,
} from "./supabaseRealtimeClient";

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  readonly url: string;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.onclose?.({} as CloseEvent);
  }

  emitOpen() {
    this.readyState = 1;
    this.onopen?.({} as Event);
  }

  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }
}

describe("supabaseRealtimeClient", () => {
  it("parses postgres_changes INSERT/UPDATE/DELETE and normalizes snake_case columns", () => {
    const parsed = parsePostgresChangeMessage({
      event: "postgres_changes",
      payload: {
        data: {
          table: "attendance",
          type: "INSERT",
          record: {
            id: "att-1",
            school_id: "school",
            student_id: "stu-1",
            class_id: 3,
            date: "2026-12-25",
            status: "present",
            version: 1,
          },
        },
      },
    });
    expect(parsed).toEqual({
      table: "attendance",
      eventType: "INSERT",
      record: {
        id: "att-1",
        schoolId: "school",
        studentId: "stu-1",
        classId: 3,
        date: "2026-12-25",
        status: "present",
        version: 1,
      },
      oldRecord: undefined,
    });
  });

  it("ignores unknown tables and non-postgres_changes events", () => {
    expect(
      parsePostgresChangeMessage({
        event: "phx_reply",
        payload: { status: "ok" },
      }),
    ).toBeNull();
    expect(
      parsePostgresChangeMessage({
        event: "postgres_changes",
        payload: { data: { table: "unknown_table", type: "INSERT" } },
      }),
    ).toBeNull();
  });

  it("joins realtime channel with JWT, tracks status, streams changes, and disconnects cleanly", async () => {
    MockWebSocket.instances = [];
    const changes: RealtimeChangeEvent[] = [];
    const statuses: boolean[] = [];

    const client = createSupabaseRealtimeClient({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      schoolId: "school",
      getAccessToken: () => "jwt-token-123",
      onChange: (ev) => changes.push(ev),
      onStatusChange: (s) => statuses.push(s),
      webSocketCtor: MockWebSocket as unknown as typeof WebSocket,
    });

    await client.connect();
    expect(MockWebSocket.instances).toHaveLength(1);
    const ws = MockWebSocket.instances[0]!;
    expect(ws.url).toBe(
      "wss://example.supabase.co/realtime/v1/websocket?apikey=anon-key&vsn=1.0.0",
    );

    ws.emitOpen();
    expect(ws.sent).toHaveLength(1);
    const joinMsg = JSON.parse(ws.sent[0]!) as {
      topic: string;
      event: string;
      payload: { access_token: string };
    };
    expect(joinMsg.topic).toBe("realtime:public:school");
    expect(joinMsg.event).toBe("phx_join");
    expect(joinMsg.payload.access_token).toBe("jwt-token-123");

    ws.emitMessage({
      topic: "realtime:public:school",
      event: "phx_reply",
      payload: { status: "ok" },
    });
    expect(client.isConnected()).toBe(true);
    expect(statuses).toEqual([true]);

    ws.emitMessage({
      topic: "realtime:public:school",
      event: "postgres_changes",
      payload: {
        data: {
          table: "students",
          type: "UPDATE",
          record: { id: "s1", school_id: "school", class_id: 1, name: "A" },
        },
      },
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]?.table).toBe("students");
    expect(changes[0]?.record?.classId).toBe(1);

    await client.refreshToken();
    const tokenMsg = JSON.parse(ws.sent[1]!) as { event: string };
    expect(tokenMsg.event).toBe("access_token");

    const closeSpy = vi.spyOn(ws, "close");
    client.disconnect();
    expect(closeSpy).toHaveBeenCalled();
    expect(client.isConnected()).toBe(false);
  });
});

import { describe, it, expect, vi } from "vitest";
import { createSupabaseHttpTransport } from "./supabaseSyncGateway";
import type { SyncOutboxRecord } from "../domain/sync";

function makeDeleteItem(
  entity: "fln" | "attendance" | "mtr" | "student",
  entityId: string,
  opId: string,
): SyncOutboxRecord {
  return {
    opId,
    schoolId: "school",
    actorId: "admin-1",
    entity,
    entityId,
    classId: 5,
    operation: "delete",
    payload: { id: entityId, schoolId: "school" },
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: "2026-12-28T16:00:00.000Z",
    updatedAt: "2026-12-28T16:00:00.000Z",
  };
}

describe("supabaseSyncGateway direct delete routing for fln, attendance, and mtr", () => {
  it("routes single push delete for fln/attendance/mtr to PostgREST DELETE instead of apply_sync_mutation", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
        });
        return new Response(null, { status: 204 });
      },
    );

    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      getAccessToken: async () => "jwt-token",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await transport.push(
      makeDeleteItem(
        "fln",
        "5_9_midline_bangla",
        "01950000-0000-7000-8000-000000000001",
      ),
      { signal: new AbortController().signal },
    );

    expect(res.applied).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe("DELETE");
    expect(calls[0]?.url).toBe(
      "https://example.supabase.co/rest/v1/fln_phases?school_id=eq.school&id=eq.5_9_midline_bangla",
    );
  });

  it("splits direct deletes out of pushBatch while keeping student deletes on apply_sync_batch", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        calls.push({ url, method });
        if (url.includes("/rpc/apply_sync_batch")) {
          return new Response(
            JSON.stringify([
              {
                opId: "01950000-0000-7000-8000-000000000002",
                ok: true,
                result: { id: "5_1", version: 2, deleted_at: "2026-12-28" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(null, { status: 204 });
      },
    );

    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      getAccessToken: async () => "jwt-token",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const studentUpsert: SyncOutboxRecord = {
      ...makeDeleteItem(
        "student",
        "5_1",
        "01950000-0000-7000-8000-000000000002",
      ),
      operation: "upsert",
      payload: {
        id: "5_1",
        schoolId: "school",
        classId: 5,
        roll: 1,
        name: "আরিফ",
      },
    };
    const items = [
      makeDeleteItem(
        "fln",
        "5_9_midline_bangla",
        "01950000-0000-7000-8000-000000000001",
      ),
      studentUpsert,
      makeDeleteItem("student", "5_2", "01950000-0000-7000-8000-000000000004"),
      makeDeleteItem(
        "mtr",
        "5_9_baseline",
        "01950000-0000-7000-8000-000000000003",
      ),
    ];

    const results = await transport.pushBatch!(items, {
      signal: new AbortController().signal,
    });

    expect(results).toHaveLength(4);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(
      calls.some((c) => c.method === "DELETE" && c.url.includes("/fln_phases")),
    ).toBe(true);
    expect(
      calls.some((c) => c.method === "DELETE" && c.url.includes("/students")),
    ).toBe(true);
    expect(
      calls.some(
        (c) => c.method === "DELETE" && c.url.includes("/mtr_records"),
      ),
    ).toBe(true);
    expect(
      calls.some(
        (c) => c.method === "POST" && c.url.includes("/rpc/apply_sync_batch"),
      ),
    ).toBe(true);
  });
});

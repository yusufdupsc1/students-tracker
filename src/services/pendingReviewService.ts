import type { Actor, Role } from "../auth/policy";
import { db } from "../db/schema";
import type { SyncEntity, SyncOutboxRecord } from "../domain";
import { summarizeOutboxItem } from "../lib/adminSyncReview";
import {
  getSupabaseAuthConfig,
  getValidCloudAccessToken,
} from "../lib/supabaseAuth";

export interface CloudPendingSubmission {
  readonly id: string;
  readonly op_id: string;
  readonly school_id: string;
  readonly school_name: string;
  readonly submitted_by: string;
  readonly submitted_by_name: string;
  readonly submitted_by_email: string;
  readonly submitted_by_role: Role | string;
  readonly entity: SyncEntity;
  readonly entity_id: string;
  readonly class_id: number | null;
  readonly operation: "upsert" | "delete";
  readonly base_version: number | null;
  readonly payload: Record<string, unknown>;
  readonly summary: string;
  readonly status: "pending" | "approved" | "rejected";
  readonly reviewed_by: string | null;
  readonly reviewed_at: string | null;
  readonly review_note: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface PendingApproveResult {
  readonly approved: number;
  readonly failed: ReadonlyArray<{ id: string; error: string }>;
}

async function callReviewRpc<T>(
  rpcName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) {
    throw new Error("Supabase কনফিগার করা নেই");
  }
  const token = await getValidCloudAccessToken();
  if (!token) {
    throw new Error("ক্লাউড সেশন সক্রিয় নেই — অনুগ্রহ করে পুনরায় লগইন করুন।");
  }
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${rpcName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed.message) msg = parsed.message;
    } catch {
      if (text) msg = text.slice(0, 200);
    }
    throw new Error(msg);
  }
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * Automatically uploads a Head Teacher / Assistant Teacher's local pending
 * outbox mutations to the Supabase `school_pending_submissions` staging queue
 * so the School Admin can inspect and approve them from any device.
 */
export async function submitLocalOutboxForAdminReview(
  actor: Actor,
): Promise<{ submitted: number }> {
  if (actor.role !== "head_teacher" && actor.role !== "teacher") {
    return { submitted: 0 };
  }
  const cfg = getSupabaseAuthConfig();
  if (!cfg || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { submitted: 0 };
  }
  const token = await getValidCloudAccessToken();
  if (!token) {
    return { submitted: 0 };
  }

  const schoolId = actor.scope.schoolId;
  if (!schoolId || schoolId === "__central__") {
    return { submitted: 0 };
  }

  const pendingItems: SyncOutboxRecord[] = await db.syncOutbox
    .where("schoolId")
    .equals(schoolId)
    .filter(
      (item) =>
        (item.status === "pending" || item.status === "failed") &&
        item.entity !== "user",
    )
    .limit(100)
    .toArray();

  if (pendingItems.length === 0) {
    return { submitted: 0 };
  }

  const classes = await db.classes.where("schoolId").equals(schoolId).toArray();
  const classMap = new Map<number, string>(classes.map((c) => [c.id, c.name]));

  const batch = pendingItems.map((item) => ({
    opId: item.opId,
    entity: item.entity,
    entityId: item.entityId,
    classId: item.classId ?? null,
    operation: item.operation,
    baseVersion: item.baseVersion ?? null,
    payload: item.payload,
    summary: summarizeOutboxItem(item, classMap),
  }));

  const result = await callReviewRpc<{ submitted?: number }>(
    "submit_pending_review_batch",
    { p_items: batch },
  );

  const submittedCount = Number(result?.submitted ?? 0);
  if (submittedCount > 0) {
    await db.syncOutbox.bulkDelete(pendingItems.map((i) => i.opId));
  }
  return { submitted: submittedCount };
}

export async function listCloudPendingSubmissions(
  schoolId?: string | null,
  status: "pending" | "approved" | "rejected" | "all" = "pending",
): Promise<CloudPendingSubmission[]> {
  const rows = await callReviewRpc<CloudPendingSubmission[]>(
    "list_pending_submissions",
    {
      p_school_id: schoolId ?? null,
      p_status: status,
    },
  );
  return Array.isArray(rows) ? rows : [];
}

export async function approveCloudPendingSubmissions(
  submissionIds: readonly string[],
): Promise<PendingApproveResult> {
  if (submissionIds.length === 0) {
    return { approved: 0, failed: [] };
  }
  const res = await callReviewRpc<PendingApproveResult>(
    "approve_pending_submissions",
    { p_submission_ids: [...submissionIds] },
  );
  return {
    approved: Number(res?.approved ?? 0),
    failed: Array.isArray(res?.failed) ? res.failed : [],
  };
}

export async function rejectCloudPendingSubmissions(
  submissionIds: readonly string[],
  note = "",
): Promise<{ rejected: number }> {
  if (submissionIds.length === 0) {
    return { rejected: 0 };
  }
  const res = await callReviewRpc<{ rejected?: number }>(
    "reject_pending_submissions",
    {
      p_submission_ids: [...submissionIds],
      p_note: note,
    },
  );
  return { rejected: Number(res?.rejected ?? 0) };
}

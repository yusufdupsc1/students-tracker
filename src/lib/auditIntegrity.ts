/**
 * Tamper-evident cryptographic hash chaining (SHA-256) for security audit logs.
 *
 * Each audit entry is sealed with:
 *   entryHash = SHA-256(prevHash | schoolId | actorId | action | entity | entityId | timestamp | canonicalPayload)
 *
 * Any silent deletion, reordering, or field mutation breaks the chain and is
 * deterministically detected by `verifyAuditChain()`.
 */

export const GENESIS_AUDIT_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export interface AuditableRecord {
  readonly id?: string | number | undefined;
  readonly schoolId: string;
  readonly actorId: string;
  readonly action: string;
  readonly entity?: string | undefined;
  readonly entityId?: string | undefined;
  readonly timestamp: string;
  readonly details?: unknown;
}

export interface SealedAuditRecord<
  T extends AuditableRecord = AuditableRecord,
> {
  readonly record: T;
  readonly prevHash: string;
  readonly entryHash: string;
}

export interface AuditChainVerificationResult {
  readonly valid: boolean;
  readonly checkedCount: number;
  readonly brokenIndex: number | null;
  readonly reason: string | null;
}

/** Deterministic key-sorted canonical JSON stringifier for cryptographic hashing. */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (val === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${canonicalJsonStringify(val)}`);
  }
  return `{${parts.join(",")}}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeAuditEntryHash(
  record: AuditableRecord,
  prevHash: string = GENESIS_AUDIT_HASH,
): Promise<string> {
  const canonicalPayload = canonicalJsonStringify({
    prevHash,
    schoolId: record.schoolId,
    actorId: record.actorId,
    action: record.action,
    entity: record.entity ?? "",
    entityId: record.entityId ?? "",
    timestamp: record.timestamp,
    details: record.details ?? null,
  });
  return sha256Hex(canonicalPayload);
}

/** Seals an ordered list of audit records into a verifiable SHA-256 hash chain. */
export async function sealAuditChain<T extends AuditableRecord>(
  records: readonly T[],
  initialPrevHash: string = GENESIS_AUDIT_HASH,
): Promise<SealedAuditRecord<T>[]> {
  const sealed: SealedAuditRecord<T>[] = [];
  let prevHash = initialPrevHash;
  for (const record of records) {
    const entryHash = await computeAuditEntryHash(record, prevHash);
    sealed.push({ record, prevHash, entryHash });
    prevHash = entryHash;
  }
  return sealed;
}

/** Verifies integrity of a sealed audit chain (detects deletion, reorder, or mutation). */
export async function verifyAuditChain<T extends AuditableRecord>(
  chain: readonly SealedAuditRecord<T>[],
  expectedGenesisHash: string = GENESIS_AUDIT_HASH,
): Promise<AuditChainVerificationResult> {
  let expectedPrev = expectedGenesisHash;
  for (let i = 0; i < chain.length; i += 1) {
    const node = chain[i];
    if (!node) continue;
    if (node.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i,
        brokenIndex: i,
        reason: `Chain linkage broken at index ${i} (prevHash mismatch)`,
      };
    }
    const recomputed = await computeAuditEntryHash(node.record, node.prevHash);
    if (recomputed !== node.entryHash) {
      return {
        valid: false,
        checkedCount: i,
        brokenIndex: i,
        reason: `Tampered payload detected at index ${i} (entryHash mismatch)`,
      };
    }
    expectedPrev = node.entryHash;
  }
  return {
    valid: true,
    checkedCount: chain.length,
    brokenIndex: null,
    reason: null,
  };
}

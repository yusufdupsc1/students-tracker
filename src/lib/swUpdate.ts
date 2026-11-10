/**
 * Bridge between the service-worker registration (main.tsx, outside React)
 * and the SwUpdatePrompt organism (inside the React tree).
 *
 * Flow: PWA registerSW detects a waiting SW -> onNeedRefresh -> dispatch
 * SW_NEED_REFRESH_EVENT with an `update` callback -> SwUpdatePrompt shows
 * a Bengali prompt (deferred while unsaved-work guards are active) ->
 * user confirms -> update() sends SKIP_WAITING, sets a short-lived
 * "just updated" flag, and reloads -> after reload, SwUpdatePrompt shows
 * an auto-dismissing "অ্যাপ সফলভাবে আপডেট হয়েছে" confirmation.
 */
export const SW_NEED_REFRESH_EVENT = "students-tracker:sw-need-refresh";

/** Default snooze window after user dismisses the prompt (30 minutes). */
export const SW_UPDATE_SNOOZE_MS = 30 * 60 * 1000;

/** Maximum age for the post-reload "update complete" confirmation flag (2 minutes). */
export const SW_JUST_UPDATED_TTL_MS = 2 * 60 * 1000;

const SNOOZE_STORAGE_KEY = "bdgps-sw-update-snooze-until";
const JUST_UPDATED_STORAGE_KEY = "bdgps-sw-just-updated-at";

export interface SwNeedRefreshDetail {
  readonly update: () => void;
}

let pendingUpdate: (() => void) | null = null;
let snoozedUntilMs = 0;
let justUpdatedAtMs = 0;

function readStoredNumber(key: string): number {
  try {
    if (typeof sessionStorage === "undefined") return 0;
    const raw = sessionStorage.getItem(key);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredNumber(key: string, value: number): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (value <= 0) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, String(value));
    }
  } catch {
    // Ignore storage restrictions in private/incognito browsing.
  }
}

export function isSwUpdateSnoozed(now: number = Date.now()): boolean {
  const effectiveUntil = Math.max(
    snoozedUntilMs,
    readStoredNumber(SNOOZE_STORAGE_KEY),
  );
  return effectiveUntil > now;
}

export function snoozeSwUpdate(
  durationMs: number = SW_UPDATE_SNOOZE_MS,
  now: number = Date.now(),
): void {
  const until = now + Math.max(0, durationMs);
  snoozedUntilMs = until;
  writeStoredNumber(SNOOZE_STORAGE_KEY, until);
}

/** Records that an app update reload was just initiated by the user. */
export function markSwJustUpdated(now: number = Date.now()): void {
  justUpdatedAtMs = now;
  writeStoredNumber(JUST_UPDATED_STORAGE_KEY, now);
}

/**
 * Consumes the post-reload "update complete" flag once.
 * Returns true if the user triggered an update within SW_JUST_UPDATED_TTL_MS.
 */
export function consumeSwJustUpdated(now: number = Date.now()): boolean {
  const recordedAt = Math.max(
    justUpdatedAtMs,
    readStoredNumber(JUST_UPDATED_STORAGE_KEY),
  );
  justUpdatedAtMs = 0;
  writeStoredNumber(JUST_UPDATED_STORAGE_KEY, 0);
  if (recordedAt <= 0) return false;
  const age = now - recordedAt;
  return age >= 0 && age <= SW_JUST_UPDATED_TTL_MS;
}

export function getPendingSwUpdate(): (() => void) | null {
  return pendingUpdate;
}

export function clearPendingSwUpdate(): void {
  pendingUpdate = null;
}

export function resetSwUpdateStateForTests(): void {
  pendingUpdate = null;
  snoozedUntilMs = 0;
  justUpdatedAtMs = 0;
  writeStoredNumber(SNOOZE_STORAGE_KEY, 0);
  writeStoredNumber(JUST_UPDATED_STORAGE_KEY, 0);
}

export function notifySwNeedRefresh(update: () => void): void {
  pendingUpdate = update;
  if (typeof window === "undefined") return;
  const detail: SwNeedRefreshDetail = { update };
  window.dispatchEvent(
    new CustomEvent<SwNeedRefreshDetail>(SW_NEED_REFRESH_EVENT, { detail }),
  );
}

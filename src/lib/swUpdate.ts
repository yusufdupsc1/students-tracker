/**
 * Bridge between the service-worker registration (main.tsx, outside React)
 * and the SwUpdatePrompt organism (inside the React tree).
 *
 * Flow: PWA registerSW detects a waiting SW -> onNeedRefresh -> dispatch
 * SW_NEED_REFRESH_EVENT with an `update` callback -> SwUpdatePrompt shows
 * a Bengali prompt (deferred while unsaved-work guards are active) ->
 * user confirms -> update() sends SKIP_WAITING and reloads.
 *
 * Enhancements (v2.75):
 * - Buffers any pending update callback in module state so an early
 *   `onNeedRefresh` fired during the App boot spinner is never lost.
 * - Tracks a session snooze window when the user taps "পরে", preventing
 *   repeated nags on every visibilitychange / tab switch.
 */
export const SW_NEED_REFRESH_EVENT = "students-tracker:sw-need-refresh";

/** Default snooze window after user dismisses the prompt (30 minutes). */
export const SW_UPDATE_SNOOZE_MS = 30 * 60 * 1000;

const SNOOZE_STORAGE_KEY = "bdgps-sw-update-snooze-until";

export interface SwNeedRefreshDetail {
  readonly update: () => void;
}

let pendingUpdate: (() => void) | null = null;
let snoozedUntilMs = 0;

function readStoredSnoozeUntil(): number {
  try {
    if (typeof sessionStorage === "undefined") return 0;
    const raw = sessionStorage.getItem(SNOOZE_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredSnoozeUntil(timestampMs: number): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (timestampMs <= 0) {
      sessionStorage.removeItem(SNOOZE_STORAGE_KEY);
    } else {
      sessionStorage.setItem(SNOOZE_STORAGE_KEY, String(timestampMs));
    }
  } catch {
    // Ignore storage restrictions in private/incognito browsing.
  }
}

export function isSwUpdateSnoozed(now: number = Date.now()): boolean {
  const effectiveUntil = Math.max(snoozedUntilMs, readStoredSnoozeUntil());
  return effectiveUntil > now;
}

export function snoozeSwUpdate(
  durationMs: number = SW_UPDATE_SNOOZE_MS,
  now: number = Date.now(),
): void {
  const until = now + Math.max(0, durationMs);
  snoozedUntilMs = until;
  writeStoredSnoozeUntil(until);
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
  writeStoredSnoozeUntil(0);
}

export function notifySwNeedRefresh(update: () => void): void {
  pendingUpdate = update;
  if (typeof window === "undefined") return;
  const detail: SwNeedRefreshDetail = { update };
  window.dispatchEvent(
    new CustomEvent<SwNeedRefreshDetail>(SW_NEED_REFRESH_EVENT, { detail }),
  );
}

/**
 * Bridge between the service-worker registration (main.tsx, outside React)
 * and the SwUpdatePrompt organism (inside the React tree).
 *
 * Flow: PWA registerSW detects a waiting SW -> onNeedRefresh -> dispatch
 * SW_NEED_REFRESH_EVENT with an `update` callback -> SwUpdatePrompt shows
 * a Bengali prompt (deferred while unsaved-work guards are active) ->
 * user confirms -> update() sends SKIP_WAITING and reloads.
 */
export const SW_NEED_REFRESH_EVENT = "students-tracker:sw-need-refresh";

export interface SwNeedRefreshDetail {
  readonly update: () => void;
}

export function notifySwNeedRefresh(update: () => void): void {
  const detail: SwNeedRefreshDetail = { update };
  window.dispatchEvent(
    new CustomEvent<SwNeedRefreshDetail>(SW_NEED_REFRESH_EVENT, { detail }),
  );
}

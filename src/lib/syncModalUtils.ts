/**
 * Formats an arbitrary stored conflict value for human-readable diff rendering.
 */
export function formatConflictValue(value: unknown): string | number {
  if (typeof value === "number" || typeof value === "string") return value;
  if (value === null || value === undefined) return "—";
  return JSON.stringify(value);
}

/**
 * Triggers a client-side JSON file download in browser environments.
 */
export function triggerJsonDownload(filename: string, content: string): void {
  if (typeof URL === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PageLoaderProps {
  readonly text?: string | undefined;
}

/**
 * Accessible loading spinner atom backed by border and accent tokens.
 */
export default function PageLoader({ text }: PageLoaderProps) {
  return (
    <div
      className="min-h-[60vh] flex flex-col items-center justify-center py-16"
      role="status"
      aria-label={text || "লোড হচ্ছে"}
    >
      <div className="h-10 w-10 rounded-full border-4 border-bd-green-200 border-t-bd-green-700 animate-spin" />
      {text && (
        <p className="mt-3 text-body-sm text-text-secondary font-medium font-body leading-relaxed">
          {text}
        </p>
      )}
      <span className="sr-only">লোড হচ্ছে…</span>
    </div>
  );
}

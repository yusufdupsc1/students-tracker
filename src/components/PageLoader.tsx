export default function PageLoader({ text }: { text?: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center py-16"
      role="status"
      aria-label={text || "লোড হচ্ছে"}
    >
      <div className="h-10 w-10 rounded-full border-4 border-bd-green-200 border-t-bd-green-700 animate-spin" />
      {text && (
        <p className="mt-3 text-sm text-gray-500 font-medium font-body">
          {text}
        </p>
      )}
      <span className="sr-only">লোড হচ্ছে…</span>
    </div>
  );
}

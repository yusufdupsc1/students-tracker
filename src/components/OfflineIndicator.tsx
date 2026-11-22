import { useEffect, useState } from "react";
import { CheckIcon } from "./Icons";

export function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showOnline, setShowOnline] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setShowOnline(true);
      const timer = setTimeout(() => setShowOnline(false), 3000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOffline(true);
      setShowOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!isOffline && !showOnline) return null;

  return (
    <div
      className="fixed top-0 inset-x-0 z-50 flex justify-center p-3 pointer-events-none"
      role="status"
    >
      <div
        className={`px-4 py-2.5 rounded-full text-sm font-medium shadow-lg backdrop-blur border flex items-center gap-2 ${
          isOffline
            ? "bg-amber-500 text-white border-amber-600 shadow-amber-500/20"
            : "bg-emerald-600 text-white border-emerald-700 shadow-emerald-600/20"
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${isOffline ? "bg-white animate-pulse" : "bg-white"}`}
        />
        {isOffline ? (
          <span>অফলাইন — ডেটা লোকালি সংরক্ষিত হচ্ছে</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <CheckIcon size={14} className="text-white" />
            <span>অনলাইন — সব ঠিক আছে</span>
          </span>
        )}
      </div>
    </div>
  );
}

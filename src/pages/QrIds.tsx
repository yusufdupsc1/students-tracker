import { useState, useMemo, useEffect, useRef } from "react";
import "../print.css";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { usePrintAction } from "../hooks/useInFlightAction";

import { CLASS_NAMES } from "../lib/classes";
import { reportError } from "../lib/errorReporter";
import { maskPhone } from "../lib/phone";
import type { ClassConfig } from "../types";

export default function QrIds() {
  const { profile } = useAuth();
  const schoolId =
    profile?.school?.id || profile?.school_id || profile?.schoolId;
  const [classId, setClassId] = useState(1);
  const allClasses = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).sortBy("id")
        : db.classes.orderBy("id").toArray(),
    [schoolId],
    [] as ClassConfig[],
  );
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const runId = useRef(0);

  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students
            .where("schoolId")
            .equals(schoolId)
            .and((s) => s.classId === classId)
            .toArray()
        : db.students.where("classId").equals(classId).toArray(),
    [schoolId, classId],
  );

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );

  // Auto-generate every QR in the class so batch print produces real codes.
  useEffect(() => {
    const myRun = ++runId.current;
    setQrDataUrls({});
    if (!sorted.length) {
      setGenerating(false);
      return;
    }
    let cancelled = false;
    setGenerating(true);
    const origin = window.location.origin;
    void (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const out: Record<string, string> = {};
        for (const s of sorted) {
          if (cancelled || runId.current !== myRun) return;
          // Single-line deep link back into the app (no guardian phone PII in QR payload).
          const payload = `${origin}/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(
            s.id,
          )}`;
          try {
            out[s.id] = await QRCode.toDataURL(payload, {
              width: 256,
              margin: 2,
              color: { dark: "#064e3b", light: "#ffffff" },
            });
          } catch (err) {
            // Skip failed codes; card still prints with details
            reportError(err, "QrIds.generateQrCode", { studentId: s.id });
          }
          await new Promise((r) => setTimeout(r, 0));
        }
        if (!cancelled && runId.current === myRun) {
          setQrDataUrls(out);
        }
      } finally {
        if (!cancelled && runId.current === myRun) {
          setGenerating(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sorted]);

  const printAction = usePrintAction();
  const printAll = () => {
    void printAction.run();
  };

  return (
    <section>
      <div className="no-print space-y-4">
        <h1 className="text-3xl font-heading font-bold text-bd-green-900 mb-2">
          QR আইডি কার্ড শিট
        </h1>
        <p className="text-sm text-slate-600">
          ৩×৩ গ্রিড (প্রতিটি A4 পৃষ্ঠায় ৯টি কার্ড) কাট-লাইনের সাথে প্রিন্টের জন্য প্রস্তুত
        </p>

        <div className="flex flex-wrap items-stretch gap-1.5">
          {allClasses.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setClassId(cls.id)}
              className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-all duration-200 whitespace-nowrap ${
                classId === cls.id ? "tab-active" : "tab-inactive"
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        {sorted.length === 0 ? (
          <p className="text-gray-500">এই ক্লাসে কোনো শিক্ষার্থী নেই।</p>
        ) : (
          <div className="flex flex-wrap gap-3 items-center">
            <button
              type="button"
              onClick={printAll}
              disabled={generating || printAction.inFlight}
              className="btn-primary disabled:opacity-50"
            >
              {generating ? "QR তৈরি হচ্ছে…" : "সব প্রিন্ট করুন (A4 শিট)"}
            </button>
            <span className="text-xs text-gray-500">
              {Object.keys(qrDataUrls).length}/{sorted.length} QR প্রস্তুত
            </span>
          </div>
        )}
      </div>

      {/* Screen preview grid (same 3x3 layout, non-print) */}
      <div className="no-print mt-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {sorted.map((s) => {
          const qr = qrDataUrls[s.id];
          return (
            <div
              key={s.id}
              className="glass-card p-4 flex flex-col items-center gap-2"
            >
              <div className="text-sm font-heading font-semibold text-bd-green-900 text-center">
                {s.name}
              </div>
              <div className="text-xs text-gray-500 text-center">
                রোল {s.roll} · {CLASS_NAMES[s.classId]}
              </div>
              <div className="text-xs text-gray-700 text-center">
                ফোন:{" "}
                {s.phone || s.guardianPhone
                  ? maskPhone(s.phone || s.guardianPhone || "")
                  : "—"}
              </div>
              {qr ? (
                <img
                  src={qr}
                  alt={`${s.name} এর QR কোড`}
                  className="max-w-full h-auto object-cover w-32 h-32 mt-2 rounded-xl border border-gray-100"
                />
              ) : (
                <div className="w-32 h-32 mt-2 rounded-xl bg-gray-100 dark:bg-slate-800 animate-pulse flex items-center justify-center text-xs text-gray-400 dark:text-slate-500">
                  QR…
                </div>
              )}
            </div>
          );
        })}
      </div>

      {sorted.length > 0 && (
        <div className="print-only-sheet hidden print:grid print:grid-cols-3 mt-6">
          {sorted.map((s) => {
            const qr = qrDataUrls[s.id];
            return (
              <div
                key={s.id}
                className="qr-id-card break-inside-avoid page-qr-card"
              >
                <div className="relative group">
                  {/* Cut line guides */}
                  <div className="absolute inset-0 border border-dashed border-gray-300/70 pointer-events-none" />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-1 bg-gray-400" />
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1px] h-1 bg-gray-400" />
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 h-[1px] w-1 bg-gray-400" />
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 h-[1px] w-1 bg-gray-400" />

                  <div className="text-sm font-heading font-semibold text-bd-green-900 text-center mb-1">
                    {s.name}
                  </div>
                  <div className="text-xs text-gray-600 text-center mb-1">
                    রোল {s.roll} ·
                    <span className="font-medium">
                      {CLASS_NAMES[s.classId]}
                    </span>
                  </div>
                  <div className="text-xs text-gray-700 text-center mb-2">
                    ফোন:{" "}
                    {s.phone || s.guardianPhone
                      ? maskPhone(s.phone || s.guardianPhone || "")
                      : "—"}
                  </div>
                  {qr ? (
                    <img
                      src={qr}
                      alt={`${s.name} এর QR কোড`}
                      className="w-24 h-24 mx-auto object-cover rounded-lg border border-gray-100"
                    />
                  ) : (
                    <div className="w-24 h-24 mx-auto rounded-lg bg-gray-100 animate-pulse flex items-center justify-center text-xs text-gray-400 no-print">
                      QR…
                    </div>
                  )}
                  <div className="text-micro text-gray-400 text-center mt-1">
                    /app/report-card?classId={s.classId}&amp;studentId={s.id}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

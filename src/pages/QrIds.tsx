import { useState, useMemo, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import QRCode from "qrcode";

import { CLASS_NAMES } from "../lib/classes";
import type { ClassConfig } from "../types";

export default function QrIds() {
  const { profile } = useAuth();
  const schoolId =
    (profile as { school?: { id?: string }; school_id?: string } | null)?.school
      ?.id || (profile as { school_id?: string } | null)?.school_id;
  const [classId, setClassId] = useState(1);
  const allClasses = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const school = useLiveQuery(() => db.school.get("school"));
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
  const rosterKey = sorted.map((s) => s.id).join(",");

  // Auto-generate every QR in the class so batch print produces real codes.
  useEffect(() => {
    const myRun = ++runId.current;
    setQrDataUrls({});
    if (!sorted.length) return;
    let cancelled = false;
    setGenerating(true);
    const schoolName = school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
    const origin = window.location.origin;
    (async () => {
      const out: Record<string, string> = {};
      for (const s of sorted) {
        if (cancelled || runId.current !== myRun) return;
        // Deep link back into the app for this student's report card.
        const payload = [
          schoolName,
          `নাম: ${s.name}`,
          `ক্লাস: ${CLASS_NAMES[s.classId] ?? s.classId} (${s.classId})`,
          `রোল: ${s.roll}`,
          `ID: ${s.id}`,
          `অভিভাবক ফোন: ${s.phone || s.guardianPhone || "—"}`,
          `${origin}/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(
            s.id,
          )}`,
        ].join("\n");
        try {
          out[s.id] = await QRCode.toDataURL(payload, {
            width: 256,
            margin: 2,
            color: { dark: "#064e3b", light: "#ffffff" },
          });
        } catch {
          // Skip failed codes; card still prints with details
        }
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!cancelled && runId.current === myRun) {
        setQrDataUrls(out);
        setGenerating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, schoolId, school?.name, rosterKey]);

  const printAll = () => {
    window.print();
  };

  return (
    <section>
      <div className="no-print space-y-4">
        <h1 className="text-3xl font-heading font-bold text-bd-green-900 mb-2 tracking-tight">
          QR আইডি কার্ড শিট
        </h1>
        <p className="text-sm text-slate-600">
          ৩×৩ গ্রিড (প্রতিটি A4 পৃষ্ঠায় ৯টি কার্ড) কাট-লাইনের সাথে প্রিন্টের জন্য প্রস্তুত
        </p>

        <div className="flex flex-wrap gap-2">
          {allClasses.map((cls) => (
            <button
              key={cls.id}
              onClick={() => setClassId(cls.id)}
              className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-all duration-200 ${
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
          <>
            <div className="flex flex-wrap gap-3 items-center">
              <button
                onClick={printAll}
                disabled={generating}
                className="btn-primary disabled:opacity-50"
              >
                {generating ? "QR তৈরি হচ্ছে…" : "সব প্রিন্ট করুন (A4 শিট)"}
              </button>
              <span className="text-xs text-gray-500">
                {Object.keys(qrDataUrls).length}/{sorted.length} QR প্রস্তুত
              </span>
            </div>

            {/* Print-only QR ID sheet: 3x3 grid per A4 page */}
            <div className="print-only-sheet mt-6">
              {sorted.map((s) => {
                const qr = qrDataUrls[s.id];
                return (
                  <div
                    key={s.id}
                    className="qr-id-card break-inside-avoid page-qr-card"
                  >
                    <div className="relative group">
                      {/* Cut line guides */}
                      <div className="absolute inset-0 border border-dashed border-gray-300/50 pointer-events-none print:hidden" />
                      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-1 bg-gray-400 print:hidden" />
                      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1px] h-1 bg-gray-400 print:hidden" />
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 h-[1px] w-1 bg-gray-400 print:hidden" />
                      <div className="absolute right-0 top-1/2 -translate-y-1/2 h-[1px] w-1 bg-gray-400 print:hidden" />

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
                        ফোন: {s.phone || s.guardianPhone || "—"}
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
                      <div className="text-[9px] text-gray-400 text-center mt-1">
                        /app/report-card?studentId={s.id}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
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
                ফোন: {s.phone || s.guardianPhone || "—"}
              </div>
              {qr ? (
                <img
                  src={qr}
                  alt={`${s.name} এর QR কোড`}
                  className="max-w-full h-auto object-cover w-32 h-32 mt-2 rounded-xl border border-gray-100"
                />
              ) : (
                <div className="w-32 h-32 mt-2 rounded-xl bg-gray-100 animate-pulse flex items-center justify-center text-xs text-gray-400">
                  QR…
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

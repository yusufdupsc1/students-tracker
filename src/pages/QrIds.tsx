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

  // Auto-generate every QR in the class so "সব প্রিন্ট করুন" prints real
  // codes. (Previously codes were only generated per-click, so batch print
  // produced blank cards.) Generation is async + cancellable per class.
  useEffect(() => {
    const myRun = ++runId.current;
    setQrDataUrls({});
    if (!sorted.length) return;
    let cancelled = false;
    setGenerating(true);
    const schoolName = school?.name || "Bejkhonda School";
    (async () => {
      const out: Record<string, string> = {};
      for (const s of sorted) {
        if (cancelled || runId.current !== myRun) return;
        // Human-meaningful payload: scanning shows name/roll/class/school,
        // plus a deep link back into the app for attendance use-cases.
        const payload = [
          schoolName,
          `নাম: ${s.name}`,
          `ক্লাস: ${CLASS_NAMES[s.classId] ?? s.classId} (${s.classId})`,
          `রোল: ${s.roll}`,
          `ID: ${s.id}`,
          `${window.location.origin}/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(s.id)}`,
        ].join("\n");
        try {
          out[s.id] = await QRCode.toDataURL(payload, {
            width: 256,
            margin: 2,
            color: { dark: "#064e3b", light: "#ffffff" },
          });
        } catch {
          // Skip failed codes; the card still prints with details
        }
        // Yield to keep the UI responsive on large rosters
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
      <h1 className="text-3xl font-heading font-bold text-bd-green-900 mb-5 tracking-tight no-print">
        QR আইডি
      </h1>

      <div className="no-print flex flex-wrap gap-2 mb-6">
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
          <div className="no-print mb-4 flex flex-wrap gap-3 items-center">
            <button
              onClick={printAll}
              disabled={generating}
              className="btn-primary disabled:opacity-50"
            >
              {generating ? "QR তৈরি হচ্ছে…" : "সব প্রিন্ট করুন"}
            </button>
            <span className="text-xs text-gray-500">
              {Object.keys(qrDataUrls).length}/{sorted.length} QR প্রস্তুত
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {sorted.map((s) => (
              <div
                key={s.id}
                className="glass-card p-4 flex flex-col items-center gap-2 print:break-inside-avoid"
              >
                <div className="text-sm font-heading font-semibold text-bd-green-900 text-center">
                  {s.name}
                </div>
                <div className="text-xs text-gray-500">
                  রোল {s.roll} · {CLASS_NAMES[s.classId]}
                </div>
                {qrDataUrls[s.id] ? (
                  <img
                    src={qrDataUrls[s.id]}
                    alt={`${s.name} এর QR কোড`}
                    className="max-w-full h-auto object-cover w-32 h-32 mt-2 rounded-xl border border-gray-100"
                  />
                ) : (
                  <div className="w-32 h-32 mt-2 rounded-xl bg-gray-100 animate-pulse flex items-center justify-center text-xs text-gray-400 no-print">
                    QR…
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

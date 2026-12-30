import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "../print.css";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { usePrintAction } from "../hooks/useInFlightAction";
import { reportError } from "../lib/errorReporter";
import { toBn } from "../lib/numerals";
import { DEFAULT_GRADING_SCALE } from "../db/seed";
import type { ClassConfig } from "../types";
import { StudentIdCardSheet } from "../components/organisms/StudentIdCardSheet";
import { TestimonialCertificate } from "../components/organisms/TestimonialCertificate";
import { TransferCertificate } from "../components/organisms/TransferCertificate";
import { IssuedDocsRegister } from "../components/organisms/IssuedDocsRegister";
import {
  loadIssuedDocuments,
  type IssuedDocumentRecord,
} from "../lib/issuedDocuments";

type DocTab = "id" | "testimonial" | "tc" | "register";

const DOC_TABS: readonly { readonly id: DocTab; readonly label: string }[] = [
  { id: "id", label: "আইডি কার্ড (ID Card)" },
  { id: "testimonial", label: "প্রত্যয়ন পত্র" },
  { id: "tc", label: "ছাড়পত্র (TC)" },
  { id: "register", label: "ইস্যু রেজিস্টার" },
];

export default function QrIds() {
  const { profile } = useAuth();
  const [params] = useSearchParams();
  const schoolId =
    profile?.school?.id || profile?.school_id || profile?.schoolId;

  const initialTab = (params.get("doc") as DocTab | null) ?? "id";
  const [activeTab, setActiveTab] = useState<DocTab>(
    DOC_TABS.some((t) => t.id === initialTab) ? initialTab : "id",
  );
  const [classId, setClassId] = useState(() => {
    const raw = Number(params.get("classId"));
    return Number.isInteger(raw) && raw > 0 ? raw : 1;
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => params.get("studentId") ?? "",
  );
  const [idScope, setIdScope] = useState<"all" | "single">(() =>
    params.get("studentId") ? "single" : "all",
  );
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [issuedRecords, setIssuedRecords] = useState<IssuedDocumentRecord[]>(
    () => loadIssuedDocuments(),
  );
  const runId = useRef(0);

  const school = useLiveQuery(() => db.school.get("school"));
  const scaleRaw = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const scale =
    scaleRaw && scaleRaw.length > 0 ? scaleRaw : DEFAULT_GRADING_SCALE;
  const attendanceRecords = useLiveQuery(
    () => db.attendance.where("classId").equals(classId).toArray(),
    [classId],
  );
  const allClasses = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).sortBy("id")
        : db.classes.orderBy("id").toArray(),
    [schoolId],
    [] as ClassConfig[],
  );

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

  const activeStudent = useMemo(
    () => sorted.find((s) => s.id === selectedStudentId) ?? sorted[0] ?? null,
    [sorted, selectedStudentId],
  );

  useEffect(() => {
    if (sorted.length > 0 && !sorted.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(sorted[0]!.id);
    }
  }, [sorted, selectedStudentId]);

  useEffect(() => {
    if (activeTab !== "id") return;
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
          const payload = `${origin}/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(s.id)}`;
          try {
            out[s.id] = await QRCode.toDataURL(payload, {
              width: 256,
              margin: 2,
              color: { dark: "#064e3b", light: "#ffffff" },
            });
          } catch (err) {
            reportError(err, "QrIds.generateQrCode", { studentId: s.id });
          }
          await new Promise((r) => setTimeout(r, 0));
        }
        if (!cancelled && runId.current === myRun) setQrDataUrls(out);
      } finally {
        if (!cancelled && runId.current === myRun) setGenerating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sorted, activeTab]);

  const printAction = usePrintAction();
  const visibleIdStudents =
    idScope === "single" && activeStudent ? [activeStudent] : sorted;

  return (
    <section className="space-y-5 pb-8 print:space-y-0 print:pb-0 print:bg-white">
      {/* Control Header (hidden on print) */}
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-bd-green-900 dark:text-emerald-300">
              আইডি কার্ড ও অফিসিয়াল সনদপত্র
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
              শিক্ষার্থীর ছবিসহ স্মার্ট আইডি কার্ড, প্রত্যয়ন পত্র ও ছাড়পত্র (TC) — A4
              প্রিন্টের জন্য প্রস্তুত
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void printAction.run();
            }}
            disabled={
              sorted.length === 0 ||
              (activeTab === "id" && generating) ||
              printAction.inFlight
            }
            className="btn-primary min-h-[44px] disabled:opacity-50"
          >
            {activeTab === "id" && generating
              ? "QR তৈরি হচ্ছে…"
              : "প্রিন্ট / PDF সংরক্ষণ"}
          </button>
        </div>

        {/* Document Type Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-surface-raised p-1.5 rounded-xl border border-border w-full lg:w-fit">
          {DOC_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? "bg-bd-green-800 text-white shadow-xs"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Class Tabs */}
        <div className="flex flex-wrap items-stretch gap-1.5">
          {allClasses.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setClassId(cls.id)}
              className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-all whitespace-nowrap ${
                classId === cls.id ? "tab-active" : "tab-inactive"
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        {/* Student Selector & ID Scope */}
        {sorted.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {activeTab === "id" && (
              <div className="inline-flex rounded-lg border border-border bg-surface p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setIdScope("all")}
                  className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                    idScope === "all"
                      ? "bg-bd-green-800 text-white"
                      : "text-text-secondary"
                  }`}
                >
                  পুরো শ্রেণি ({toBn(sorted.length)} জন)
                </button>
                <button
                  type="button"
                  onClick={() => setIdScope("single")}
                  className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                    idScope === "single"
                      ? "bg-bd-green-800 text-white"
                      : "text-text-secondary"
                  }`}
                >
                  একক শিক্ষার্থী
                </button>
              </div>
            )}

            {(activeTab !== "id" || idScope === "single") && (
              <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-text-secondary">
                <span>শিক্ষার্থী:</span>
                <select
                  value={activeStudent?.id ?? ""}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
                >
                  {sorted.map((s) => (
                    <option key={s.id} value={s.id}>
                      রোল {toBn(s.roll)} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Document Viewport */}
      {activeTab === "id" && (
        <StudentIdCardSheet
          students={visibleIdStudents}
          school={school}
          classes={allClasses}
          scale={scale}
          attendanceRecords={attendanceRecords}
          qrDataUrls={qrDataUrls}
        />
      )}

      {activeTab === "testimonial" &&
        (activeStudent ? (
          <TestimonialCertificate
            key={activeStudent.id}
            student={activeStudent}
            school={school}
            classes={allClasses}
            scale={scale}
            attendanceRecords={attendanceRecords}
            onIssued={() => setIssuedRecords(loadIssuedDocuments())}
          />
        ) : (
          <p className="text-sm text-text-secondary">
            প্রত্যয়ন পত্র তৈরির জন্য শ্রেণিতে শিক্ষার্থী যুক্ত করুন।
          </p>
        ))}

      {activeTab === "tc" &&
        (activeStudent ? (
          <TransferCertificate
            key={activeStudent.id}
            student={activeStudent}
            school={school}
            classes={allClasses}
            scale={scale}
            attendanceRecords={attendanceRecords}
            onIssued={() => setIssuedRecords(loadIssuedDocuments())}
          />
        ) : (
          <p className="text-sm text-text-secondary">
            ছাড়পত্র তৈরির জন্য শ্রেণিতে শিক্ষার্থী যুক্ত করুন।
          </p>
        ))}

      {activeTab === "register" && (
        <IssuedDocsRegister
          records={issuedRecords}
          onRecordsChange={setIssuedRecords}
          onOpenDocument={(rec) => {
            setClassId(rec.classId);
            setSelectedStudentId(rec.studentId);
            setActiveTab(rec.type);
          }}
        />
      )}
    </section>
  );
}

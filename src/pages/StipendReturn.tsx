import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import { CLASS_NAMES } from "../lib/classes";
import { formatBdDate, toBn } from "../lib/numerals";
import { formatStudentDisplayId } from "../lib/studentDocuments";
import { validateLogoDataUrl } from "../lib/sanitization";
import { PrinterIcon } from "../components/atoms";
import { OfficialPrintLetterhead } from "../components/molecules/OfficialPrintLetterhead";

type EligibilityStatus = "eligible" | "at_risk" | "ineligible" | "no_data";

interface StudentStipendRow {
  readonly id: string;
  readonly displayId: string;
  readonly classId: number;
  readonly roll: number;
  readonly name: string;
  readonly guardian: string;
  readonly gender: "male" | "female" | "other";
  readonly presentDays: number;
  readonly absentDays: number;
  readonly leaveDays: number;
  readonly totalDays: number;
  readonly attendancePct: number | null;
  readonly status: EligibilityStatus;
}

interface ClassReturnSummary {
  readonly classId: number;
  readonly boys: number;
  readonly girls: number;
  readonly total: number;
  readonly avgAttendancePct: number | null;
  readonly eligible: number;
  readonly atRisk: number;
  readonly ineligible: number;
}

const BN_MONTHS: readonly string[] = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];

function formatYearMonthBn(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const mIdx = Number(mStr) - 1;
  const mLabel =
    mIdx >= 0 && mIdx < BN_MONTHS.length ? BN_MONTHS[mIdx] : mStr || "";
  return `${mLabel} ${toBn(yStr || "")}`.trim();
}

function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function classifyEligibility(pct: number | null): EligibilityStatus {
  if (pct === null) return "no_data";
  if (pct >= 80) return "eligible";
  if (pct >= 75) return "at_risk";
  return "ineligible";
}

const STATUS_META: Record<
  EligibilityStatus,
  { readonly label: string; readonly className: string }
> = {
  eligible: {
    label: "যোগ্য (≥৮০%)",
    className:
      "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 print:bg-emerald-50 print:text-emerald-950 print:border-emerald-700",
  },
  at_risk: {
    label: "ঝুঁকিপূর্ণ (৭৫–৭৯%)",
    className:
      "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 print:bg-amber-50 print:text-amber-950 print:border-amber-700",
  },
  ineligible: {
    label: "অযোগ্য (<৭৫%)",
    className:
      "bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 print:bg-rose-50 print:text-rose-950 print:border-rose-700",
  },
  no_data: {
    label: "হাজিরা নেই",
    className:
      "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 print:bg-white print:text-slate-700 print:border-slate-400",
  },
};

export default function StipendReturn() {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const schoolId = verifiedActor?.scope.schoolId ?? profile?.school_id;

  const [selectedMonth, setSelectedMonth] = useState(getCurrentYearMonth);
  const [selectedClass, setSelectedClass] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | EligibilityStatus>(
    "all",
  );
  const [exporting, setExporting] = useState(false);

  const school = useLiveQuery(
    () => (schoolId ? db.school.get(schoolId) : undefined),
    [schoolId],
  );
  const students = useLiveQuery(
    () =>
      schoolId ? db.students.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );
  const attendance = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : [],
    [schoolId],
  );

  const { allRows, classSummaries, totals } = useMemo(() => {
    const stuList = students ?? [];
    const monthPrefix = `${selectedMonth}-`;
    const attStats = new Map<
      string,
      { present: number; absent: number; leave: number }
    >();

    for (const rec of attendance ?? []) {
      if (!rec.date.startsWith(monthPrefix)) continue;
      let s = attStats.get(rec.studentId);
      if (!s) {
        s = { present: 0, absent: 0, leave: 0 };
        attStats.set(rec.studentId, s);
      }
      if (rec.status === "present") s.present += 1;
      else if (rec.status === "absent") s.absent += 1;
      else s.leave += 1;
    }

    const rows: StudentStipendRow[] = stuList
      .map((st) => {
        const stat = attStats.get(st.id);
        const presentDays = stat?.present ?? 0;
        const absentDays = stat?.absent ?? 0;
        const leaveDays = stat?.leave ?? 0;
        const totalDays = presentDays + absentDays + leaveDays;
        const attendancePct =
          totalDays > 0
            ? Math.round((presentDays / totalDays) * 1000) / 10
            : typeof st.attendance === "number" &&
                Number.isFinite(st.attendance)
              ? Math.round(st.attendance * 10) / 10
              : null;
        return {
          id: st.id,
          displayId: formatStudentDisplayId(st),
          classId: st.classId,
          roll: st.roll,
          name: st.name,
          guardian: st.guardian?.trim() || "—",
          gender: st.gender ?? "other",
          presentDays,
          absentDays,
          leaveDays,
          totalDays,
          attendancePct,
          status: classifyEligibility(attendancePct),
        };
      })
      .sort((a, b) => a.classId - b.classId || a.roll - b.roll);

    const summaries: ClassReturnSummary[] = [1, 2, 3, 4, 5].map((classId) => {
      const clsRows = rows.filter((r) => r.classId === classId);
      const boys = clsRows.filter((r) => r.gender === "male").length;
      const girls = clsRows.filter((r) => r.gender === "female").length;
      const withPct = clsRows.filter((r) => r.attendancePct !== null);
      const avgAttendancePct =
        withPct.length > 0
          ? Math.round(
              (withPct.reduce((acc, r) => acc + (r.attendancePct ?? 0), 0) /
                withPct.length) *
                10,
            ) / 10
          : null;
      return {
        classId,
        boys,
        girls,
        total: clsRows.length,
        avgAttendancePct,
        eligible: clsRows.filter((r) => r.status === "eligible").length,
        atRisk: clsRows.filter((r) => r.status === "at_risk").length,
        ineligible: clsRows.filter((r) => r.status === "ineligible").length,
      };
    });

    const grandTotals = {
      enrolled: rows.length,
      boys: rows.filter((r) => r.gender === "male").length,
      girls: rows.filter((r) => r.gender === "female").length,
      eligible: rows.filter((r) => r.status === "eligible").length,
      atRisk: rows.filter((r) => r.status === "at_risk").length,
      ineligible: rows.filter((r) => r.status === "ineligible").length,
      noData: rows.filter((r) => r.status === "no_data").length,
    };

    return {
      allRows: rows,
      classSummaries: summaries,
      totals: grandTotals,
    };
  }, [students, attendance, selectedMonth]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (selectedClass !== "all" && r.classId !== selectedClass) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      return true;
    });
  }, [allRows, selectedClass, statusFilter]);

  const monthLabelBn = formatYearMonthBn(selectedMonth);
  const todayIso = new Date().toISOString().slice(0, 10);
  const schoolName = school?.name?.trim() || "সরকারি প্রাথমিক বিদ্যালয়";
  const schoolAddressLine = [
    school?.village?.trim() ? `গ্রাম: ${school.village.trim()}` : null,
    school?.postOffice?.trim() ? `ডাকঘর: ${school.postOffice.trim()}` : null,
    school?.upazila?.trim() ? `উপজেলা: ${school.upazila.trim()}` : null,
    school?.district?.trim() ? `জেলা: ${school.district.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" • ");
  const headTeacherSignatureUrl = validateLogoDataUrl(
    school?.headTeacherSignatureUrl,
  );
  const headTeacherName =
    school?.headTeacherName?.trim() ||
    school?.principalName?.trim() ||
    school?.headTeacher?.trim();

  async function handleExportExcel() {
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();

      const summarySheetData = classSummaries.map((c) => ({
        শ্রেণি: CLASS_NAMES[c.classId] ?? `${c.classId}`,
        বালক: c.boys,
        বালিকা: c.girls,
        "মোট শিক্ষার্থী": c.total,
        "গড় উপস্থিতি (%)": c.avgAttendancePct ?? "তথ্য নেই",
        "উপবৃত্তি যোগ্য (≥৮০%)": c.eligible,
        "ঝুঁকিপূর্ণ (৭৫-৭৯%)": c.atRisk,
        "অযোগ্য (<৭৫%)": c.ineligible,
      }));
      summarySheetData.push({
        শ্রেণি: "মোট",
        বালক: totals.boys,
        বালিকা: totals.girls,
        "মোট শিক্ষার্থী": totals.enrolled,
        "গড় উপস্থিতি (%)": "",
        "উপবৃত্তি যোগ্য (≥৮০%)": totals.eligible,
        "ঝুঁকিপূর্ণ (৭৫-৭৯%)": totals.atRisk,
        "অযোগ্য (<৭৫%)": totals.ineligible,
      });

      const wsSummary = XLSX.utils.json_to_sheet(summarySheetData);
      XLSX.utils.book_append_sheet(wb, wsSummary, "AUEO মাসিক রিটার্ন");

      const detailSheetData = filteredRows.map((r) => ({
        আইডি: r.displayId,
        শ্রেণি: CLASS_NAMES[r.classId] ?? `${r.classId}`,
        রোল: r.roll,
        নাম: r.name,
        লিঙ্গ:
          r.gender === "male" ? "বালক" : r.gender === "female" ? "বালিকা" : "—",
        উপস্থিত: r.presentDays,
        অনুপস্থিত: r.absentDays,
        ছুটি: r.leaveDays,
        "উপস্থিতি (%)": r.attendancePct ?? "তথ্য নেই",
        "উপবৃত্তির অবস্থা": STATUS_META[r.status].label,
      }));
      const wsDetail = XLSX.utils.json_to_sheet(detailSheetData);
      XLSX.utils.book_append_sheet(wb, wsDetail, "উপবৃত্তি তালিকা");

      XLSX.writeFile(wb, `stipend-aueo-return-${selectedMonth}.xlsx`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5 print:space-y-4 print:bg-white print:text-slate-900">
      {/* Official Government A4 Print Letterhead (Atomic Molecule, Print / PDF only) */}
      <OfficialPrintLetterhead
        schoolName={schoolName}
        addressLine={schoolAddressLine || undefined}
        eiin={school?.eiin}
        academicYear={school?.academicYear}
        phone={school?.phone}
        formCode="ফর্ম: PES-AUEO রিটার্ন"
        periodLabel={`রিটার্ন মাস: ${monthLabelBn}`}
        issueDateLabel={`তারিখ: ${formatBdDate(todayIso)}`}
        reportTitle="প্রাথমিক শিক্ষা উপবৃত্তি যোগ্যতা (PES) ও মাসিক AUEO রিটার্ন প্রতিবেদন"
        criteriaNote={`মানদণ্ড: মাসিক উপস্থিতি ≥৮০% হলে উপবৃত্তি যোগ্য, ৭৫–৭৯% ঝুঁকিপূর্ণ এবং <৭৫% অযোগ্য।${
          selectedClass !== "all"
            ? ` • নির্বাচিত শ্রেণি: ${CLASS_NAMES[selectedClass]}`
            : " • আওতা: ১ম–৫ম (সকল শ্রেণি)"
        }`}
        summaryRight={
          <>
            মোট শিক্ষার্থী: {toBn(totals.enrolled)} জন • যোগ্য:{" "}
            {toBn(totals.eligible)} জন
          </>
        }
      />

      {/* On-Screen Header & Controls */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-heading font-bold text-lg sm:text-xl text-slate-900 dark:text-slate-100 leading-snug">
              উপবৃত্তি যোগ্যতা (PES) ও মাসিক AUEO রিটার্ন
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
              {schoolName} • {monthLabelBn} • উপস্থিতি ≥৮০% হলে উপবৃত্তি যোগ্য,
              ৭৫–৭৯% ঝুঁকিপূর্ণ এবং &lt;৭৫% অযোগ্য।
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="মাস নির্বাচন করুন"
              className="min-h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
            />
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportExcel()}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-bold transition-colors disabled:opacity-60"
            >
              {exporting ? "এক্সপোর্ট হচ্ছে…" : "Excel (.xlsx) ডাউনলোড"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-heading font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-2 print:break-inside-avoid">
        {[
          {
            label: "মোট শিক্ষার্থী",
            value: totals.enrolled,
            sub: `বালক ${toBn(totals.boys)} • বালিকা ${toBn(totals.girls)}`,
            tone: "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 print:border-slate-400 print:bg-white print:text-slate-950",
          },
          {
            label: "উপবৃত্তি যোগ্য (≥৮০%)",
            value: totals.eligible,
            sub:
              totals.enrolled > 0
                ? `${toBn(Math.round((totals.eligible / totals.enrolled) * 100))}% শিক্ষার্থী`
                : "০%",
            tone: "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 print:border-emerald-700 print:bg-emerald-50 print:text-emerald-950",
          },
          {
            label: "ঝুঁকিপূর্ণ (৭৫–৭৯%)",
            value: totals.atRisk,
            sub: "অভিভাবকের সাথে যোগাযোগ করুন",
            tone: "border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 print:border-amber-700 print:bg-amber-50 print:text-amber-950",
          },
          {
            label: "অযোগ্য (<৭৫%)",
            value: totals.ineligible,
            sub: `হাজিরা নেই: ${toBn(totals.noData)} জন`,
            tone: "border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 print:border-rose-700 print:bg-rose-50 print:text-rose-950",
          },
        ].map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border p-4 min-w-0 print:rounded-lg print:p-2.5 ${card.tone}`}
          >
            <div className="text-2xl sm:text-3xl print:text-xl font-heading font-extrabold tabular-nums leading-tight">
              {toBn(card.value)}
            </div>
            <div className="text-xs font-heading font-bold mt-1 print:mt-0.5">
              {card.label}
            </div>
            <div className="text-xs print:text-micro opacity-80 mt-0.5">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Class-wise Monthly AUEO Return Summary */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm print:shadow-none print:rounded-lg print:border-slate-400 print:bg-white print:break-inside-avoid">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 print:bg-emerald-50 print:border-slate-400 print:py-2 print:px-3">
          <h2 className="font-heading font-bold text-sm sm:text-base print:text-sm text-slate-900 dark:text-slate-100 print:text-bd-green-950">
            ১. শ্রেণিভিত্তিক মাসিক AUEO রিটার্ন সারাংশ ({monthLabelBn})
          </h2>
        </div>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full text-xs sm:text-sm print:text-xs text-left border-collapse">
            <thead className="print:table-header-group">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-heading print:bg-slate-100 print:text-slate-950 print:border-slate-400">
                <th className="py-2.5 px-4 print:py-1.5 print:px-2 print:border print:border-slate-300">
                  শ্রেণি
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  বালক
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  বালিকা
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  মোট
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  গড় উপস্থিতি
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  যোগ্য (≥৮০%)
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  ঝুঁকিপূর্ণ
                </th>
                <th className="py-2.5 px-4 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  অযোগ্য
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200 print:text-slate-950 tabular-nums">
              {classSummaries.map((c) => (
                <tr key={c.classId} className="print:break-inside-avoid">
                  <td className="py-2.5 px-4 font-heading font-semibold print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {CLASS_NAMES[c.classId]}
                  </td>
                  <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.boys)}
                  </td>
                  <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.girls)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.total)}
                  </td>
                  <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {c.avgAttendancePct !== null
                      ? `${toBn(c.avgAttendancePct)}%`
                      : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400 print:text-emerald-950 font-semibold print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.eligible)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-400 print:text-amber-950 font-semibold print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.atRisk)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-rose-700 dark:text-rose-400 print:text-rose-950 font-semibold print:py-1.5 print:px-2 print:border print:border-slate-300">
                    {toBn(c.ineligible)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 print:bg-emerald-50 print:border-slate-500 font-heading font-bold text-slate-900 dark:text-slate-100 print:text-slate-950 tabular-nums">
                <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:border print:border-slate-400">
                  সর্বমোট
                </td>
                <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.boys)}
                </td>
                <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.girls)}
                </td>
                <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.enrolled)}
                </td>
                <td className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-400">
                  —
                </td>
                <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400 print:text-emerald-950 print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.eligible)}
                </td>
                <td className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-400 print:text-amber-950 print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.atRisk)}
                </td>
                <td className="py-2.5 px-4 text-right text-rose-700 dark:text-rose-400 print:text-rose-950 print:py-1.5 print:px-2 print:border print:border-slate-400">
                  {toBn(totals.ineligible)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Detailed Student Stipend Eligibility List */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm print:shadow-none print:rounded-lg print:border-slate-400 print:bg-white">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 print:bg-emerald-50 print:border-slate-400 print:py-2 print:px-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-heading font-bold text-sm sm:text-base print:text-sm text-slate-900 dark:text-slate-100 print:text-bd-green-950">
            ২. শিক্ষার্থীভিত্তিক উপবৃত্তি তালিকা ({toBn(filteredRows.length)} জন)
          </h2>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select
              value={selectedClass === "all" ? "all" : String(selectedClass)}
              onChange={(e) =>
                setSelectedClass(
                  e.target.value === "all" ? "all" : Number(e.target.value),
                )
              }
              aria-label="শ্রেণি ফিল্টার"
              className="min-h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">সব শ্রেণি</option>
              {[1, 2, 3, 4, 5].map((cid) => (
                <option key={cid} value={String(cid)}>
                  {CLASS_NAMES[cid]}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | EligibilityStatus)
              }
              aria-label="অবস্থা ফিল্টার"
              className="min-h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">সব অবস্থা</option>
              <option value="eligible">যোগ্য (≥৮০%)</option>
              <option value="at_risk">ঝুঁকিপূর্ণ (৭৫–৭৯%)</option>
              <option value="ineligible">অযোগ্য (&lt;৭৫%)</option>
              <option value="no_data">হাজিরা নেই</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full text-xs sm:text-sm print:text-micro text-left border-collapse">
            <thead className="print:table-header-group">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-heading print:bg-slate-100 print:text-slate-950 print:border-slate-400">
                <th className="py-2.5 px-4 print:py-1.5 print:px-2 print:border print:border-slate-300">
                  আইডি / শ্রেণি • রোল
                </th>
                <th className="py-2.5 px-3 print:py-1.5 print:px-2 print:border print:border-slate-300">
                  শিক্ষার্থীর নাম
                </th>
                <th className="hidden print:table-cell py-1.5 px-2 border border-slate-300">
                  অভিভাবক
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  উপস্থিত
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  অনুপস্থিত
                </th>
                <th className="py-2.5 px-3 text-right print:py-1.5 print:px-2 print:border print:border-slate-300">
                  উপস্থিতি (%)
                </th>
                <th className="py-2.5 px-4 print:py-1.5 print:px-2 print:border print:border-slate-300">
                  অবস্থা
                </th>
                <th className="hidden print:table-cell py-1.5 px-2 border border-slate-300">
                  মন্তব্য
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200 print:text-slate-950">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    নির্বাচিত ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const meta = STATUS_META[r.status];
                  return (
                    <tr key={r.id} className="print:break-inside-avoid">
                      <td className="py-2.5 px-4 whitespace-nowrap tabular-nums print:py-1 print:px-2 print:border print:border-slate-300">
                        <span className="font-mono font-semibold text-bd-green-800 dark:text-emerald-300 print:text-slate-950 mr-1.5">
                          {r.displayId}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 print:text-slate-700">
                          {CLASS_NAMES[r.classId]} • {toBn(r.roll)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium print:py-1 print:px-2 print:border print:border-slate-300">
                        {r.name}
                      </td>
                      <td className="hidden print:table-cell py-1 px-2 border border-slate-300 text-slate-700">
                        {r.guardian}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums print:py-1 print:px-2 print:border print:border-slate-300">
                        {toBn(r.presentDays)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums print:py-1 print:px-2 print:border print:border-slate-300">
                        {toBn(r.absentDays)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums print:py-1 print:px-2 print:border print:border-slate-300">
                        {r.attendancePct !== null
                          ? `${toBn(r.attendancePct)}%`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap print:py-1 print:px-2 print:border print:border-slate-300">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs print:text-micro font-semibold border ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="hidden print:table-cell py-1 px-2 border border-slate-300 min-w-[70px]" />
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Official Government 3-Column Print Signature Footer */}
      <footer className="hidden print:grid grid-cols-3 gap-6 pt-10 mt-6 break-inside-avoid text-center text-xs text-slate-900">
        <div className="flex flex-col items-center justify-end">
          <div className="h-10" />
          <div className="w-full border-t border-slate-700 pt-1.5 font-heading font-bold">
            শ্রেণি শিক্ষক / দায়িত্বপ্রাপ্ত শিক্ষক
          </div>
          <p className="text-micro text-slate-600 mt-0.5">স্বাক্ষর ও তারিখ</p>
        </div>

        <div className="flex flex-col items-center justify-end">
          {headTeacherSignatureUrl ? (
            <img
              src={headTeacherSignatureUrl}
              alt="প্রধান শিক্ষকের স্বাক্ষর"
              className="h-10 max-w-[120px] object-contain mb-1"
            />
          ) : (
            <div className="h-10" />
          )}
          <div className="w-full border-t border-slate-700 pt-1.5 font-heading font-bold">
            {headTeacherName || "প্রধান শিক্ষক"}
          </div>
          <p className="text-micro text-slate-600 mt-0.5">
            {schoolName} (সিল ও স্বাক্ষর)
          </p>
        </div>

        <div className="flex flex-col items-center justify-end">
          <div className="h-10" />
          <div className="w-full border-t border-slate-700 pt-1.5 font-heading font-bold">
            সহকারী উপজেলা শিক্ষা অফিসার (AUEO)
          </div>
          <p className="text-micro text-slate-600 mt-0.5">
            {school?.upazila
              ? `উপজেলা শিক্ষা অফিস, ${school.upazila}`
              : "উপজেলা শিক্ষা অফিস (সিল ও স্বাক্ষর)"}
          </p>
        </div>
      </footer>
    </div>
  );
}

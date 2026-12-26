import { useRef, useState } from "react";
import "../print.css";
import { PageLoader } from "../components/atoms";
import { EmptyState } from "../components/molecules/EmptyState";
import { ClassTabulationSheet } from "../components/organisms/ClassTabulationSheet";
import { PrintPreflightModal } from "../components/organisms/PrintPreflightModal";
import { ReportCardSheet } from "../components/organisms/ReportCardSheet";
import {
  ReportCardToolbar,
  type ReportViewMode,
} from "../components/organisms/ReportCardToolbar";
import { SmsShareModal } from "../components/organisms/SmsShareModal";
import { WhatsAppShareModal } from "../components/organisms/WhatsAppShareModal";
import { usePrintAction } from "../hooks/useInFlightAction";
import { useReportCardData } from "../hooks/useReportCardData";
import type { IncompleteStudentSummary } from "../lib/reportCard";
import { exportTabulationSheetXlsx } from "../lib/tabulationExport";

/**
 * Pure composition page orchestrating the A4 two-page academic & FLN Report Card
 * and the A4 Landscape Class Tabulation Sheet.
 */
export default function ReportCard() {
  const rc = useReportCardData();
  const printAction = usePrintAction();
  const waTriggerRef = useRef<HTMLButtonElement>(null);
  const smsTriggerRef = useRef<HTMLButtonElement>(null);
  const [viewMode, setViewMode] = useState<ReportViewMode>(() =>
    rc.batch ? "batch" : "single",
  );
  const [showWaModal, setShowWaModal] = useState(false);
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [exportingTabulation, setExportingTabulation] = useState(false);
  const [waDraftMessage, setWaDraftMessage] = useState("");
  const [preflightIncomplete, setPreflightIncomplete] = useState<
    IncompleteStudentSummary[] | null
  >(null);

  if (rc.loading || !rc.classConfig || !rc.scale || !rc.school) {
    return <PageLoader text="ফলাফল কার্ড তৈরি হচ্ছে…" />;
  }

  const handleViewModeChange = (mode: ReportViewMode) => {
    setViewMode(mode);
    rc.setBatch(mode === "batch");
  };

  const handlePrint = () => {
    if (printAction.inFlight) return;
    if (viewMode === "tabulation") {
      void printAction.run();
      return;
    }
    const incomplete = rc.getPreflightIncomplete();
    if (incomplete.length > 0) {
      setPreflightIncomplete(incomplete);
      return;
    }
    void printAction.run();
  };

  const handleOpenWhatsApp = () => {
    if (!rc.selected) return;
    setWaDraftMessage(rc.buildGuardianWhatsAppDraft(rc.selected));
    setShowWaModal(true);
  };

  const handleExportTabulation = async () => {
    if (!rc.classConfig || !rc.scale || !rc.school || rc.sorted.length === 0) {
      return;
    }
    setExportingTabulation(true);
    try {
      await exportTabulationSheetXlsx({
        school: rc.school,
        classConfig: rc.classConfig,
        students: rc.sorted,
        scale: rc.scale,
        attendanceRecords: rc.attendanceRecords,
        ranks: rc.ranks,
        term: rc.term,
      });
    } finally {
      setExportingTabulation(false);
    }
  };

  return (
    <div className="rc-print-root space-y-4 print:space-y-0">
      <ReportCardToolbar
        allClasses={rc.allClasses}
        classId={rc.classId}
        onClassChange={(nextClassId) => {
          rc.setClassId(nextClassId);
          rc.setStudentId("");
          rc.setRoll("");
        }}
        sortedStudents={rc.sorted}
        selectedStudent={rc.selected}
        onStudentChange={(nextId) => {
          rc.setStudentId(nextId);
          rc.setRoll("");
        }}
        term={rc.term}
        onTermChange={rc.setTerm}
        batch={rc.batch}
        onBatchChange={(nextBatch) =>
          handleViewModeChange(nextBatch ? "batch" : "single")
        }
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        batchIncompleteCount={rc.batchIncomplete.length}
        targetsCount={rc.targets.length}
        printInFlight={printAction.inFlight}
        onPrint={handlePrint}
        exportingTabulation={exportingTabulation}
        onExportTabulation={() => void handleExportTabulation()}
        waTriggerRef={waTriggerRef}
        onOpenWhatsApp={handleOpenWhatsApp}
        smsTriggerRef={smsTriggerRef}
        onOpenSms={() => setShowSmsModal(true)}
      />

      {viewMode === "tabulation" ? (
        rc.sorted.length === 0 ? (
          <EmptyState title="এই শ্রেণিতে শিক্ষার্থী নেই" />
        ) : (
          <ClassTabulationSheet
            school={rc.school}
            classConfig={rc.classConfig}
            students={rc.sorted}
            scale={rc.scale}
            attendanceRecords={rc.attendanceRecords}
            ranks={rc.ranks}
            term={rc.term}
          />
        )
      ) : rc.targets.length === 0 ? (
        <EmptyState title="এই শ্রেণিতে শিক্ষার্থী নেই" />
      ) : (
        <div className="rc-print-stack space-y-6 print:space-y-0">
          {rc.targets.map((student) => (
            <ReportCardSheet
              key={student.id}
              student={student}
              classConfig={rc.classConfig!}
              scale={rc.scale!}
              school={rc.school!}
              flnRecords={rc.flnRecords}
              attendanceRecords={rc.attendanceRecords}
              rank={rc.ranks[student.id]}
              term={rc.term}
            />
          ))}
        </div>
      )}

      {showWaModal && rc.selected && (
        <WhatsAppShareModal
          isOpen={showWaModal}
          student={rc.selected}
          initialMessage={waDraftMessage}
          onClose={() => {
            setShowWaModal(false);
            waTriggerRef.current?.focus();
          }}
        />
      )}

      {showSmsModal && (
        <SmsShareModal
          isOpen={showSmsModal}
          sortedStudents={rc.sorted}
          selectedStudent={rc.selected}
          defaultMode={rc.batch ? "bulk" : "single"}
          buildMessageForStudent={rc.buildGuardianWhatsAppDraft}
          onClose={() => {
            setShowSmsModal(false);
            smsTriggerRef.current?.focus();
          }}
        />
      )}

      <PrintPreflightModal
        items={preflightIncomplete}
        printInFlight={printAction.inFlight}
        onCancel={() => setPreflightIncomplete(null)}
        onPrintAnyway={() => {
          setPreflightIncomplete(null);
          void printAction.run();
        }}
      />
    </div>
  );
}

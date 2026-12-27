import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import type { Actor } from "../../auth/policy";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import { useFlnModalController } from "../../hooks/useFlnModalController";
import type { ClassConfig, Student } from "../../types";
import { FlnModalHeader } from "./FlnModalHeader";
import { FlnModalMarksForm } from "./FlnModalMarksForm";
import { FlnModalRubricForm } from "./FlnModalRubricForm";

export interface FLNMarkEntryModalProps {
  readonly initialStudentId?: string | undefined;
  readonly initialClassId: number;
  readonly students: Student[];
  readonly classes: ClassConfig[];
  readonly schoolId?: string | undefined;
  readonly onClose: () => void;
  readonly actor?: Actor | null | undefined;
}

/**
 * FLN quick-entry modal organism delegating state & saves to useFlnModalController.
 */
export function FLNMarkEntryModal(props: FLNMarkEntryModalProps) {
  const {
    initialStudentId,
    initialClassId,
    students,
    classes,
    onClose,
    actor,
  } = props;
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  const ctrl = useFlnModalController({
    initialStudentId,
    initialClassId,
    students,
    classes,
    onClose,
    actor,
  });

  useDialogFocusTrap({
    active: true,
    containerRef: modalRef,
    onClose,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fln-mark-modal-title"
      className="print:hidden fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-950/60 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface w-full max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-xl border border-border flex flex-col max-h-[92dvh] overflow-hidden"
      >
        <FlnModalHeader
          selectedClassId={ctrl.selectedClassId}
          student={ctrl.student}
          classes={classes}
          classStudents={ctrl.classStudents}
          entryMode={ctrl.entryMode}
          onClassChange={ctrl.setSelectedClassId}
          onStudentChange={ctrl.setSelectedStudentId}
          onModeChange={ctrl.setEntryMode}
          onOpenReportCard={(student) => {
            onClose();
            void navigate(
              `/app/report-card?classId=${student.classId}&studentId=${encodeURIComponent(student.id)}`,
            );
          }}
          onClose={onClose}
        />

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {ctrl.error && (
            <div
              role="alert"
              className="rounded-xl bg-danger-subtle border border-danger text-danger text-xs font-semibold p-3"
            >
              {ctrl.error}
            </div>
          )}

          {!ctrl.student ? (
            <p className="text-sm text-text-secondary py-6 text-center">
              এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
            </p>
          ) : ctrl.entryMode === "marks" ? (
            <FlnModalMarksForm
              term={ctrl.term}
              onTermChange={ctrl.setTerm}
              activeSubjects={ctrl.activeSubjects}
              rawMarks={ctrl.rawMarks}
              onMarkChange={(name, val) =>
                ctrl.setRawMarks((p) => ({ ...p, [name]: val }))
              }
              saving={ctrl.saving}
              onSubmit={(e) => {
                e.preventDefault();
                void ctrl.runSaveMarks();
              }}
              onClose={onClose}
            />
          ) : (
            <FlnModalRubricForm
              flnSubject={ctrl.flnSubject}
              onSubjectChange={ctrl.setFlnSubject}
              flnPhase={ctrl.flnPhase}
              onPhaseChange={ctrl.setFlnPhase}
              skills={ctrl.skills}
              rawRubric={ctrl.rawRubric}
              onSkillChange={(k, val) =>
                ctrl.setRawRubric((p) => ({ ...p, [k]: val }))
              }
              saving={ctrl.saving}
              onSubmit={(e) => {
                e.preventDefault();
                void ctrl.runSaveRubric();
              }}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </div>
  );
}

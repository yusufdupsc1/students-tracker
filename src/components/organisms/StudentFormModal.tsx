import { useEffect, useRef } from "react";
import {
  emptyForm,
  studentToForm,
  type FormState,
} from "../../lib/studentForm";
import { Button, CheckIcon, CloseIcon, StudentAvatar } from "../atoms";
import { StudentPhotoPicker } from "../molecules/StudentPhotoPicker";
import { StudentAcademicSection } from "./StudentAcademicSection";
import { StudentMarksSection } from "./StudentMarksSection";
import { StudentPersonalSection } from "./StudentPersonalSection";

export { emptyForm, studentToForm, type FormState };

export interface StudentFormModalProps {
  readonly form: FormState;
  readonly setForm: (f: FormState) => void;
  readonly active: { name: string; fullMarks: number }[];
  readonly onClose: () => void;
  readonly onSave: () => void | Promise<unknown>;
  readonly saving?: boolean | undefined;
  readonly error: string;
  readonly fieldErrors?: Record<string, string> | undefined;
  readonly classNames?: Record<number, string> | undefined;
}

/**
 * Accessible student add/edit modal organism composing institutional, personal, and mark sections.
 */
export function StudentFormModal({
  form,
  setForm,
  active,
  onClose,
  onSave,
  saving = false,
  error,
  fieldErrors,
  classNames,
}: StudentFormModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    focusable?.[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const elements = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter(
          (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
        );
        if (elements.length === 0) return;
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          last?.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === last) {
          first?.focus();
          e.preventDefault();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, []);

  const classOptions = classNames
    ? Object.keys(classNames)
        .map(Number)
        .filter((n) => n > 0 && Number.isInteger(n))
        .sort((a, b) => a - b)
    : [1, 2, 3, 4, 5];

  const classNameText = classNames?.[form.classId] ?? `শ্রেণি ${form.classId}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
      className="print:hidden fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-950/60 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
    >
      <div
        ref={modalRef}
        className="bg-surface w-full max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-xl border border-border flex flex-col max-h-[92dvh] overflow-hidden"
      >
        <div className="w-10 h-1 rounded-full mx-auto mt-2.5 mb-1 bg-border sm:hidden" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-surface-raised">
          <div className="flex items-center gap-2.5">
            <StudentAvatar
              name={form.name || "শিক্ষার্থী"}
              photoUrl={form.photoUrl}
              size="sm"
              shape="rounded"
            />
            <div>
              <h2
                id="student-modal-title"
                className="text-base sm:text-lg font-heading font-bold text-text-primary leading-snug"
              >
                {form.id ? "শিক্ষার্থী তথ্য সম্পাদনা" : "নতুন শিক্ষার্থী নিবন্ধন"}
              </h2>
              <p className="text-caption text-text-secondary font-medium">
                {classNameText} {form.roll ? `• রোল: ${form.roll}` : ""}{" "}
                {form.name ? `(${form.name})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-secondary transition-colors"
            aria-label="বন্ধ করুন"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4 max-h-[calc(92vh-130px)]">
          {error && (
            <div className="rounded-xl bg-danger-subtle border border-danger text-danger text-xs font-semibold p-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-danger shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <StudentPhotoPicker
            name={form.name}
            photoUrl={form.photoUrl}
            onChange={(nextPhotoUrl) =>
              setForm({ ...form, photoUrl: nextPhotoUrl })
            }
          />

          <StudentAcademicSection
            form={form}
            setForm={setForm}
            classOptions={classOptions}
            classNames={classNames}
            fieldErrors={fieldErrors}
          />
          <StudentPersonalSection
            form={form}
            setForm={setForm}
            fieldErrors={fieldErrors}
          />
          <StudentMarksSection
            form={form}
            onMarkChange={(name, value) =>
              setForm({ ...form, marks: { ...form.marks, [name]: value } })
            }
            active={active}
            fieldErrors={fieldErrors}
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-border bg-surface-raised shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={saving}
          >
            বাতিল
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void onSave()}
            disabled={saving}
          >
            <CheckIcon size={16} className="text-white" />
            <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

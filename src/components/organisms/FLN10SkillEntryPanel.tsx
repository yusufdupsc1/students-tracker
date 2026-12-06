import type { Actor } from "../../auth/policy";
import { useFln10Spreadsheet } from "../../hooks/useFln10Spreadsheet";
import type { FLNPhase, FLNSubject } from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, FLNPhaseRecord, Student } from "../../types";
import { Fln10StudentRow } from "./Fln10StudentRow";
import { Fln10Toolbar } from "./Fln10Toolbar";

export interface FLN10SkillEntryPanelProps {
  readonly classId: number | null;
  readonly onClassChange: (id: number) => void;
  readonly subject: FLNSubject;
  readonly onSubjectChange: (s: FLNSubject) => void;
  readonly phase: FLNPhase;
  readonly onPhaseChange: (p: FLNPhase) => void;
  readonly selectedSkillKeys: string[];
  readonly onSelectedSkillKeysChange: (keys: string[]) => void;
  readonly classes: ClassConfig[];
  readonly students: Student[];
  readonly flnRecords: FLNPhaseRecord[];
  readonly schoolId?: string | undefined;
  readonly actor?: Actor | null | undefined;
}

/**
 * Interactive 10-skill FLN rubric spreadsheet organism delegating state/IO to useFln10Spreadsheet.
 */
export function FLN10SkillEntryPanel({
  classId,
  onClassChange,
  subject,
  onSubjectChange,
  phase,
  onPhaseChange,
  selectedSkillKeys,
  onSelectedSkillKeysChange,
  classes,
  students,
  flnRecords,
  schoolId,
  actor,
}: FLN10SkillEntryPanelProps) {
  const sheet = useFln10Spreadsheet({
    classId,
    subject,
    phase,
    selectedSkillKeys,
    students,
    flnRecords,
    schoolId,
    actor,
  });

  function toggleSkillSelection(skillKey: string) {
    const current =
      selectedSkillKeys.length > 0
        ? selectedSkillKeys
        : sheet.allSkills.map((s) => s.key);
    if (current.includes(skillKey)) {
      if (current.length <= 1) return;
      onSelectedSkillKeysChange(current.filter((k) => k !== skillKey));
    } else {
      onSelectedSkillKeysChange([...current, skillKey]);
    }
  }

  return (
    <section
      aria-label="FLN ১০-দক্ষতা ডেটা এন্ট্রি প্যানেল"
      className="rounded-2xl md:rounded-3xl border border-border bg-surface shadow-sm overflow-hidden"
    >
      <Fln10Toolbar
        classId={classId}
        onClassChange={onClassChange}
        subject={subject}
        onSubjectChange={onSubjectChange}
        phase={phase}
        onPhaseChange={onPhaseChange}
        classes={classes}
        allSkills={sheet.allSkills}
        activeSkills={sheet.activeSkills}
        onToggleSkill={toggleSkillSelection}
        onSelectAllSkills={() =>
          onSelectedSkillKeysChange(sheet.allSkills.map((s) => s.key))
        }
        studentQuery={sheet.studentQuery}
        onStudentQueryChange={sheet.setStudentQuery}
        showIncompleteOnly={sheet.showIncompleteOnly}
        onShowIncompleteOnlyChange={sheet.setShowIncompleteOnly}
        enteredCellsCount={sheet.enteredCellsCount}
        totalExpectedCells={sheet.totalExpectedCells}
        saving={sheet.saving}
        justSaved={sheet.justSaved}
        saveError={sheet.saveError}
        anyDirty={sheet.anyDirty}
        onFlushAndSave={sheet.flushSave}
        onFlush={sheet.flushSave}
      />

      {classId == null || sheet.filteredStudents.length === 0 ? (
        <div className="p-10 text-center text-sm text-text-secondary">
          {sheet.classStudents.length === 0
            ? "এই শ্রেণিতে কোনো শিক্ষার্থী নেই — শ্রেণি তালিকা থেকে শিক্ষার্থী যোগ করুন।"
            : "ফিল্টার অনুযায়ী কোনো শিক্ষার্থী পাওয়া যায়নি।"}
        </div>
      ) : (
        <div
          className="overflow-x-auto max-h-[520px] overflow-y-auto pb-2"
          tabIndex={0}
          role="region"
          aria-label="FLN ১০টি দক্ষতা নম্বর এন্ট্রি টেবিল"
        >
          <table
            className="w-full text-center border-collapse text-xs sm:text-sm"
            role="grid"
          >
            <thead className="bg-bd-green-900 text-white sticky top-0 z-10">
              <tr>
                <th
                  scope="col"
                  className="py-2.5 px-3 text-left font-semibold min-w-[140px] sm:min-w-[155px] align-middle"
                >
                  শিক্ষার্থী (রোল)
                </th>
                {sheet.activeSkills.map((st, idx) => (
                  <th
                    key={st.key}
                    scope="col"
                    className="py-2.5 px-2 font-semibold min-w-[96px] sm:min-w-[108px] align-top"
                  >
                    <div className="text-micro sm:text-xs leading-snug break-words">
                      {toBn(idx + 1)}. {st.label}
                    </div>
                    <div className="text-micro text-emerald-100/85 mt-1 font-normal tabular-nums whitespace-nowrap">
                      পূর্ণমান: {toBn(st.maxScore)}
                    </div>
                  </th>
                ))}
                <th
                  scope="col"
                  className="py-2.5 px-2.5 font-semibold min-w-[74px] align-middle whitespace-nowrap"
                >
                  মোট
                </th>
                <th
                  scope="col"
                  className="py-2.5 px-2.5 font-semibold min-w-[86px] align-middle whitespace-nowrap"
                >
                  কার্ড
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {sheet.filteredStudents.map((s, rowIndex) => (
                <Fln10StudentRow
                  key={s.id}
                  student={s}
                  rowIndex={rowIndex}
                  activeSkills={sheet.activeSkills}
                  studentEdits={sheet.cellEdits[s.id]}
                  rowStatus={sheet.rowSaveStatus[s.id]}
                  onCellChange={sheet.handleCellChange}
                  onKeyDown={sheet.handleKeyDown}
                  onBlurFlush={sheet.handleBlurFlush}
                  registerInputRef={sheet.registerInputRef}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-5 py-2.5 bg-surface-raised border-t border-border text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2">
        <span>
          বাংলা (০-৯) ও ইংরেজি (0-9) সংখ্যা গ্রহণযোগ্য • এন্টার/তীর কী দিয়ে দ্রুত
          নেভিগেট করুন
        </span>
        <span>স্বয়ংক্রিয় সংরক্ষণ সক্রিয় ({sheet.debounceMs}ms)</span>
      </div>
    </section>
  );
}

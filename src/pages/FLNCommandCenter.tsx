import { useState } from "react";
import { PageLoader } from "../components/atoms";
import { EmptyState } from "../components/molecules/EmptyState";
import { FLN10SkillEntryPanel } from "../components/organisms/FLN10SkillEntryPanel";
import { FlnCockpitHero } from "../components/organisms/FlnCockpitHero";
import { FlnPhaseProgressList } from "../components/organisms/FlnPhaseProgressList";
import { FlnSummaryStrip } from "../components/organisms/FlnSummaryStrip";
import { SkillGapHeatmapSection } from "../components/organisms/SkillGapHeatmapSection";
import { useFlnCockpitData } from "../hooks/useFlnCockpitData";
import { exportFlnReportXlsx } from "../lib/flnExport";
import { exportFlnGrowthXlsx } from "../lib/flnGrowthExport";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";

/**
 * Pure composition page for the FLN Command Center Cockpit.
 */
export default function FLNCommandCenter() {
  const [subject, setSubject] = useState<FLNSubject>("bangla");
  const [phase, setPhase] = useState<FLNPhase>("baseline");
  const [selectedSkillKeys, setSelectedSkillKeys] = useState<string[]>([]);
  const [exportingFln, setExportingFln] = useState(false);
  const [exportingGrowth, setExportingGrowth] = useState(false);

  const cockpit = useFlnCockpitData(subject, phase);

  const selectedClass =
    cockpit.classes.find((c) => c.id === cockpit.selectedClassId) ??
    cockpit.classes[0];

  const handleSubjectChange = (next: FLNSubject) => {
    setSubject(next);
    setSelectedSkillKeys([]);
  };

  const handleExportFln = async () => {
    if (!selectedClass) return;
    setExportingFln(true);
    try {
      await exportFlnReportXlsx({
        schoolName: cockpit.schoolName,
        classConfig: selectedClass,
        students: cockpit.students,
        flnRecords: cockpit.flnRecords,
        subject,
        phase,
      });
    } finally {
      setExportingFln(false);
    }
  };

  const handleExportGrowth = async () => {
    if (!selectedClass) return;
    setExportingGrowth(true);
    try {
      await exportFlnGrowthXlsx({
        schoolName: cockpit.schoolName,
        classConfig: selectedClass,
        students: cockpit.students,
        flnRecords: cockpit.flnRecords,
        subject,
      });
    } finally {
      setExportingGrowth(false);
    }
  };

  if (cockpit.loading) {
    return <PageLoader delayMs={150} text="FLN ককপিট লোড হচ্ছে…" />;
  }

  return (
    <div className="space-y-6 pb-8">
      <FlnCockpitHero
        classId={cockpit.selectedClassId}
        canExport={Boolean(selectedClass)}
        exporting={exportingFln}
        exportingGrowth={exportingGrowth}
        onExportFln={() => {
          void handleExportFln();
        }}
        onExportGrowth={() => {
          void handleExportGrowth();
        }}
      />

      <FlnSummaryStrip
        coverage={cockpit.coverage}
        totalStudents={cockpit.students.length}
      />

      {cockpit.classes.length === 0 ? (
        <EmptyState
          title="কোনো শ্রেণি কনফিগার করা নেই"
          description="সেটিংস বা শ্রেণি তালিকা থেকে শিক্ষার্থী যুক্ত করুন"
        />
      ) : (
        <>
          <FLN10SkillEntryPanel
            classId={cockpit.selectedClassId}
            onClassChange={cockpit.setSelectedClassId}
            subject={subject}
            onSubjectChange={handleSubjectChange}
            phase={phase}
            onPhaseChange={setPhase}
            selectedSkillKeys={selectedSkillKeys}
            onSelectedSkillKeysChange={setSelectedSkillKeys}
            classes={cockpit.classes}
            students={cockpit.students}
            flnRecords={cockpit.flnRecords}
            schoolId={cockpit.activeSchoolId}
          />

          <SkillGapHeatmapSection
            students={cockpit.students}
            flnRecords={cockpit.flnRecords}
            classes={cockpit.classes}
            subject={subject}
            onSubjectChange={handleSubjectChange}
            phase={phase}
            onPhaseChange={setPhase}
            selectedSkillKeys={selectedSkillKeys}
          />

          <FlnPhaseProgressList
            classProgress={cockpit.classProgress}
            selectedClassId={cockpit.selectedClassId}
            onSelectClass={cockpit.setSelectedClassId}
          />
        </>
      )}
    </div>
  );
}

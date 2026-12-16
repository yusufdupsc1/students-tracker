import type { Meta, StoryObj } from "@storybook/react";
import { ReportMarksTable } from "./ReportMarksTable";

const meta: Meta<typeof ReportMarksTable> = {
  title: "Molecules/ReportMarksTable",
  component: ReportMarksTable,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ReportMarksTable>;

export const SubjectMarksSummary: Story = {
  args: {
    classId: 3,
    rows: [
      {
        name: "বাংলা",
        full: 100,
        formativeFull: 30,
        summativeFull: 70,
        formativePct: 30,
        summativePct: 70,
        formativeOnly: false,
        formative: "28",
        summative: "60",
        obtained: "88",
        pct: "88.00",
        gpa: "5.00",
        grade: "A+",
        status: "Pass",
        remark: "অসাধারণ",
      },
      {
        name: "গণিত",
        full: 100,
        formativeFull: 30,
        summativeFull: 70,
        formativePct: 30,
        summativePct: 70,
        formativeOnly: false,
        formative: "24",
        summative: "50",
        obtained: "74",
        pct: "74.00",
        gpa: "4.00",
        grade: "A",
        status: "Pass",
        remark: "উত্তম",
      },
      {
        name: "ইংরেজি",
        full: 100,
        formativeFull: 30,
        summativeFull: 70,
        formativePct: 30,
        summativePct: 70,
        formativeOnly: false,
        formative: "10",
        summative: "20",
        obtained: "30",
        pct: "30.00",
        gpa: "0.00",
        grade: "F",
        status: "Fail",
        remark: "নিবিড় চর্চা প্রয়োজন",
      },
    ],
  },
};

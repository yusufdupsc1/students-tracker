import type { Meta, StoryObj } from "@storybook/react";
import { ReportGradeLegend } from "./ReportGradeLegend";

const meta: Meta<typeof ReportGradeLegend> = {
  title: "Molecules/ReportGradeLegend",
  component: ReportGradeLegend,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ReportGradeLegend>;

export const BangladeshPrimaryScale: Story = {
  args: {
    scale: [
      {
        schoolId: "school",
        minPercent: 80,
        gpa: 5,
        grade: "A+",
        remark: "অসাধারণ",
      },
      {
        schoolId: "school",
        minPercent: 70,
        gpa: 4,
        grade: "A",
        remark: "অতি উত্তম",
      },
      {
        schoolId: "school",
        minPercent: 60,
        gpa: 3.5,
        grade: "A-",
        remark: "উত্তম",
      },
      {
        schoolId: "school",
        minPercent: 50,
        gpa: 3,
        grade: "B",
        remark: "ভালো",
      },
      {
        schoolId: "school",
        minPercent: 40,
        gpa: 2,
        grade: "C",
        remark: "সন্তোষজনক",
      },
      { schoolId: "school", minPercent: 33, gpa: 1, grade: "D", remark: "পাস" },
      {
        schoolId: "school",
        minPercent: 0,
        gpa: 0,
        grade: "F",
        remark: "চেষ্টা প্রয়োজন",
      },
    ],
  },
};

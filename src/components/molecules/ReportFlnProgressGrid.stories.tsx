import type { Meta, StoryObj } from "@storybook/react";
import { ReportFlnProgressGrid } from "./ReportFlnProgressGrid";

const meta: Meta<typeof ReportFlnProgressGrid> = {
  title: "Molecules/ReportFlnProgressGrid",
  component: ReportFlnProgressGrid,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ReportFlnProgressGrid>;

export const ThreePhaseProgress: Story = {
  args: {
    flnPhaseAvgs: {
      baseline: { bangla: 52.5, math: 48.0, english: 55.0 },
      midline: { bangla: 74.0, math: 68.5, english: 70.0 },
      endline: { bangla: 86.0, math: 82.0, english: 84.5 },
    },
  },
};

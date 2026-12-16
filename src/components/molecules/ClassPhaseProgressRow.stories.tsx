import type { Meta, StoryObj } from "@storybook/react";
import { ClassPhaseProgressRow } from "./ClassPhaseProgressRow";

const meta: Meta<typeof ClassPhaseProgressRow> = {
  title: "Molecules/ClassPhaseProgressRow",
  component: ClassPhaseProgressRow,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ClassPhaseProgressRow>;

export const SelectedClassRow: Story = {
  args: {
    id: 1,
    name: "প্রথম",
    total: 35,
    baseline: 32,
    midline: 28,
    endline: 14,
    selected: true,
    onSelect: () => {},
  },
};

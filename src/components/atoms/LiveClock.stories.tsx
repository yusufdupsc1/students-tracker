import type { Meta, StoryObj } from "@storybook/react";
import { LiveClock } from "./LiveClock";

const meta: Meta<typeof LiveClock> = {
  title: "Atoms/LiveClock",
  component: LiveClock,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof LiveClock>;

export const FixedSnapshotTime: Story = {
  args: {
    initialDate: new Date("2026-12-01T10:30:45Z"),
    intervalMs: 60000,
  },
};

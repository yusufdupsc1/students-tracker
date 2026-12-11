import type { Meta, StoryObj } from "@storybook/react";
import { AttendanceStatusGroup } from "./AttendanceStatusGroup";

const meta: Meta<typeof AttendanceStatusGroup> = {
  title: "Molecules/AttendanceStatusGroup",
  component: AttendanceStatusGroup,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof AttendanceStatusGroup>;

export const PresentSelected: Story = {
  args: {
    status: "present",
    studentName: "মেঘনা আক্তার",
    onSelect: () => {},
  },
};

export const LeaveSelected: Story = {
  args: {
    status: "leave",
    studentName: "তানভীর হাসান",
    onSelect: () => {},
  },
};

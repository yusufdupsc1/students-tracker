import type { Meta, StoryObj } from "@storybook/react";
import { ToastViewport } from "./ToastViewport";

const meta: Meta<typeof ToastViewport> = {
  title: "Molecules/ToastViewport",
  component: ToastViewport,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="min-h-[140px] relative">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ToastViewport>;

export const StackedToasts: Story = {
  args: {
    toasts: [
      {
        id: 1,
        message: "প্রথম শ্রেণির নম্বর সংরক্ষিত",
        type: "success",
        durationMs: 4000,
        createdAt: 1700000000000,
      },
      {
        id: 2,
        message: "পরিবর্তন বাতিল করতে পারেন",
        type: "undo",
        actionLabel: "পূর্বাবস্থায় আনুন",
        onAction: () => {},
        durationMs: 6000,
        createdAt: 1700000001000,
      },
    ],
    onAction: () => {},
  },
};

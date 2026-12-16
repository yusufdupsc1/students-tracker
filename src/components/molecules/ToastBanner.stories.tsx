import type { Meta, StoryObj } from "@storybook/react";
import { ToastBanner } from "./ToastBanner";

const meta: Meta<typeof ToastBanner> = {
  title: "Molecules/ToastBanner",
  component: ToastBanner,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ToastBanner>;

export const SuccessToast: Story = {
  args: {
    message: "দৈনিক উপস্থিতি সংরক্ষিত হয়েছে ✓",
    type: "success",
  },
};

export const UndoToast: Story = {
  args: {
    message: "শিক্ষার্থী তালিকা থেকে সরানো হয়েছে",
    type: "undo",
    actionLabel: "পূর্বাবস্থায় আনুন",
    durationMs: 6000,
    onAction: () => {},
  },
};

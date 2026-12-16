import type { Meta, StoryObj } from "@storybook/react";
import { ModalDialog } from "./ModalDialog";

const meta: Meta<typeof ModalDialog> = {
  title: "Molecules/ModalDialog",
  component: ModalDialog,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ModalDialog>;

export const AccessibleBengaliDialog: Story = {
  args: {
    isOpen: true,
    onClose: () => {},
    labelledBy: "story-dialog-title",
    title: "ব্যাচ প্রিন্ট নিশ্চিতকরণ",
    children: (
      <p className="text-body-sm text-text-secondary">
        সকল নির্বাচিত শিক্ষার্থীর দুই-পৃষ্ঠার A4 ফলাফল কার্ড প্রিন্ট করার জন্য প্রস্তুত করা
        হয়েছে।
      </p>
    ),
  },
};

import type { Meta, StoryObj } from "@storybook/react";
import { ConflictResolverDialog } from "./ConflictResolverDialog";

const meta: Meta<typeof ConflictResolverDialog> = {
  title: "Molecules/ConflictResolverDialog",
  component: ConflictResolverDialog,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ConflictResolverDialog>;

export const OpenComparison: Story = {
  args: {
    isOpen: true,
    entityNameBn: "মেঘনা আক্তার (রোল ১)",
    fieldLabelBn: "বাংলা নম্বর",
    localVersion: {
      labelBn: "আমার ডিভাইস",
      authorBn: "সহকারী শিক্ষক",
      timestampBn: "১০:১৫",
      value: 44,
    },
    remoteVersion: {
      labelBn: "সার্ভার কপি",
      authorBn: "প্রধান শিক্ষক",
      timestampBn: "১০:১৮",
      value: 47,
    },
    onResolve: () => {},
    onClose: () => {},
  },
};

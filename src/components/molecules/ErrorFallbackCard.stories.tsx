import type { Meta, StoryObj } from "@storybook/react";
import { ConflictError } from "../../lib/errors";
import { ErrorFallbackCard } from "./ErrorFallbackCard";

const meta: Meta<typeof ErrorFallbackCard> = {
  title: "Molecules/ErrorFallbackCard",
  component: ErrorFallbackCard,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ErrorFallbackCard>;

export const ConflictFallback: Story = {
  args: {
    error: new ConflictError({
      code: "VERSION_CONFLICT",
      userMessage: {
        bn: "এই শিক্ষার্থীর তথ্য অন্য একটি ডিভাইস থেকে আপডেট হয়েছে।",
        en: "Concurrent modification detected.",
      },
    }),
    routeName: "report-card",
    onRetry: () => {},
    onDashboard: () => {},
    onBackupDownload: () => {},
  },
};

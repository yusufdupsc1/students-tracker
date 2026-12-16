import type { Meta, StoryObj } from "@storybook/react";
import { FlnSummaryCard } from "./FlnSummaryCard";

const meta: Meta<typeof FlnSummaryCard> = {
  title: "Molecules/FlnSummaryCard",
  component: FlnSummaryCard,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof FlnSummaryCard>;

export const MasteryKpiCard: Story = {
  args: {
    label: "মূল্যায়িত শিক্ষার্থী",
    value: "২৮/৩২",
    subtitle: "নির্বাচিত বিষয় ও পর্যায়ে মূল্যায়ন সম্পন্ন",
    tone: "accent",
    valueClassName: "text-accent",
  },
};

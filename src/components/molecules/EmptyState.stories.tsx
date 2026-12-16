import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "../atoms/Button";
import { EmptyState } from "./EmptyState";

const meta: Meta<typeof EmptyState> = {
  title: "Molecules/EmptyState",
  component: EmptyState,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof EmptyState>;

export const NoStudentsFound: Story = {
  args: {
    icon: "📚",
    title: "এই শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি",
    description:
      "নতুন শিক্ষার্থী যুক্ত করতে নিচের বোতামে ক্লিক করুন অথবা Excel ফাইল ইমপোর্ট করুন।",
    action: <Button variant="primary">শিক্ষার্থী যোগ করুন</Button>,
  },
};

import type { Meta, StoryObj } from "@storybook/react";
import { AchievementBadge, Badge } from "./Badge";

const meta: Meta<typeof Badge> = {
  title: "Atoms/Badge",
  component: Badge,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof Badge>;

export const SemanticTones: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge tone="success">উত্তীর্ণ (Pass)</Badge>
      <Badge tone="warning">অপেক্ষমাণ (Pending)</Badge>
      <Badge tone="danger">ঝুঁকিপূর্ণ (&lt;৪০%)</Badge>
      <Badge tone="info">মিডলাইন</Badge>
      <Badge tone="accent">প্রাথমিক বিদ্যালয়</Badge>
      <Badge tone="neutral">সাধারণ</Badge>
    </div>
  ),
};

export const AcademicAchievement: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <AchievementBadge grade="A+" gpa={5.0} />
      <AchievementBadge grade="A" gpa={4.0} />
      <AchievementBadge grade="B" gpa={3.0} />
      <AchievementBadge grade="C" gpa={2.0} />
      <AchievementBadge grade="F" gpa={0.0} />
    </div>
  ),
};

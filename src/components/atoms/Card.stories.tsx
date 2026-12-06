import type { Meta, StoryObj } from "@storybook/react";
import { Card } from "./Card";

const meta: Meta<typeof Card> = {
  title: "Atoms/Card",
  component: Card,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof Card>;

export const DefaultSurface: Story = {
  args: {
    tone: "default",
    padding: "md",
    children: (
      <div>
        <h3 className="font-heading font-bold text-text-primary">
          প্রথম শ্রেণি — বাংলা
        </h3>
        <p className="text-body-sm text-text-secondary mt-1">
          মোট ৩২ জন শিক্ষার্থীর মূল্যায়ন সম্পন্ন হয়েছে।
        </p>
      </div>
    ),
  },
};

export const AccentAndDangerTones: Story = {
  render: () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Card tone="accent" padding="md">
        <p className="font-heading font-bold text-accent">
          অর্জিত লক্ষ্যমাত্রা ৮৮%
        </p>
      </Card>
      <Card tone="danger" padding="md">
        <p className="font-heading font-bold text-danger">
          রিমিডিয়াল প্রয়োজন ৫ জন
        </p>
      </Card>
    </div>
  ),
};

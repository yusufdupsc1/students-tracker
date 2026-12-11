import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "./Button";

const meta: Meta<typeof Button> = {
  title: "Atoms/Button",
  component: Button,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof Button>;

export const PrimaryBengali: Story = {
  args: {
    variant: "primary",
    size: "md",
    children: "নম্বর সংরক্ষণ করুন",
  },
};

export const Secondary: Story = {
  args: {
    variant: "secondary",
    size: "md",
    children: "বাতিল করুন",
  },
};

export const Danger: Story = {
  args: {
    variant: "danger",
    size: "md",
    children: "শিক্ষার্থী মুছুন",
  },
};

export const DisabledState: Story = {
  args: {
    variant: "primary",
    disabled: true,
    children: "সংরক্ষণ হচ্ছে…",
  },
};

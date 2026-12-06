import type { Meta, StoryObj } from "@storybook/react";
import { AppLogo } from "./AppLogo";
import { AppLogoMark } from "./AppLogoMark";

const meta: Meta<typeof AppLogo> = {
  title: "Atoms/AppLogo",
  component: AppLogo,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof AppLogo>;

export const HorizontalLockup: Story = {
  args: {
    size: 40,
    subtitle: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
  },
};

export const MarkOnly: Story = {
  render: () => <AppLogoMark size={48} />,
};

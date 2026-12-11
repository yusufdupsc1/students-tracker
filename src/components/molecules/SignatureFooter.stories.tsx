import type { Meta, StoryObj } from "@storybook/react";
import { SignatureFooter } from "./SignatureFooter";

const meta: Meta<typeof SignatureFooter> = {
  title: "Molecules/SignatureFooter",
  component: SignatureFooter,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof SignatureFooter>;

export const OfficialSignatures: Story = {
  args: {
    classTeacherName: "মিসেস রুমানা আক্তার",
    headTeacherName: "জনাব কামাল উদ্দিন",
  },
};

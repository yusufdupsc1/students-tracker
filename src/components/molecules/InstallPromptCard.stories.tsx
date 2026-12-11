import type { Meta, StoryObj } from "@storybook/react";
import { InstallPromptCard } from "./InstallPromptCard";

const meta: Meta<typeof InstallPromptCard> = {
  title: "Molecules/InstallPromptCard",
  component: InstallPromptCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="min-h-[180px] relative">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof InstallPromptCard>;

export const VisibleInstallBanner: Story = {
  args: {
    visible: true,
    onInstall: () => {},
    onDismiss: () => {},
  },
};

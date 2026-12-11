import type { Meta, StoryObj } from "@storybook/react";
import { OfflineBanner } from "./OfflineBanner";

const meta: Meta<typeof OfflineBanner> = {
  title: "Molecules/OfflineBanner",
  component: OfflineBanner,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof OfflineBanner>;

export const OfflineState: Story = {
  args: {
    isOffline: true,
    pendingOutboxCount: 2,
    onDismiss: () => {},
  },
};

export const DeadLetterAlert: Story = {
  args: {
    isOffline: false,
    pendingOutboxCount: 1,
    deadLetterCount: 2,
    onRetrySync: () => {},
    onInspectDetails: () => {},
  },
};

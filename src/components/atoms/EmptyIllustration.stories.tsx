import type { Meta, StoryObj } from "@storybook/react";
import { EmptyIllustration } from "./EmptyIllustration";

const meta: Meta<typeof EmptyIllustration> = {
  title: "Atoms/EmptyIllustration",
  component: EmptyIllustration,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof EmptyIllustration>;

export const TokenizedSvg: Story = {};

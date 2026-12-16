import type { Meta, StoryObj } from "@storybook/react";
import { DarkModeToggle } from "./DarkModeToggle";

const meta: Meta<typeof DarkModeToggle> = {
  title: "Molecules/DarkModeToggle",
  component: DarkModeToggle,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof DarkModeToggle>;

export const InteractiveToggle: Story = {};

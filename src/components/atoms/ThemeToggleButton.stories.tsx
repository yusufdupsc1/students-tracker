import type { Meta, StoryObj } from "@storybook/react";
import { ThemeToggleButton } from "./ThemeToggleButton";

const meta: Meta<typeof ThemeToggleButton> = {
  title: "Atoms/ThemeToggleButton",
  component: ThemeToggleButton,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ThemeToggleButton>;

export const LightModeButton: Story = {
  args: {
    dark: false,
    onToggle: () => {},
  },
};

export const DarkModeButton: Story = {
  args: {
    dark: true,
    onToggle: () => {},
  },
};

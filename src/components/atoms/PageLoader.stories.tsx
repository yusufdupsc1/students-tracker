import type { Meta, StoryObj } from "@storybook/react";
import PageLoader from "./PageLoader";

const meta: Meta<typeof PageLoader> = {
  title: "Atoms/PageLoader",
  component: PageLoader,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof PageLoader>;

export const DefaultBengali: Story = {
  args: {
    text: "ডেটা লোড হচ্ছে…",
  },
};

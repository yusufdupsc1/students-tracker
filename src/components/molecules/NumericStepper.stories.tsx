import type { Meta, StoryObj } from "@storybook/react";
import { NumericStepper } from "./NumericStepper";

const meta: Meta<typeof NumericStepper> = {
  title: "Molecules/NumericStepper",
  component: NumericStepper,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof NumericStepper>;

export const BanglaMarkInput: Story = {
  args: {
    value: 42,
    min: 0,
    max: 50,
    step: 1,
    largeStep: 5,
    label: "বাংলা প্রাপ্ত নম্বর",
    onChange: () => {},
  },
};

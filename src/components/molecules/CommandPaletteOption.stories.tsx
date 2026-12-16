import type { Meta, StoryObj } from "@storybook/react";
import { SparklesIcon } from "../atoms/Icons";
import { CommandPaletteOption } from "./CommandPaletteOption";

const meta: Meta<typeof CommandPaletteOption> = {
  title: "Molecules/CommandPaletteOption",
  component: CommandPaletteOption,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div role="listbox" aria-label="কমান্ড তালিকা">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CommandPaletteOption>;

export const ActiveCommand: Story = {
  args: {
    id: "cmd-fln",
    label: "FLN ককপিট",
    desc: "মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ",
    icon: <SparklesIcon size={17} />,
    active: true,
    onSelect: () => {},
    onHover: () => {},
  },
};

export const StudentQuickMatch: Story = {
  args: {
    id: "cmd-student-1",
    label: "রোল ১ — মেঘনা আক্তার (ক্লাস ১)",
    active: false,
    onSelect: () => {},
    onHover: () => {},
  },
};

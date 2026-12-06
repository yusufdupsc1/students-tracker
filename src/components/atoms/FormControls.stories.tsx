import type { Meta, StoryObj } from "@storybook/react";
import { FormLabel, SelectInput, TextInput } from "./FormControls";

const meta: Meta<typeof TextInput> = {
  title: "Atoms/FormControls",
  component: TextInput,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof TextInput>;

export const StudentInputsBengali: Story = {
  render: () => (
    <div className="space-y-4 max-w-sm">
      <div>
        <FormLabel htmlFor="story-student-name">শিক্ষার্থীর পূর্ণ নাম</FormLabel>
        <TextInput
          id="story-student-name"
          defaultValue="মেঘনা আক্তার"
          placeholder="নাম লিখুন"
        />
      </div>
      <div>
        <FormLabel htmlFor="story-class-select">শ্রেণি নির্বাচন</FormLabel>
        <SelectInput id="story-class-select" defaultValue="1">
          <option value="1">প্রথম শ্রেণি</option>
          <option value="2">দ্বিতীয় শ্রেণি</option>
          <option value="3">তৃতীয় শ্রেণি</option>
        </SelectInput>
      </div>
    </div>
  ),
};

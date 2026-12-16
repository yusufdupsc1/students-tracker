import type { Meta, StoryObj } from "@storybook/react";
import { VirtualList } from "./VirtualList";

const meta: Meta<typeof VirtualList> = {
  title: "Molecules/VirtualList",
  component: VirtualList,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<
  typeof VirtualList<{ id: number; name: string; roll: number }>
>;

export const StudentFeed: Story = {
  args: {
    items: [
      { id: 1, roll: 1, name: "মেঘনা আক্তার" },
      { id: 2, roll: 2, name: "তানভীর হাসান" },
      { id: 3, roll: 3, name: "সাদিয়া ইসলাম" },
    ],
    itemHeight: 48,
    keyExtractor: (item) => item.id,
    renderItem: (item) => (
      <div
        role="article"
        className="px-3 py-2.5 border-b border-border text-body-sm font-medium text-text-primary"
      >
        রোল {item.roll} — {item.name}
      </div>
    ),
  },
};

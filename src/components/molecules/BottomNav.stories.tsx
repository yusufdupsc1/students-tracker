import type { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import { BottomNav } from "./BottomNav";

const meta: Meta<typeof BottomNav> = {
  title: "Molecules/BottomNav",
  component: BottomNav,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={["/app"]}>
        <div className="min-h-[84px] relative">
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof BottomNav>;

export const WithOutboxBadge: Story = {
  args: {
    onMoreClick: () => {},
    isMoreOpen: false,
    outboxCount: 4,
  },
};

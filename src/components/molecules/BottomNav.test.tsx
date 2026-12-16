import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BottomNav } from "./BottomNav";

describe("BottomNav", () => {
  it("renders all 5 primary navigation items adhering to cognitive limit", () => {
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <BottomNav onMoreClick={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByText("ড্যাশবোর্ড")).toBeInTheDocument();
    expect(screen.getByText("তালিকা")).toBeInTheDocument();
    expect(screen.getByText("নম্বর এন্ট্রি")).toBeInTheDocument();
    expect(screen.getByText("ফলাফল")).toBeInTheDocument();
    expect(screen.getByText("আরও")).toBeInTheDocument();
  });

  it("calls onMoreClick when more button is tapped", () => {
    const handleMore = vi.fn();
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <BottomNav onMoreClick={handleMore} />
      </MemoryRouter>,
    );

    const moreBtn = screen.getByRole("button", { name: /আরও মেনু খুলুন/ });
    fireEvent.click(moreBtn);
    expect(handleMore).toHaveBeenCalledTimes(1);
  });

  it("displays pending outbox badge when outboxCount > 0", () => {
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <BottomNav onMoreClick={vi.fn()} outboxCount={5} />
      </MemoryRouter>,
    );

    expect(screen.getByText("5")).toBeInTheDocument();
  });
});

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { VirtualList } from "./VirtualList";

describe("VirtualList", () => {
  it("renders normal DOM elements when items length is <= threshold (100)", () => {
    const items = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      name: `Student ${i + 1}`,
    }));

    render(
      <VirtualList
        items={items}
        itemHeight={50}
        threshold={100}
        renderItem={(item) => <div data-testid="student-row">{item.name}</div>}
        keyExtractor={(item) => item.id}
      />,
    );

    const rendered = screen.getAllByTestId("student-row");
    expect(rendered).toHaveLength(30);
  });

  it("renders a virtualized slice when items length > threshold", () => {
    const items = Array.from({ length: 150 }, (_, i) => ({
      id: i + 1,
      name: `Student ${i + 1}`,
    }));

    render(
      <VirtualList
        items={items}
        itemHeight={50}
        containerHeight={500}
        threshold={100}
        renderItem={(item) => <div data-testid="student-row">{item.name}</div>}
        keyExtractor={(item) => item.id}
      />,
    );

    const rendered = screen.getAllByTestId("student-row");
    // With containerHeight 500, itemHeight 50, and overscan 5, visibleCount is ceil(500/50) + 10 = 20
    expect(rendered.length).toBeLessThan(150);
    expect(rendered.length).toBeGreaterThan(0);
  });
});

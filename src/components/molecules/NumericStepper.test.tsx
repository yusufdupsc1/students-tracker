import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NumericStepper } from "./NumericStepper";

describe("NumericStepper", () => {
  it("renders with initial value formatted in Bengali numerals", () => {
    render(
      <NumericStepper
        value={42}
        onChange={vi.fn()}
        min={0}
        max={50}
        label="নম্বর"
      />,
    );
    const input = screen.getByRole("spinbutton");
    expect(input).toHaveValue("৪২");
    expect(input).toHaveAttribute("aria-valuemin", "0");
    expect(input).toHaveAttribute("aria-valuemax", "50");
    expect(input).toHaveAttribute("aria-valuenow", "42");
  });

  it("increments value on plus button click", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={42}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const plusBtn = screen.getByLabelText(/বাড়ান/);
    fireEvent.click(plusBtn);
    expect(handleChange).toHaveBeenCalledWith(43);
  });

  it("decrements value on minus button click", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={42}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const minusBtn = screen.getByLabelText(/কমান/);
    fireEvent.click(minusBtn);
    expect(handleChange).toHaveBeenCalledWith(41);
  });

  it("clamps to maximum value", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={50}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const plusBtn = screen.getByLabelText(/বাড়ান/);
    expect(plusBtn).toBeDisabled();
  });

  it("clamps to minimum value", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={0}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const minusBtn = screen.getByLabelText(/কমান/);
    expect(minusBtn).toBeDisabled();
  });

  it("handles keyboard ArrowUp and ArrowDown navigation", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={25}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(handleChange).toHaveBeenCalledWith(26);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(handleChange).toHaveBeenCalledWith(24);
  });

  it("handles keyboard PageUp (+5) and PageDown (-5)", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={25}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
        largeStep={5}
      />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.keyDown(input, { key: "PageUp" });
    expect(handleChange).toHaveBeenCalledWith(30);

    fireEvent.keyDown(input, { key: "PageDown" });
    expect(handleChange).toHaveBeenCalledWith(20);
  });

  it("handles Home and End keys for min and max bounds", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper value={25} onChange={handleChange} min={0} max={50} />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.keyDown(input, { key: "Home" });
    expect(handleChange).toHaveBeenCalledWith(0);

    fireEvent.keyDown(input, { key: "End" });
    expect(handleChange).toHaveBeenCalledWith(50);
  });

  it("parses direct Bengali numeral input typing", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper value={null} onChange={handleChange} min={0} max={50} />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.change(input, { target: { value: "৪৮" } });
    expect(handleChange).toHaveBeenCalledWith(48);
  });

  it("increments only once on mouseDown + mouseUp + click", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper
        value={10}
        onChange={handleChange}
        min={0}
        max={50}
        step={1}
      />,
    );
    const plusBtn = screen.getByLabelText(/বাড়ান/);

    fireEvent.mouseDown(plusBtn);
    fireEvent.mouseUp(plusBtn);
    fireEvent.click(plusBtn);
    expect(handleChange).toHaveBeenCalledTimes(1);
    expect(handleChange).toHaveBeenCalledWith(11);
  });

  it("allows typing decimal numbers without stripping trailing dot", () => {
    const handleChange = vi.fn();
    render(
      <NumericStepper value={12} onChange={handleChange} min={0} max={50} />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.change(input, { target: { value: "১২." } });
    expect(input).toHaveValue("১২.");
    fireEvent.change(input, { target: { value: "১২.৫" } });
    expect(handleChange).toHaveBeenCalledWith(12.5);
  });
});

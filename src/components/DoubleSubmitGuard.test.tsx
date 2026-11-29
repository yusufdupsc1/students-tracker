import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useInFlightAction, usePrintAction } from "../hooks/useInFlightAction";

function ActionButtonHarness({
  onSave,
  onDelete,
}: {
  onSave: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const saveAction = useInFlightAction(onSave);
  const deleteAction = useInFlightAction(onDelete);
  const printAction = usePrintAction(300);

  return (
    <div>
      <button
        type="button"
        disabled={saveAction.inFlight}
        onClick={() => void saveAction.run()}
      >
        সংরক্ষণ করুন
      </button>
      <button
        type="button"
        disabled={deleteAction.inFlight}
        onClick={() => void deleteAction.run()}
      >
        মুছুন
      </button>
      <button
        type="button"
        disabled={printAction.inFlight}
        onClick={() => void printAction.run()}
      >
        প্রিন্ট করুন
      </button>
    </div>
  );
}

describe("UI double-click & double-submit protection", () => {
  it("invokes save, delete, and print only once on rapid double-clicks", async () => {
    let resolveSave!: () => void;
    let resolveDelete!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolveSave = r;
        }),
    );
    const onDelete = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolveDelete = r;
        }),
    );
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    try {
      render(<ActionButtonHarness onSave={onSave} onDelete={onDelete} />);

      const saveBtn = screen.getByRole("button", { name: "সংরক্ষণ করুন" });
      const deleteBtn = screen.getByRole("button", { name: "মুছুন" });
      const printBtn = screen.getByRole("button", { name: "প্রিন্ট করুন" });

      fireEvent.click(saveBtn);
      fireEvent.click(saveBtn);
      fireEvent.click(saveBtn);
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(saveBtn).toBeDisabled();

      fireEvent.click(deleteBtn);
      fireEvent.click(deleteBtn);
      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(deleteBtn).toBeDisabled();

      fireEvent.click(printBtn);
      fireEvent.click(printBtn);
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(printBtn).toBeDisabled();

      resolveSave();
      resolveDelete();
    } finally {
      printSpy.mockRestore();
    }
  });
});

import { describe, it, expect } from "vitest";
import {
  handleKeyboardNavigation,
  parseCellInput,
  validateCellValue,
  getNextCellCoordinate,
  createCellId,
  parseCellId,
  type CellCoordinate,
  type SpreadsheetDimensions,
} from "../lib/spreadsheet";
import { parseLocalizedNumber } from "../lib/numerals";

describe("Spreadsheet utilities", () => {
  describe("parseLocalizedNumber", () => {
    it("parses English digits", () => {
      expect(parseLocalizedNumber("45")).toBe(45);
      expect(parseLocalizedNumber("45.5")).toBe(45.5);
    });

    it("parses Bengali digits", () => {
      expect(parseLocalizedNumber("৪৫")).toBe(45);
      expect(parseLocalizedNumber("৪৫.৫")).toBe(45.5);
    });

    it("parses mixed Bengali digits with text", () => {
      expect(parseLocalizedNumber(" roll ১২ ")).toBe(12);
    });

    it("returns NaN for non-numeric input", () => {
      expect(Number.isNaN(parseLocalizedNumber("abc"))).toBe(true);
    });

    it("returns NaN for empty string", () => {
      expect(Number.isNaN(parseLocalizedNumber(""))).toBe(true);
    });
  });

  describe("parseCellInput", () => {
    it("returns null for empty string", () => {
      expect(parseCellInput("")).toBeNull();
    });

    it("returns null for invalid input", () => {
      expect(parseCellInput("abc")).toBeNull();
    });

    it("parses English digits", () => {
      expect(parseCellInput("45")).toBe(45);
    });

    it("parses Bengali digits", () => {
      expect(parseCellInput("৪৫")).toBe(45);
    });
  });

  describe("validateCellValue", () => {
    it("allows empty when allowEmpty is true", () => {
      const result = validateCellValue("", {
        min: 0,
        max: 100,
        allowEmpty: true,
      });
      expect(result.isValid).toBe(true);
    });

    it("rejects empty when allowEmpty is false", () => {
      const result = validateCellValue("", {
        min: 0,
        max: 100,
        allowEmpty: false,
      });
      expect(result.isValid).toBe(false);
    });

    it("rejects values below min", () => {
      const result = validateCellValue("-5", { min: 0, max: 100 });
      expect(result.isValid).toBe(false);
    });

    it("rejects Bengali digits below min", () => {
      const result = validateCellValue("৫", { min: 10, max: 100 });
      expect(result.isValid).toBe(false);
    });

    it("warns values above max", () => {
      const result = validateCellValue("১৫০", { min: 0, max: 100 });
      expect(result.isValid).toBe(false);
    });

    it("accepts valid values", () => {
      const result = validateCellValue("৪৫", { min: 0, max: 100 });
      expect(result.isValid).toBe(true);
    });

    it("rejects non-numeric input", () => {
      const result = validateCellValue("abc", { min: 0, max: 100 });
      expect(result.isValid).toBe(false);
    });
  });

  describe("getNextCellCoordinate", () => {
    const dims: SpreadsheetDimensions = { rowCount: 5, colCount: 3 };

    it("moves down", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 1 }, dims, "down"),
      ).toEqual({ rowIndex: 1, colIndex: 1 });
    });

    it("moves up", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 2, colIndex: 1 }, dims, "up"),
      ).toEqual({ rowIndex: 1, colIndex: 1 });
    });

    it("moves right", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 0 }, dims, "right"),
      ).toEqual({ rowIndex: 0, colIndex: 1 });
    });

    it("moves left", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 1 }, dims, "left"),
      ).toEqual({ rowIndex: 0, colIndex: 0 });
    });

    it("clamps row at bottom", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 4, colIndex: 1 }, dims, "down"),
      ).toEqual({ rowIndex: 4, colIndex: 1 });
    });

    it("clamps row at top", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 1 }, dims, "up"),
      ).toEqual({ rowIndex: 0, colIndex: 1 });
    });

    it("clamps col at right edge", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 2 }, dims, "right"),
      ).toEqual({ rowIndex: 0, colIndex: 2 });
    });

    it("clamps col at left edge", () => {
      expect(
        getNextCellCoordinate({ rowIndex: 0, colIndex: 0 }, dims, "left"),
      ).toEqual({ rowIndex: 0, colIndex: 0 });
    });
  });

  describe("createCellId and parseCellId", () => {
    it("creates and parses cell id", () => {
      const id = createCellId(2, 3, "fln");
      expect(id).toBe("fln-2-3");
      const parsed = parseCellId(id);
      expect(parsed).toEqual({ rowIndex: 2, colIndex: 3 });
    });

    it("returns null for invalid id", () => {
      expect(parseCellId("invalid")).toBeNull();
    });
  });
});

function makeKeyEvent(
  key: string,
  shiftKey = false,
): React.KeyboardEvent<HTMLInputElement> {
  return {
    key,
    shiftKey,
    preventDefault: () => {},
    stopPropagation: () => {},
    target: { value: "" } as HTMLInputElement,
    currentTarget: { value: "" } as HTMLInputElement,
    bubbles: false,
    cancelable: true,
    defaultPrevented: false,
    eventPhase: 0,
    type: "keydown",
    timeStamp: 0,
    isTrusted: false,
    detail: 0,
    view: window as unknown as Window,
    which: 0,
    charCode: 0,
    keyCode: 0,
    location: 0,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    repeat: false,
    locale: "",
    isComposing: false,
    getModifierState: () => false,
    initKeyboardEvent: () => {},
    persist: () => {},
    isDefaultPrevented: () => false,
    isPropagationStopped: () => false,
    isImmediatePropagationStopped: () => false,
    nativeEvent: new KeyboardEvent("keydown", { key, shiftKey }),
  } as unknown as React.KeyboardEvent<HTMLInputElement>;
}

describe("handleKeyboardNavigation", () => {
  const dims: SpreadsheetDimensions = { rowCount: 5, colCount: 3 };

  it("Enter moves down to next row same column", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("Enter");
    handleKeyboardNavigation(
      event,
      { rowIndex: 1, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 2, colIndex: 1 }]);
  });

  it("Tab moves right across columns", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("Tab");
    handleKeyboardNavigation(
      event,
      { rowIndex: 0, colIndex: 0 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 0, colIndex: 1 }]);
  });

  it("Shift+Tab moves left across columns", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("Tab", true);
    handleKeyboardNavigation(
      event,
      { rowIndex: 0, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 0, colIndex: 0 }]);
  });

  it("ArrowDown moves down", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("ArrowDown");
    handleKeyboardNavigation(
      event,
      { rowIndex: 1, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 2, colIndex: 1 }]);
  });

  it("ArrowUp moves up", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("ArrowUp");
    handleKeyboardNavigation(
      event,
      { rowIndex: 2, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 1, colIndex: 1 }]);
  });

  it("ArrowRight moves right", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("ArrowRight");
    handleKeyboardNavigation(
      event,
      { rowIndex: 0, colIndex: 0 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 0, colIndex: 1 }]);
  });

  it("ArrowLeft moves left", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("ArrowLeft");
    handleKeyboardNavigation(
      event,
      { rowIndex: 0, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 0, colIndex: 0 }]);
  });

  it("Escape navigates to current cell", () => {
    const navigated: CellCoordinate[] = [];
    const event = makeKeyEvent("Escape");
    handleKeyboardNavigation(
      event,
      { rowIndex: 1, colIndex: 1 },
      dims,
      (coord) => navigated.push(coord),
    );
    expect(navigated).toEqual([{ rowIndex: 1, colIndex: 1 }]);
  });
});

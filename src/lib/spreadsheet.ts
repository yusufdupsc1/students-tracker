import { parseLocalizedNumber } from "./numerals";

export interface CellCoordinate {
  rowIndex: number;
  colIndex: number;
}

export interface SpreadsheetDimensions {
  rowCount: number;
  colCount: number;
}

export interface ValidationResult {
  isValid: boolean;
  message?: string;
  severity: "error" | "warning" | "info";
}

export interface CellValidationConfig {
  min?: number;
  max?: number;
  allowEmpty?: boolean;
}

export function validateCellValue(
  value: string,
  config: CellValidationConfig,
): ValidationResult {
  if (value == null || value.trim() === "") {
    if (config.allowEmpty) return { isValid: true, severity: "info" };
    return { isValid: false, message: "মান আবশ্যক", severity: "error" };
  }

  const parsed = parseLocalizedNumber(value);
  if (parsed == null) {
    return { isValid: false, message: "সঠিক সংখ্যা দিন", severity: "error" };
  }

  if (config.min != null && parsed < config.min) {
    return {
      isValid: false,
      message: `নম্বর ${config.min}-এর কম হতে পারবে না`,
      severity: "error",
    };
  }

  if (config.max != null && parsed > config.max) {
    return {
      isValid: false,
      message: `নম্বর ${config.max}-এর বেশি হতে পারবে না`,
      severity: "warning",
    };
  }

  return { isValid: true, severity: "info" };
}

export function parseCellInput(value: string): number | null {
  if (value === "" || value == null) return null;
  return parseLocalizedNumber(value);
}

export function formatCellDisplay(value: number | null): string {
  return value == null ? "" : String(value);
}

export function getNextCellCoordinate(
  current: CellCoordinate,
  dims: SpreadsheetDimensions,
  direction: "down" | "up" | "right" | "left" | "nextRow" | "prevRow",
): CellCoordinate {
  let { rowIndex, colIndex } = current;

  switch (direction) {
    case "down":
    case "nextRow":
      rowIndex = Math.min(rowIndex + 1, dims.rowCount - 1);
      break;
    case "up":
    case "prevRow":
      rowIndex = Math.max(rowIndex - 1, 0);
      break;
    case "right":
      colIndex = Math.min(colIndex + 1, dims.colCount - 1);
      break;
    case "left":
      colIndex = Math.max(colIndex - 1, 0);
      break;
  }

  return { rowIndex, colIndex };
}

export function handleKeyboardNavigation(
  event: React.KeyboardEvent<HTMLInputElement>,
  current: CellCoordinate,
  dims: SpreadsheetDimensions,
  onNavigate: (coord: CellCoordinate) => void,
  onEditCommit?: () => void,
): boolean {
  const { key, shiftKey } = event;

  if (key === "Enter" && !shiftKey) {
    event.preventDefault();
    if (onEditCommit) onEditCommit();
    const next = getNextCellCoordinate(current, dims, "down");
    onNavigate(next);
    return true;
  }

  if (key === "Tab") {
    // Allow natural browser Tab navigation out of the grid at boundaries
    if (
      (shiftKey && current.rowIndex === 0 && current.colIndex === 0) ||
      (!shiftKey &&
        current.rowIndex === dims.rowCount - 1 &&
        current.colIndex === dims.colCount - 1)
    ) {
      if (onEditCommit) onEditCommit();
      return false;
    }
    event.preventDefault();
    if (onEditCommit) onEditCommit();
    if (!shiftKey && current.colIndex === dims.colCount - 1) {
      onNavigate({
        rowIndex: Math.min(current.rowIndex + 1, dims.rowCount - 1),
        colIndex: 0,
      });
    } else if (shiftKey && current.colIndex === 0) {
      onNavigate({
        rowIndex: Math.max(current.rowIndex - 1, 0),
        colIndex: dims.colCount - 1,
      });
    } else {
      const next = shiftKey
        ? getNextCellCoordinate(current, dims, "left")
        : getNextCellCoordinate(current, dims, "right");
      onNavigate(next);
    }
    return true;
  }

  if (key === "ArrowDown") {
    event.preventDefault();
    if (onEditCommit) onEditCommit();
    const next = getNextCellCoordinate(current, dims, "down");
    onNavigate(next);
    return true;
  }

  if (key === "ArrowUp") {
    event.preventDefault();
    if (onEditCommit) onEditCommit();
    const next = getNextCellCoordinate(current, dims, "up");
    onNavigate(next);
    return true;
  }

  if (key === "ArrowRight") {
    event.preventDefault();
    const next = getNextCellCoordinate(current, dims, "right");
    onNavigate(next);
    return true;
  }

  if (key === "ArrowLeft") {
    event.preventDefault();
    const next = getNextCellCoordinate(current, dims, "left");
    onNavigate(next);
    return true;
  }

  if (key === "Escape") {
    onNavigate(current);
    return true;
  }

  return false;
}

export function createCellId(
  rowIndex: number,
  colIndex: number,
  prefix = "cell",
): string {
  return `${prefix}-${rowIndex}-${colIndex}`;
}

export function parseCellId(cellId: string): CellCoordinate | null {
  const match = cellId.match(/-(\d+)-(\d+)$/);
  if (!match) return null;
  return { rowIndex: Number(match[1]), colIndex: Number(match[2]) };
}

export interface SaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
  lastSavedAt?: Date;
  errorMessage?: string;
}

export function useDirtyTracking(
  initialValue: unknown,
  onDirtyChange?: (dirty: boolean) => void,
) {
  let currentValue = initialValue;
  let isDirty = false;

  return {
    get dirty() {
      return isDirty;
    },
    setValue(value: unknown) {
      currentValue = value;
      isDirty = true;
      onDirtyChange?.(true);
    },
    markClean() {
      isDirty = false;
      onDirtyChange?.(false);
    },
    checkDirty(newValue: unknown) {
      isDirty = JSON.stringify(newValue) !== JSON.stringify(currentValue);
      onDirtyChange?.(isDirty);
      return isDirty;
    },
  };
}

/**
 * Count of currently-active unsaved-work guards. Lets the service-worker
 * update prompt defer itself while any grid has unsaved edits, instead of
 * inviting a reload that would strand them.
 */
let activeUnsavedWorkGuards = 0;

export function hasActiveUnsavedWorkGuard(): boolean {
  return activeUnsavedWorkGuards > 0;
}

export function setupBeforeUnloadWarning(
  isDirty: boolean,
  message = "আপনার অনসংরক্ষিত পরিবর্তন রয়েছে। পৃষ্ঠা ছেড়ে যেতে চান?",
): () => void {
  const handler = (e: BeforeUnloadEvent) => {
    if (isDirty) {
      e.preventDefault();
      e.returnValue = message;
      return message;
    }
  };

  if (isDirty) {
    window.addEventListener("beforeunload", handler);
    activeUnsavedWorkGuards += 1;
  }

  return () => {
    window.removeEventListener("beforeunload", handler);
    if (isDirty) {
      activeUnsavedWorkGuards = Math.max(0, activeUnsavedWorkGuards - 1);
    }
  };
}

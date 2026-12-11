import { describe, expect, it, vi } from "vitest";
import { createRepeatPressController } from "./repeatPress";
import { emptyForm, studentToForm } from "./studentForm";
import { formatConflictValue, triggerJsonDownload } from "./syncModalUtils";
import {
  ADMIN_SYSTEM_ITEM,
  ATTENDANCE_NAV_ITEM,
  BASE_SYSTEM_ITEMS,
  DAILY_GROUP,
  FLN_ANALYTICS_GROUP,
  STUDENT_GROUP,
} from "./layoutNavConfig";
import { PALETTE_COMMANDS } from "./paletteCommands";
import type { Student } from "../types";

describe("UI structure config & form mappers", () => {
  it("builds empty student forms and populates marks from termMarks", () => {
    const empty = emptyForm(2, [{ name: "বাংলা" }, { name: "গণিত" }]);
    expect(empty.classId).toBe(2);
    expect(empty.marks).toEqual({ বাংলা: "", গণিত: "" });

    const student: Student = {
      id: "2_5",
      schoolId: "school",
      classId: 2,
      roll: 5,
      name: "সাবিনা",
      guardian: "করিম",
      village: "বেজখণ্ড",
      attendance: 91,
      marks: { বাংলা: 40 },
      termMarks: { term2: { বাংলা: 46, গণিত: 39 } },
    };
    const filled = studentToForm(
      student,
      [{ name: "বাংলা" }, { name: "গণিত" }],
      "term2",
    );
    expect(filled.id).toBe("2_5");
    expect(filled.roll).toBe("5");
    expect(filled.attendance).toBe("91");
    expect(filled.marks).toEqual({ বাংলা: "46", গণিত: "39" });
  });

  it("exposes valid layout navigation groups and command palette routes", () => {
    expect(DAILY_GROUP.items.length).toBeGreaterThanOrEqual(4);
    expect(STUDENT_GROUP.items.length).toBeGreaterThanOrEqual(3);
    expect(FLN_ANALYTICS_GROUP.items.length).toBeGreaterThanOrEqual(4);
    expect(BASE_SYSTEM_ITEMS.length).toBe(2);
    expect(ADMIN_SYSTEM_ITEM.to).toBe("/app/admin");
    expect(ATTENDANCE_NAV_ITEM.to).toBe("/app/attendance");
    expect(PALETTE_COMMANDS.some((c) => c.path === "/app/fln")).toBe(true);
    expect(PALETTE_COMMANDS.some((c) => c.path === "/app/report-card")).toBe(
      true,
    );

    const sparse = studentToForm(
      {
        id: "1_1",
        schoolId: "s",
        classId: 1,
        roll: 1,
        name: "রহিম",
        marks: {},
      },
      [{ name: "বাংলা" }, { name: "গণিত" }],
    );
    expect(sparse.attendance).toBe("");
    expect(sparse.guardian).toBe("");
    expect(sparse.marks).toEqual({ বাংলা: "", গণিত: "" });
  });

  it("formats conflict values cleanly and handles download + repeat-press controllers", () => {
    expect(formatConflictValue("abc")).toBe("abc");
    expect(formatConflictValue(42)).toBe(42);
    expect(formatConflictValue(null)).toBe("—");
    expect(formatConflictValue(undefined)).toBe("—");
    expect(formatConflictValue({ score: 85 })).toBe('{"score":85}');

    vi.useFakeTimers();
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:test");
    const revokeUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    triggerJsonDownload("dead.json", '{"ok":true}');
    vi.advanceTimersByTime(1000);
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:test");

    const onTick = vi.fn();
    const ctrl = createRepeatPressController(100, 50);
    ctrl.start(onTick);
    expect(ctrl.consumeLongPress()).toBe(false);
    vi.advanceTimersByTime(220);
    expect(onTick).toHaveBeenCalledTimes(3);
    expect(ctrl.consumeLongPress()).toBe(true);
    expect(ctrl.consumeLongPress()).toBe(false);
    ctrl.stop();
    vi.useRealTimers();
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });
});

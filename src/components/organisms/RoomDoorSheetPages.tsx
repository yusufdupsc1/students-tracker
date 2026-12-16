import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import { AppLogoMark } from "../atoms/AppLogoMark";

export interface RoomAllocation {
  readonly roomLabel: string;
  readonly students: readonly Student[];
  readonly firstRoll: number;
  readonly lastRoll: number;
}

export interface RoomDoorSheetPagesProps {
  readonly doorPages: readonly (readonly RoomAllocation[])[];
  readonly doorDensity: "two" | "one";
  readonly schoolName: string;
  readonly examTitle: string;
  readonly academicYear: string;
  readonly examSchedule: string;
  readonly classConfig: ClassConfig;
  readonly safeLogo: string | null | undefined;
}

function padBn(n: number): string {
  return toBn(n < 10 ? `0${n}` : `${n}`);
}

/**
 * Zero-waste A4 Exam Room-Door Seat-Range Sheets (2 rooms/A4 or 1 full poster/A4).
 */
export function RoomDoorSheetPages({
  doorPages,
  doorDensity,
  schoolName,
  examTitle,
  academicYear,
  examSchedule,
  classConfig,
  safeLogo,
}: RoomDoorSheetPagesProps) {
  return (
    <>
      {doorPages.map((pageRooms, pageIdx) => {
        const isLast = pageIdx === doorPages.length - 1;
        return (
          <div
            key={`door-page-${pageIdx}`}
            className={`doc-cert-sheet exam-a4-sheet bg-white text-slate-900 rounded-2xl shadow-xl ring-1 ring-slate-200 p-4 md:aspect-[210/297] print:rounded-none print:shadow-none print:ring-0 print:p-0 ${
              isLast ? "" : "print:break-after-page"
            }`}
          >
            <div
              className={`grid h-full gap-3 ${
                doorDensity === "two"
                  ? "grid-cols-1 grid-rows-2"
                  : "grid-cols-1 grid-rows-1"
              }`}
            >
              {pageRooms.map((room) => (
                <article
                  key={room.roomLabel}
                  className="h-full border border-dashed border-slate-400 rounded-xl p-1 bg-white break-inside-avoid flex flex-col"
                >
                  <div className="h-full border-2 border-bd-green-800 rounded-lg overflow-hidden bg-white flex flex-col justify-between">
                    <div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
                      />
                      <div className="bg-emerald-50 px-3.5 sm:px-4 py-2 border-b border-emerald-200 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {safeLogo ? (
                            <img
                              src={safeLogo}
                              alt={schoolName}
                              className="w-8 h-8 rounded-full object-contain bg-white p-0.5 shrink-0"
                            />
                          ) : (
                            <AppLogoMark className="w-8 h-8 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-heading font-extrabold text-bd-green-950 truncate">
                              {schoolName}
                            </p>
                            <p className="text-xs font-semibold text-slate-700 truncate">
                              {examTitle} — {academicYear}
                              {examSchedule.trim()
                                ? ` • ${examSchedule.trim()}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 px-3 py-1 rounded-lg bg-amber-50 border-2 border-amber-500 text-amber-950 text-sm font-heading font-black">
                          {room.roomLabel}
                        </span>
                      </div>
                    </div>

                    {/* Giant Corridor-Readable Roll Range Box */}
                    <div className="px-4 py-2.5 flex flex-col items-center justify-center gap-1.5">
                      <span className="px-3 py-0.5 rounded-full bg-slate-50 border border-slate-400 text-xs font-heading font-bold text-slate-900">
                        শ্রেণি: {classConfig.name} • মোট পরীক্ষার্থী:{" "}
                        {toBn(room.students.length)} জন
                      </span>
                      <div className="w-full rounded-xl border-2 border-bd-green-800 bg-white py-2.5 px-4 text-center">
                        <p className="text-xs font-heading font-bold text-slate-700">
                          নির্ধারিত রোল নম্বর সীমা
                        </p>
                        <p
                          className={`${
                            doorDensity === "one" ? "text-5xl" : "text-3xl"
                          } font-heading font-black text-bd-green-950 tabular-nums mt-0.5`}
                        >
                          রোল {padBn(room.firstRoll)} — {padBn(room.lastRoll)}
                        </p>
                      </div>
                    </div>

                    {/* Compact 3-Column Student Verification Roster */}
                    <div className="px-4 pb-3 flex-1 overflow-hidden">
                      <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-x-3 gap-y-0.5 text-micro border-t border-emerald-200 pt-2">
                        {room.students.map((st) => (
                          <div
                            key={st.id}
                            className="flex items-baseline gap-1 truncate text-slate-900"
                          >
                            <b className="text-bd-green-950 tabular-nums shrink-0">
                              {padBn(st.roll)}.
                            </b>
                            <span className="truncate font-medium">
                              {st.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

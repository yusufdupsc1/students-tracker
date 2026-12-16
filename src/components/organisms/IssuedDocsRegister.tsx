import { useMemo, useState } from "react";
import {
  deleteIssuedDocument,
  type IssuedDocumentRecord,
  type IssuedDocumentType,
} from "../../lib/issuedDocuments";
import { toBn } from "../../lib/numerals";
import { TrashIcon } from "../atoms";

export interface IssuedDocsRegisterProps {
  readonly records: readonly IssuedDocumentRecord[];
  readonly onRecordsChange: (next: IssuedDocumentRecord[]) => void;
  readonly onOpenDocument: (record: IssuedDocumentRecord) => void;
}

/**
 * ATEO/UEO-ready persistent Testimonial & Transfer Certificate Issue Register
 * with search, type filter, 1-click reprint jump, and clean print table layout.
 */
export function IssuedDocsRegister({
  records,
  onRecordsChange,
  onOpenDocument,
}: IssuedDocsRegisterProps) {
  const [filter, setFilter] = useState<"all" | IssuedDocumentType>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (filter !== "all" && r.type !== filter) return false;
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.serialNo.toLowerCase().includes(q) ||
        r.className.toLowerCase().includes(q)
      );
    });
  }, [records, filter, query]);

  const handleDelete = (id: string) => {
    onRecordsChange(deleteIssuedDocument(id));
  };

  return (
    <section className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `সব (${toBn(records.length)})`],
              [
                "testimonial",
                `প্রত্যয়ন (${toBn(records.filter((r) => r.type === "testimonial").length)})`,
              ],
              [
                "tc",
                `ছাড়পত্র (${toBn(records.filter((r) => r.type === "tc").length)})`,
              ],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition-colors ${
                filter === id
                  ? "bg-bd-green-800 text-white border-bd-green-800"
                  : "bg-surface text-text-secondary border-border hover:text-text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="নাম, স্মারক নং বা ছাড়পত্র নং খুঁজুন..."
          className="w-full sm:w-64 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-primary min-h-[38px]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface-raised p-8 text-center text-sm text-text-secondary">
          <p className="font-heading font-bold text-text-primary">
            এখনো কোনো প্রত্যয়ন পত্র বা ছাড়পত্র রেজিস্টারে সংরক্ষিত হয়নি।
          </p>
          <p className="mt-1 text-xs">
            প্রত্যয়ন পত্র বা ছাড়পত্র ট্যাবে গিয়ে{" "}
            <b>&ldquo;রেজিস্টারে সংরক্ষণ ও প্রিন্ট&rdquo;</b> চাপলেই এখানে ক্রমিক
            তালিকা তৈরি হয়ে যাবে।
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-xs">
          <table className="w-full text-xs sm:text-sm border-collapse text-left">
            <thead className="bg-emerald-50 dark:bg-emerald-950/50 border-b border-border text-bd-green-950 dark:text-emerald-200 font-heading">
              <tr>
                <th className="px-3 py-2.5 font-extrabold">ধরন</th>
                <th className="px-3 py-2.5 font-extrabold">স্মারক / TC নং</th>
                <th className="px-3 py-2.5 font-extrabold">শিক্ষার্থী ও শ্রেণি</th>
                <th className="px-3 py-2.5 font-extrabold">তারিখ</th>
                <th className="px-3 py-2.5 font-extrabold">বিবরণ</th>
                <th className="no-print px-3 py-2.5 font-extrabold text-right">
                  অ্যাকশন
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((rec) => (
                <tr
                  key={rec.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-micro font-bold ${
                        rec.type === "testimonial"
                          ? "bg-emerald-50 text-bd-green-900 border border-emerald-200"
                          : "bg-amber-50 text-amber-950 border border-amber-200"
                      }`}
                    >
                      {rec.type === "testimonial"
                        ? "প্রত্যয়ন পত্র"
                        : "ছাড়পত্র (TC)"}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-bold text-text-primary tabular-nums whitespace-nowrap">
                    {rec.serialNo}
                  </td>
                  <td className="px-3 py-2">
                    <b className="text-text-primary">{rec.studentName}</b>
                    <span className="block text-micro text-text-secondary tabular-nums">
                      {rec.className} • রোল: {toBn(rec.roll)}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap text-text-secondary">
                    {toBn(rec.issueDate)}
                  </td>
                  <td className="px-3 py-2 text-xs text-text-secondary max-w-[220px] truncate">
                    {rec.summary}
                  </td>
                  <td className="no-print px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(rec)}
                        className="px-2.5 py-1 rounded-lg bg-bd-green-800 text-white text-micro font-bold hover:bg-bd-green-900"
                      >
                        খুলুন
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        aria-label="রেকর্ড মুছুন"
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                      >
                        <TrashIcon size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

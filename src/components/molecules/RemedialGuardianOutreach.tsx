import { useState } from "react";
import { toBn } from "../../lib/numerals";
import { validateBdPhone } from "../../lib/phone";
import { buildDeviceSmsLink, buildWhatsAppLink } from "../../lib/smsGateway";
import { CheckIcon, CopyIcon, WhatsAppIcon } from "../atoms";

export interface RemedialGuardianOutreachProps {
  readonly schoolName: string;
  readonly studentName: string;
  readonly className: string;
  readonly roll: number;
  readonly guardianPhone?: string | undefined;
  readonly termLabel: string;
  readonly reasons: string[];
  readonly actionLabels: string[];
  readonly note?: string | undefined;
}

export function buildRemedialGuardianMessage({
  schoolName,
  studentName,
  className,
  roll,
  termLabel,
  reasons,
  actionLabels,
  note,
}: Omit<RemedialGuardianOutreachProps, "guardianPhone">): string {
  const lines = [
    `আসসালামু আলাইকুম, ${schoolName} থেকে শুভেচ্ছা।`,
    `আপনার সন্তান ${studentName} (${className}, রোল ${toBn(roll)})-এর ${termLabel} মূল্যায়নে বিশেষ যত্ন প্রয়োজন।`,
    `লক্ষণীয় বিষয়: ${reasons.join(", ")}।`,
  ];
  if (actionLabels.length > 0) {
    lines.push(`নির্ধারিত নিরাময়মূলক পদক্ষেপ: ${actionLabels.join(", ")}।`);
  }
  if (note && note.trim()) {
    lines.push(`শিক্ষকের মন্তব্য: ${note.trim()}।`);
  }
  lines.push("অনুগ্রহ করে বাসায় পড়াশোনা ও নিয়মিত উপস্থিতি নিশ্চিত করুন।");
  return lines.join("\n");
}

export function RemedialGuardianOutreach(props: RemedialGuardianOutreachProps) {
  const [copied, setCopied] = useState(false);
  const phoneCheck = validateBdPhone(props.guardianPhone);
  const message = buildRemedialGuardianMessage(props);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
        অভিভাবক বার্তা:
      </span>

      {phoneCheck.valid ? (
        <>
          <a
            href={buildWhatsAppLink(phoneCheck.whatsappNumber, message)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-bd-green-900 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
          >
            <WhatsAppIcon size={13} className="shrink-0" />
            <span>WhatsApp</span>
          </a>
          <a
            href={buildDeviceSmsLink(phoneCheck.normalizedLocal, message)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors"
          >
            <span>SMS ({phoneCheck.masked})</span>
          </a>
        </>
      ) : (
        <span className="text-xs text-slate-400 dark:text-slate-500">
          মোবাইল নম্বর যুক্ত নেই
        </span>
      )}

      <button
        type="button"
        onClick={() => void handleCopy()}
        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
      >
        {copied ? (
          <>
            <CheckIcon size={13} className="shrink-0 text-emerald-600" />
            <span>কপি হয়েছে</span>
          </>
        ) : (
          <>
            <CopyIcon size={13} className="shrink-0" />
            <span>বার্তা কপি</span>
          </>
        )}
      </button>
    </div>
  );
}

import { useState } from "react";
import { AlertCircleIcon, CheckIcon } from "../atoms/Icons";
import { Button } from "../atoms/Button";
import { ModalDialog } from "./ModalDialog";

export interface ConflictVersionInfo {
  readonly labelBn: string;
  readonly value: string | number;
  readonly timestampBn: string;
  readonly authorBn: string;
}

export interface ConflictResolverDialogProps {
  readonly isOpen: boolean;
  readonly titleBn?: string | undefined;
  readonly entityNameBn: string;
  readonly fieldLabelBn: string;
  readonly localVersion: ConflictVersionInfo;
  readonly remoteVersion: ConflictVersionInfo;
  readonly onResolve: (choice: "local" | "remote") => void;
  readonly onClose: () => void;
}

/**
 * Accessible side-by-side conflict resolver modal composing ModalDialog & Button.
 */
export function ConflictResolverDialog({
  isOpen,
  titleBn = "তথ্যের সংস্করণ দ্বন্দ্ব সমাধান করুন",
  entityNameBn,
  fieldLabelBn,
  localVersion,
  remoteVersion,
  onResolve,
  onClose,
}: ConflictResolverDialogProps) {
  const [selected, setSelected] = useState<"local" | "remote">("local");

  const handleRadioKey = (
    e: React.KeyboardEvent<HTMLDivElement>,
    target: "local" | "remote",
  ) => {
    const other = target === "local" ? "remote" : "local";
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      setSelected(target);
    } else if (
      e.key === "ArrowRight" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowUp"
    ) {
      e.preventDefault();
      setSelected(other);
      const sibling =
        target === "local"
          ? e.currentTarget.nextElementSibling
          : e.currentTarget.previousElementSibling;
      (sibling as HTMLElement | null)?.focus();
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} labelledBy="conflict-title">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-warning-subtle text-warning flex items-center justify-center shrink-0">
            <AlertCircleIcon size={22} />
          </div>
          <div className="min-w-0">
            <h2
              id="conflict-title"
              className="text-h3 font-heading font-bold text-text-primary"
            >
              {titleBn}
            </h2>
            <p className="text-body-sm text-text-secondary mt-1 leading-relaxed">
              <strong className="text-text-primary">{entityNameBn}</strong>-এর{" "}
              <span className="text-accent font-semibold">{fieldLabelBn}</span>{" "}
              তথ্যে অমিল পাওয়া গেছে।
            </p>
          </div>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          role="radiogroup"
          aria-label="কোন সংস্করণটি রাখতে চান"
        >
          {(
            [
              {
                key: "local" as const,
                heading: "আপনার লোকাল কপি",
                info: localVersion,
              },
              {
                key: "remote" as const,
                heading: "সার্ভার / সহকর্মী কপি",
                info: remoteVersion,
              },
            ] as const
          ).map(({ key, heading, info }) => {
            const active = selected === key;
            return (
              <div
                key={key}
                onClick={() => setSelected(key)}
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => handleRadioKey(e, key)}
                className={`p-4 rounded-lg border cursor-pointer transition-all min-h-[100px] flex flex-col justify-between ${
                  active
                    ? "border-accent bg-accent-subtle/40 ring-2 ring-accent"
                    : "border-border bg-surface-raised hover:border-border-hover"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-caption font-bold ${
                        key === "local" ? "text-accent" : "text-text-secondary"
                      }`}
                    >
                      {heading}
                    </span>
                    {active && <CheckIcon size={16} className="text-accent" />}
                  </div>
                  <div className="text-h2 font-heading font-extrabold text-text-primary mt-2 tabular-nums">
                    {String(info.value)}
                  </div>
                </div>
                <div className="text-overline text-text-secondary mt-2">
                  <span>{info.authorBn}</span> • <span>{info.timestampBn}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button
            variant="secondary"
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            পরে সিদ্ধান্ত নিন
          </Button>
          <Button
            variant="primary"
            onClick={() => onResolve(selected)}
            className="w-full sm:w-auto"
          >
            {selected === "local" ? "আমার পরিবর্তন রাখুন" : "সার্ভার কপি রাখুন"}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

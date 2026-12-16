import { useEffect, useId, useState } from "react";
import { Button } from "../atoms/Button";
import { ModalDialog } from "./ModalDialog";

export interface ConfirmDialogProps {
  readonly isOpen: boolean;
  readonly title: string;
  readonly message: string;
  readonly detail?: string | undefined;
  readonly confirmLabel?: string | undefined;
  readonly cancelLabel?: string | undefined;
  readonly tone?: "danger" | "primary" | undefined;
  readonly requiredInput?: string | undefined;
  readonly requiredInputLabel?: string | undefined;
  readonly isBusy?: boolean | undefined;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * Accessible confirmation dialog replacing blocking window.confirm / window.prompt calls.
 * Built on ModalDialog with Escape dismissal, focus trap, and optional typed-confirmation guard.
 */
export function ConfirmDialog({
  isOpen,
  title,
  message,
  detail,
  confirmLabel = "নিশ্চিত করুন",
  cancelLabel = "বাতিল",
  tone = "danger",
  requiredInput,
  requiredInputLabel,
  isBusy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const inputId = useId();
  const [typedValue, setTypedValue] = useState("");

  useEffect(() => {
    if (!isOpen) setTypedValue("");
  }, [isOpen]);

  const inputSatisfied =
    requiredInput === undefined || typedValue.trim() === requiredInput;
  const confirmDisabled = isBusy || !inputSatisfied;

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onCancel}
      labelledBy={titleId}
      title={title}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <p className="text-sm text-text-primary leading-relaxed">{message}</p>
        {detail && (
          <p className="text-xs text-text-secondary bg-bg-secondary rounded-lg p-3 border border-border-hairline leading-relaxed">
            {detail}
          </p>
        )}
        {requiredInput !== undefined && (
          <div className="space-y-1.5">
            <label
              htmlFor={inputId}
              className="block text-xs font-medium text-text-secondary"
            >
              {requiredInputLabel ?? `নিশ্চিত করতে লিখুন: ${requiredInput}`}
            </label>
            <input
              id={inputId}
              type="text"
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={requiredInput}
              autoComplete="off"
              className="w-full min-h-[44px] px-3 py-2 text-sm rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onCancel} disabled={isBusy}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

import { useEffect, useRef, useState } from "react";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import { validateBdPhone } from "../../lib/phone";
import type { Student } from "../../types";
import { Button, CheckIcon, CloseIcon, CopyIcon, WhatsAppIcon } from "../atoms";

export interface WhatsAppShareModalProps {
  readonly isOpen: boolean;
  readonly student: Student;
  readonly initialMessage: string;
  readonly onClose: () => void;
}

/**
 * Accessible Guardian WhatsApp message review, validation, and consent modal organism.
 */
export function WhatsAppShareModal({
  isOpen,
  student,
  initialMessage,
  onClose,
}: WhatsAppShareModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [phoneInput, setPhoneInput] = useState(student.phone ?? "");
  const [consentChecked, setConsentChecked] = useState(false);
  const [editableMessage, setEditableMessage] = useState(initialMessage);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPhoneInput(student.phone ?? "");
    setConsentChecked(false);
    setEditableMessage(initialMessage);
    setCopied(false);
  }, [isOpen, student.id, student.phone, initialMessage]);

  useDialogFocusTrap({
    active: isOpen,
    containerRef: modalRef,
    onClose,
    initialFocusSelector: "input, button",
    restoreFocus: false,
  });

  if (!isOpen) return null;

  const phoneVal = validateBdPhone(phoneInput);
  const canOpenWhatsApp =
    phoneVal.valid && consentChecked && editableMessage.trim().length > 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editableMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wa-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-border rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3.5 border-b border-border bg-surface-raised flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WhatsAppIcon size={18} className="text-whatsapp shrink-0" />
            <h2
              id="wa-modal-title"
              className="text-base font-heading font-bold text-text-primary"
            >
              অভিভাবক ফলাফল বার্তা ({student.name})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বার্তা উইন্ডো বন্ধ করুন"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:bg-bg-secondary"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label
              htmlFor="wa-phone-input"
              className="block text-xs font-bold text-text-secondary mb-1"
            >
              অভিভাবকের ফোন নম্বর (১১ ডিজিট)
            </label>
            <input
              id="wa-phone-input"
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 min-h-[44px] text-sm text-text-primary focus:border-accent focus:outline-none tabular-nums"
            />
            {phoneInput.trim() && !phoneVal.valid && (
              <p role="alert" className="mt-1 text-xs text-danger font-medium">
                {phoneVal.error ?? "সঠিক ১১ ডিজিট বাংলাদেশি মোবাইল নম্বর দিন"}
              </p>
            )}
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-text-primary min-h-[44px] py-1">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-bd-green-700"
            />
            <span>অভিভাবকের কাছে ফলাফল বার্তা পাঠানোর অনুমতি নিশ্চিত করছি</span>
          </label>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="wa-message-preview"
                className="text-xs font-bold text-text-secondary"
              >
                বার্তা প্রিভিউ
              </label>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[44px] rounded-lg border border-border text-xs font-semibold text-text-secondary hover:bg-surface-raised"
              >
                {copied ? (
                  <CheckIcon size={13} className="text-success" />
                ) : (
                  <CopyIcon size={13} />
                )}
                <span>{copied ? "কপি হয়েছে" : "কপি করুন"}</span>
              </button>
            </div>
            <textarea
              id="wa-message-preview"
              rows={7}
              value={editableMessage}
              onChange={(e) => setEditableMessage(e.target.value)}
              aria-label="সম্পাদনাযোগ্য WhatsApp বার্তা প্রিভিউ"
              className="w-full text-xs font-mono p-3 rounded-xl bg-surface-raised border border-border text-text-primary leading-relaxed focus:bg-surface focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button variant="secondary" size="sm" onClick={onClose}>
              বন্ধ করুন
            </Button>
            <a
              href={
                canOpenWhatsApp
                  ? `https://wa.me/${phoneVal.whatsappNumber}?text=${encodeURIComponent(editableMessage)}`
                  : undefined
              }
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!canOpenWhatsApp}
              className={`inline-flex items-center justify-center rounded-xl font-semibold transition-all text-xs sm:text-sm px-5 py-2.5 min-h-[44px] gap-1.5 ${
                canOpenWhatsApp
                  ? "bg-whatsapp hover:opacity-90 text-white shadow-md"
                  : "opacity-50 pointer-events-none bg-bg-secondary text-text-tertiary border border-border cursor-not-allowed"
              }`}
            >
              <WhatsAppIcon size={14} />
              <span>WhatsApp-এ খুলুন</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

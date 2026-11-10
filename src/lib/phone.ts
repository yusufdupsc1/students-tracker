/**
 * Phone validation and normalization utilities for Bangladeshi mobile numbers.
 * Supports guardian communication validation and privacy masking.
 */

import { bnToEn } from "./numerals";

export interface PhoneValidationResult {
  valid: boolean;
  isValid: boolean; // alias for convenience
  normalizedLocal: string; // e.g. "01712345678"
  normalized: string; // alias for normalizedLocal
  whatsappNumber: string; // e.g. "8801712345678"
  waNumber: string; // alias for whatsappNumber
  masked: string; // e.g. "017****5678"
  error?: string;
}

const BD_OPERATOR_PREFIXES = ["013", "014", "015", "016", "017", "018", "019"];

/**
 * Validates and normalizes a Bangladeshi mobile phone number.
 */
export function validateBdPhone(
  rawPhone: string | undefined | null,
): PhoneValidationResult {
  if (!rawPhone || !rawPhone.trim()) {
    return {
      valid: false,
      isValid: false,
      normalizedLocal: "",
      normalized: "",
      whatsappNumber: "",
      waNumber: "",
      masked: "",
      error: "ফোন নম্বর দেওয়া হয়নি",
    };
  }

  // Normalize Bengali digits and strip whitespace, hyphens, parentheses
  let cleaned = bnToEn(rawPhone).replace(/[\s()-]/g, "");

  // Handle +88 or 88 prefix
  if (cleaned.startsWith("+88")) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith("88") && cleaned.length === 13) {
    cleaned = cleaned.slice(2);
  }

  // Ensure digits only
  if (!/^\d+$/.test(cleaned)) {
    return {
      valid: false,
      isValid: false,
      normalizedLocal: cleaned,
      normalized: cleaned,
      whatsappNumber: "",
      waNumber: "",
      masked: maskPhone(cleaned),
      error: "ফোন নম্বরে শুধুমাত্র সংখ্যা গ্রহণযোগ্য",
    };
  }

  // Check length: Bangladeshi mobile is strictly 11 digits
  if (cleaned.length !== 11) {
    return {
      valid: false,
      isValid: false,
      normalizedLocal: cleaned,
      normalized: cleaned,
      whatsappNumber: "",
      waNumber: "",
      masked: maskPhone(cleaned),
      error: `১১ ডিজিট হতে হবে (বর্তমানে ${cleaned.length} ডিজিট)`,
    };
  }

  // Check valid operator prefix
  const prefix = cleaned.slice(0, 3);
  if (!BD_OPERATOR_PREFIXES.includes(prefix)) {
    return {
      valid: false,
      isValid: false,
      normalizedLocal: cleaned,
      normalized: cleaned,
      whatsappNumber: "",
      waNumber: "",
      masked: maskPhone(cleaned),
      error: `অকার্যকর অপারেটর কোড (${prefix})। ০১(৩-৯) গ্রহণযোগ্য`,
    };
  }

  const wa = `88${cleaned}`;
  const masked = maskPhone(cleaned);
  return {
    valid: true,
    isValid: true,
    normalizedLocal: cleaned,
    normalized: cleaned,
    whatsappNumber: wa,
    waNumber: wa,
    masked,
  };
}

/**
 * Masks a phone number to protect privacy on screen (e.g. 017****5678).
 */
export function maskPhone(phone: string): string {
  if (!phone || !phone.trim()) return "***";
  let digits = bnToEn(phone).replace(/\D/g, "");
  if (digits.startsWith("880") && digits.length === 13) {
    digits = digits.slice(2);
  }
  if (digits.length < 7) {
    return "***";
  }
  const start = digits.slice(0, 3);
  const end = digits.slice(-4);
  return `${start}****${end}`;
}

/**
 * Builds a direct WhatsApp chat URL with url-encoded message body.
 * Validates the phone number before creating the external link to protect guardian privacy
 * and prevent invalid/malicious external redirection.
 */
export function buildWhatsAppLink(waNumber: string, message: string): string {
  const validation = validateBdPhone(waNumber);
  if (!validation.isValid) {
    throw new Error(validation.error || "অকার্যকর ফোন নম্বর");
  }
  return `https://wa.me/${validation.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

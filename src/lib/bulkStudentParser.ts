/**
 * Pure parser for bulk student admission (e.g. adding new Class 1 students
 * at the start of a new academic year).
 *
 * Accepts one student per line in any of these formats:
 *   - নাম
 *   - নাম, অভিভাবক
 *   - নাম, অভিভাবক, মোবাইল
 *   - নাম, অভিভাবক, মোবাইল, লিঙ্গ (ছেলে/মেয়ে/male/female)
 * Supports comma (`,`), tab (`\t`), or pipe (`|`) delimiters.
 */

import { toEnDigits } from "./numerals";

export interface ParsedBulkStudent {
  readonly roll: number;
  readonly name: string;
  readonly guardian?: string | undefined;
  readonly phone?: string | undefined;
  readonly gender?: "male" | "female" | undefined;
}

function normalizeGender(
  raw: string | undefined,
): "male" | "female" | undefined {
  if (!raw) return undefined;
  const v = raw.trim().normalize("NFC").toLowerCase();
  if (
    v === "ছেলে" ||
    v === "বালক" ||
    v === "male" ||
    v === "m" ||
    v === "boy"
  ) {
    return "male";
  }
  if (
    v === "মেয়ে" ||
    v === "মেয়ে" ||
    v === "বালিকা" ||
    v === "female" ||
    v === "f" ||
    v === "girl"
  ) {
    return "female";
  }
  return undefined;
}

function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const digits = toEnDigits(raw.trim()).replace(/[^\d+]/g, "");
  return digits.length >= 6 ? digits : undefined;
}

export function parseBulkStudentLines(
  rawText: string,
  startRoll: number,
): ParsedBulkStudent[] {
  const safeStart =
    Number.isFinite(startRoll) && startRoll >= 1 ? Math.floor(startRoll) : 1;
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const parsed: ParsedBulkStudent[] = [];
  let nextRoll = safeStart;

  for (const line of lines) {
    const parts = line.split(/[\t,|]+/).map((p) => p.trim().normalize("NFC"));
    const name = parts[0] ?? "";
    if (!name) continue;
    const guardian = parts[1] || undefined;
    const phone = normalizePhone(parts[2]);
    const gender = normalizeGender(parts[3]);
    parsed.push({
      roll: nextRoll,
      name,
      ...(guardian ? { guardian } : {}),
      ...(phone ? { phone } : {}),
      ...(gender ? { gender } : {}),
    });
    nextRoll += 1;
  }

  return parsed;
}

/**
 * Single source of truth for fallback school branding strings.
 * Centralizes default school display labels so multi-school white-labeling
 * requires changing only one module.
 */

export const DEFAULT_SCHOOL_NAME = "বেজখন্ড সঃ প্রাঃ বিদ্যালয়";
export const DEFAULT_SCHOOL_FULL_NAME = "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়";
export const DEFAULT_SCHOOL_SHORT_NAME = "বেজখন্ড";
export const DEFAULT_SCHOOL_VILLAGE = "বেজখন্ড";
export const DEFAULT_SCHOOL_UPAZILA = "কালাই";
export const DEFAULT_SCHOOL_DISTRICT = "জয়পুরহাট";

export function resolveSchoolDisplayName(
  name: string | null | undefined,
  variant: "short" | "default" | "full" = "default",
): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  if (variant === "short") return DEFAULT_SCHOOL_SHORT_NAME;
  if (variant === "full") return DEFAULT_SCHOOL_FULL_NAME;
  return DEFAULT_SCHOOL_NAME;
}

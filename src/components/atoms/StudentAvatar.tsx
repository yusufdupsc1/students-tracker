import {
  getStudentInitials,
  sanitizeStudentPhotoUrl,
} from "../../lib/studentPhoto";

export type StudentAvatarSize = "xs" | "sm" | "md" | "lg" | "passport";
export type StudentAvatarShape = "circle" | "rounded" | "passport";

export interface StudentAvatarProps {
  readonly name: string;
  readonly photoUrl?: string | undefined;
  readonly size?: StudentAvatarSize | undefined;
  readonly shape?: StudentAvatarShape | undefined;
  readonly className?: string | undefined;
}

const SIZE_CLASSES: Record<StudentAvatarSize, string> = {
  xs: "w-7 h-7 text-micro",
  sm: "w-9 h-9 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-16 h-16 text-base",
  passport: "w-20 h-24 text-lg",
};

const SHAPE_CLASSES: Record<StudentAvatarShape, string> = {
  circle: "rounded-full",
  rounded: "rounded-xl",
  passport: "rounded-lg",
};

/**
 * Reusable student portrait atom with CSP-safe photo rendering and Bengali monogram fallback.
 */
export function StudentAvatar({
  name,
  photoUrl,
  size = "sm",
  shape = "circle",
  className = "",
}: StudentAvatarProps) {
  const safeUrl = sanitizeStudentPhotoUrl(photoUrl);
  const frame = `${SIZE_CLASSES[size]} ${SHAPE_CLASSES[shape]} shrink-0 overflow-hidden border border-bd-green-700/25 dark:border-emerald-700/40 bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center select-none ${className}`;

  if (safeUrl) {
    return (
      <div className={frame}>
        <img
          src={safeUrl}
          alt={`${name || "শিক্ষার্থী"} এর ছবি`}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`${frame} font-heading font-extrabold text-bd-green-800 dark:text-emerald-300`}
      aria-label={`${name || "শিক্ষার্থী"}`}
    >
      {getStudentInitials(name)}
    </div>
  );
}

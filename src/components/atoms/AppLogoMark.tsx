import React from "react";

export interface AppLogoMarkProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  size?: number | undefined;
  className?: string | undefined;
  glow?: boolean | undefined;
}

/**
 * Official Directorate of Primary Education (প্রাথমিক শিক্ষা অধিদপ্তর) vector SVG emblem.
 * Served from /dpe-logo.svg so it stays crisp at every DPI and adds zero JS bundle weight.
 */
export function AppLogoMark({
  size = 40,
  className = "",
  glow = true,
  alt = "প্রাথমিক শিক্ষা অধিদপ্তর",
  ...props
}: AppLogoMarkProps) {
  const min = Math.max(24, Math.round(size * 0.72));
  const vw = size * 0.14;
  const max = size;

  return (
    <span
      style={{
        width: `clamp(${min}px, ${vw}vw, ${max}px)`,
        height: `clamp(${min}px, ${vw}vw, ${max}px)`,
      }}
      className={`inline-flex items-center justify-center shrink-0 select-none rounded-xl bg-white/95 p-0.5 ring-1 ring-black/10 ${
        glow ? "shadow-md shadow-bd-green-950/20" : ""
      } ${className}`}
    >
      <img
        src="/dpe-logo.svg"
        alt={alt}
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        className="w-full h-full object-contain"
        {...props}
      />
    </span>
  );
}

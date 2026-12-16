import React from "react";

export interface AppLogoMarkProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  size?: number | undefined;
  className?: string | undefined;
  glow?: boolean | undefined;
}

/**
 * Sovereign Bangladesh Government Primary Education vector SVG emblem.
 * Self-contained bottle-green squircle with crimson rising sun, architectural Shapla,
 * open primary textbook, and golden institutional rim — served from /dpe-logo.svg.
 */
export function AppLogoMark({
  size = 40,
  className = "",
  glow = true,
  alt = "সরকারি প্রাথমিক শিক্ষা লোগো",
  ...props
}: AppLogoMarkProps) {
  const min = Math.max(24, Math.round(size * 0.72));
  const vw = size * 0.14;
  const max = size;

  return (
    <img
      src="/dpe-logo.svg"
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      style={{
        width: `clamp(${min}px, ${vw}vw, ${max}px)`,
        height: `clamp(${min}px, ${vw}vw, ${max}px)`,
      }}
      className={`shrink-0 select-none object-contain ${
        glow ? "drop-shadow-md" : ""
      } ${className}`}
      {...props}
    />
  );
}

import React, { useId } from "react";

export interface AppLogoMarkProps extends React.SVGProps<SVGSVGElement> {
  size?: number | undefined;
  className?: string | undefined;
  glow?: boolean | undefined;
}

/**
 * Bangladesh Government Primary Education (সরকারি প্রাথমিক শিক্ষা) Institutional Crest.
 * Features the circular national seal in BD Bottle Green, Crimson Rising Sun,
 * blooming Shapla (water lily), open primary textbook, and golden heritage rim —
 * backed 100% by design system CSS tokens (zero literal hex values).
 */
export function AppLogoMark({
  size = 40,
  className = "",
  glow = true,
  ...props
}: AppLogoMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `bdGovBg-${uid}`;
  const goldId = `bdGovGold-${uid}`;
  const sunId = `bdGovSun-${uid}`;
  const pagesId = `bdGovPages-${uid}`;
  const glowId = `bdGovGlow-${uid}`;
  const min = Math.max(22, Math.round(size * 0.68));
  const vw = size * 0.14;
  const max = size;

  return (
    <svg
      style={{
        width: `clamp(${min}px, ${vw}vw, ${max}px)`,
        height: `clamp(${min}px, ${vw}vw, ${max}px)`,
      }}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      {...props}
    >
      <defs>
        <radialGradient
          id={bgId}
          cx="32"
          cy="26"
          r="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-logo-emerald-mid)" />
          <stop offset="60%" stopColor="var(--color-logo-emerald-start)" />
          <stop offset="100%" stopColor="var(--color-logo-emerald-end)" />
        </radialGradient>

        <linearGradient
          id={goldId}
          x1="8"
          y1="6"
          x2="56"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-logo-gold-1)" />
          <stop offset="40%" stopColor="var(--color-logo-gold-2)" />
          <stop offset="75%" stopColor="var(--color-logo-gold-3)" />
          <stop offset="100%" stopColor="var(--color-logo-gold-4)" />
        </linearGradient>

        <radialGradient
          id={sunId}
          cx="32"
          cy="24"
          r="13"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-logo-red-start)" />
          <stop offset="100%" stopColor="var(--color-logo-red-end)" />
        </radialGradient>

        <linearGradient
          id={pagesId}
          x1="14"
          y1="34"
          x2="50"
          y2="50"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--color-logo-pages-start)" />
          <stop offset="100%" stopColor="var(--color-logo-pages-end)" />
        </linearGradient>

        {glow && (
          <filter
            id={glowId}
            x="-15%"
            y="-15%"
            width="130%"
            height="130%"
            filterUnits="userSpaceOnUse"
          >
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2.2"
              floodColor="var(--color-logo-shadow)"
              floodOpacity="0.4"
            />
          </filter>
        )}
      </defs>

      {/* Outer Circular Government Seal */}
      <circle
        cx="32"
        cy="32"
        r="29.5"
        fill={`url(#${bgId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.4"
        filter={glow ? `url(#${glowId})` : undefined}
      />

      {/* Inner Heritage Rim */}
      <circle
        cx="32"
        cy="32"
        r="25.5"
        fill="none"
        stroke={`url(#${goldId})`}
        strokeWidth="0.9"
        strokeOpacity="0.65"
        strokeDasharray="2.4 2.1"
      />

      {/* Four Cardinal Institutional Stars (National Emblem Balance) */}
      <circle cx="32" cy="6.8" r="1.35" fill={`url(#${goldId})`} />
      <circle cx="32" cy="57.2" r="1.35" fill={`url(#${goldId})`} />
      <circle cx="6.8" cy="32" r="1.35" fill={`url(#${goldId})`} />
      <circle cx="57.2" cy="32" r="1.35" fill={`url(#${goldId})`} />

      {/* Bangladesh National Flag Crimson Sun Disc */}
      <circle cx="32" cy="24.5" r="11.2" fill={`url(#${sunId})`} />

      {/* Subtle Knowledge Rays Above Sun */}
      <path
        d="M32 10.5V12.6M23.5 13L25 14.8M40.5 13L39 14.8M18 19.5L20 20.4M46 19.5L44 20.4"
        stroke={`url(#${goldId})`}
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.9"
      />

      {/* National Flower: Stylized Shapla (Water Lily) Blooming Over Sun */}
      <g>
        {/* Center petal */}
        <path
          d="M32 14.2C34.2 18 34.8 22.8 32 27.6C29.2 22.8 29.8 18 32 14.2Z"
          fill="var(--color-logo-star)"
        />
        {/* Inner side petals */}
        <path
          d="M31.6 27.6C27.2 24.4 24.8 20.5 24.6 16.8C27.9 18.6 30.4 22.4 31.6 27.6Z"
          fill="var(--color-logo-star)"
          opacity="0.94"
        />
        <path
          d="M32.4 27.6C36.8 24.4 39.2 20.5 39.4 16.8C36.1 18.6 33.6 22.4 32.4 27.6Z"
          fill="var(--color-logo-star)"
          opacity="0.94"
        />
        {/* Outer side petals */}
        <path
          d="M30.8 28.4C25.2 27.4 21.5 24.8 20.2 21.4C24.2 22.2 27.8 24.8 30.8 28.4Z"
          fill="var(--color-logo-pages-end)"
          opacity="0.9"
        />
        <path
          d="M33.2 28.4C38.8 27.4 42.5 24.8 43.8 21.4C39.8 22.2 36.2 24.8 33.2 28.4Z"
          fill="var(--color-logo-pages-end)"
          opacity="0.9"
        />
        {/* Water ripple beneath Shapla */}
        <path
          d="M21 30.8C24.5 29.6 28.2 31.8 32 30.6C35.8 31.8 39.5 29.6 43 30.8"
          stroke={`url(#${goldId})`}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </g>

      {/* Open Primary Education Textbook */}
      <g>
        {/* Book cover shadow */}
        <path
          d="M15 37.8C20.8 35.6 26.4 36.4 32 39.6C37.6 36.4 43.2 35.6 49 37.8V46.2C43.2 44 37.6 44.8 32 48C26.4 44.8 20.8 44 15 46.2V37.8Z"
          fill="var(--color-bd-green-950)"
          opacity="0.65"
        />
        {/* Open pages */}
        <path
          d="M16.2 35.6C21.6 33.5 26.8 34.4 32 37.5C37.2 34.4 42.4 33.5 47.8 35.6V43.8C42.4 41.7 37.2 42.6 32 45.7C26.8 42.6 21.6 41.7 16.2 43.8V35.6Z"
          fill={`url(#${pagesId})`}
          stroke="var(--color-logo-emerald-start)"
          strokeWidth="0.8"
        />
        {/* Center spine */}
        <line
          x1="32"
          y1="37.4"
          x2="32"
          y2="45.8"
          stroke="var(--color-logo-emerald-mid)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        {/* Page lines */}
        <path
          d="M20 38.4C23.2 37.8 26.2 38.2 28.8 39.4M20 41.2C23.2 40.6 26.2 41 28.8 42.2M44 38.4C40.8 37.8 37.8 38.2 35.2 39.4M44 41.2C40.8 40.6 37.8 41 35.2 42.2"
          stroke="var(--color-logo-emerald-start)"
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.45"
        />
        {/* Golden Institutional Bookmark Ribbon */}
        <path
          d="M30.4 45.6V52.4L32 51L33.6 52.4V45.6H30.4Z"
          fill={`url(#${goldId})`}
        />
      </g>
    </svg>
  );
}

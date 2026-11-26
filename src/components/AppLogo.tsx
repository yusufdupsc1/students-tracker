import React, { useId } from "react";

export interface AppLogoMarkProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Premium Royal Academic Emblem for Students Tracker.
 * Integrates an open book of wisdom, scholastic cap, and apex star in emerald & gold.
 */
export function AppLogoMark({
  size = 40,
  className = "",
  glow = true,
  ...props
}: AppLogoMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `logoBgGrad-${uid}`;
  const goldId = `logoGoldGrad-${uid}`;
  const pagesId = `logoPagesGrad-${uid}`;
  const glowId = `logoGlow-${uid}`;
  const min = Math.max(20, Math.round(size * 0.65));
  const vw = size * 0.14;
  const max = size;
  return (
    <svg
      style={{
        width: `clamp(${min}px, ${vw}vw, ${max}px)`,
        height: `clamp(${min}px, ${vw}vw, ${max}px)`,
      }}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      {...props}
    >
      <defs>
        {/* Outer squircle gradient */}
        <linearGradient
          id={bgId}
          x1="0"
          y1="0"
          x2="48"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#065f46" />
          <stop offset="50%" stopColor="#047857" />
          <stop offset="100%" stopColor="#022c22" />
        </linearGradient>

        {/* Gold metallic gradient */}
        <linearGradient
          id={goldId}
          x1="8"
          y1="8"
          x2="40"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="35%" stopColor="#facc15" />
          <stop offset="70%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#ca8a04" />
        </linearGradient>

        {/* Book pages gradient */}
        <linearGradient
          id={pagesId}
          x1="12"
          y1="20"
          x2="36"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#d1fae5" />
        </linearGradient>

        {/* Subtle drop shadow / glow */}
        {glow && (
          <filter
            id={glowId}
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
            filterUnits="userSpaceOnUse"
          >
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2"
              floodColor="#047857"
              floodOpacity="0.45"
            />
          </filter>
        )}
      </defs>

      {/* Outer rounded squircle badge */}
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="13"
        fill={`url(#${bgId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="1.5"
        filter={glow ? `url(#${glowId})` : undefined}
      />

      {/* Subtle inner highlight border */}
      <rect
        x="3"
        y="3"
        width="42"
        height="42"
        rx="11.5"
        fill="none"
        stroke="white"
        strokeWidth="0.8"
        strokeOpacity="0.2"
      />

      {/* Rising Sun / Dawn Rays at the top */}
      <circle cx="24" cy="15" r="5" fill={`url(#${goldId})`} opacity="0.35" />
      <path
        d="M24 7V9.5M19 8.5L20.5 10.5M29 8.5L27.5 10.5"
        stroke={`url(#${goldId})`}
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Graduation Cap / Mortarboard Apex */}
      <polygon
        points="24,10 33,14 24,18 15,14"
        fill={`url(#${goldId})`}
        stroke="#78350f"
        strokeWidth="0.4"
      />
      <path
        d="M31 15v4c0 1.2-3.1 2.2-7 2.2s-7-1-7-2.2v-4"
        fill="none"
        stroke={`url(#${goldId})`}
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="33" cy="16.5" r="1.2" fill="#fef08a" />
      <line
        x1="33"
        y1="16.5"
        x2="33"
        y2="20"
        stroke="#fef08a"
        strokeWidth="0.9"
        strokeLinecap="round"
      />

      {/* Open Scholastic Book */}
      <g transform="translate(0, 5)">
        {/* Backing pages shadow */}
        <path
          d="M12 28C16 26.5 20 27 24 29C28 27 32 26.5 36 28V31C32 29.5 28 30 24 32C20 30 16 29.5 12 31V28Z"
          fill="#064e3b"
          opacity="0.6"
        />

        {/* Main open book pages */}
        <path
          d="M11 26C15.5 24.2 19.5 24.8 24 27C28.5 24.8 32.5 24.2 37 26V29C32.5 27.2 28.5 27.8 24 30C19.5 27.8 15.5 27.2 11 29V26Z"
          fill={`url(#${pagesId})`}
          stroke="#065f46"
          strokeWidth="0.6"
        />

        {/* Central Book Spine Divider */}
        <line
          x1="24"
          y1="26.8"
          x2="24"
          y2="30.2"
          stroke="#047857"
          strokeWidth="1"
          strokeLinecap="round"
        />

        {/* Golden Ribbon Marker Hanging Below */}
        <path
          d="M23 30.2V34.5L24 33.8L25 34.5V30.2H23Z"
          fill={`url(#${goldId})`}
        />
      </g>

      {/* Apex 4-Point Learning Star */}
      <path
        d="M24 10.5L24.8 12.3L26.6 13.1L24.8 13.9L24 15.7L23.2 13.9L21.4 13.1L23.2 12.3Z"
        fill="#ffffff"
        opacity="0.95"
      />
    </svg>
  );
}

export interface AppLogoProps {
  size?: number;
  theme?: "dark" | "light";
  title?: string;
  subtitle?: string;
  showSubtitle?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * Complete Brand Lockup combining AppLogoMark + Typography.
 * - `theme="light"`: Light text (for dark sidebars, dark hero banners)
 * - `theme="dark"`: Dark text (for white topbars, clean modals)
 */
export function AppLogo({
  size = 38,
  theme = "light",
  title = "Students Management System",
  subtitle = "ডিজিটাল রেজাল্ট ও FLN সিস্টেম",
  showSubtitle = true,
  className = "",
  onClick,
}: AppLogoProps) {
  const isLightText = theme === "light";

  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`inline-flex items-center gap-3 select-none max-w-full min-w-0 ${onClick ? "cursor-pointer" : ""} ${className}`}
    >
      <AppLogoMark size={size} />
      <div className="min-w-0">
        <div
          className={`font-heading leading-tight truncate app-logo-title ${
            isLightText ? "text-white" : "text-gray-900 dark:text-slate-100"
          }`}
        >
          {title}
        </div>
        {showSubtitle && (
          <p
            className={`truncate app-logo-subtitle ${isLightText ? "text-emerald-200/80" : "text-emerald-800/80 dark:text-emerald-300"}`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

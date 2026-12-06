import type React from "react";

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string | undefined;
  size?: number | undefined;
}

export function prepareSvgProps(props: IconProps, defaultClass = "w-5 h-5") {
  const { className, size, style, ...rest } = props;
  const hasDim = className && /\b(w-|h-|size-)/.test(className);
  const finalClass = className
    ? hasDim
      ? className
      : `${defaultClass} ${className}`
    : defaultClass;
  const width = size ? size : undefined;
  const height = size ? size : undefined;
  const finalStyle = size
    ? {
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        ...style,
      }
    : style;

  return {
    className: finalClass,
    width,
    height,
    style: finalStyle,
    ...rest,
  };
}

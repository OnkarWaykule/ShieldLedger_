import React from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-gold text-[#F2F4F3] dark:text-[#12181F] hover:bg-[#1E6B3D] dark:hover:bg-[#9EC7EC] focus-visible:ring-gold font-medium shadow-sm",
  secondary:
    "bg-elevated text-ink border border-line hover:bg-hover focus-visible:ring-gold",
  ghost:
    "text-ink-secondary hover:text-ink hover:bg-hover focus-visible:ring-gold",
  danger:
    "bg-semantic-danger text-white hover:opacity-90 focus-visible:ring-semantic-danger",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs",
  md: "min-h-[44px] sm:min-h-0 px-4 py-2 text-sm",
  lg: "min-h-[48px] sm:min-h-0 px-5 py-2.5 text-[0.9375rem]",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-btn font-medium whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

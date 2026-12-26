import * as React from "react";

import { cn } from "@/lib/utils";

interface BrandMarkProps {
  /** Optional custom icon override; defaults to The Splice-Notch "C" mark. */
  icon?: React.ReactNode;
  className?: string;
}

/** The Splice-Notch "C": bold architectural arc split by one registration cut (cinema + fix). */
export function BrandMark({ icon, className }: BrandMarkProps) {
  return (
    <span
      data-brand-mark-slot="active"
      aria-hidden="true"
      className={cn("inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center", className)}
    >
      {icon ?? (
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="h-[20px] w-[20px]"
          aria-hidden="true"
        >
          {/* Upper arc shifted slightly right to evoke a film splice aligning two strips */}
          <path
            d="M25.5 9.2A11.5 11.5 0 0 0 6.1 14.5h6.1a5.8 5.8 0 0 1 9.5-2.1l3.8-3.2Z"
            fill="currentColor"
          />
          <path
            d="M4.6 17.5A11.5 11.5 0 0 0 24.4 23l-3.7-3.3a5.8 5.8 0 0 1-10-2.2H4.6Z"
            fill="currentColor"
          />
          <rect x="21.5" y="14.5" width="6.5" height="3" fill="var(--hero-accent-active, var(--accent))" />
        </svg>
      )}
    </span>
  );
}

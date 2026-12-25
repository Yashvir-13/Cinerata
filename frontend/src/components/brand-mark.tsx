import * as React from "react";

import { cn } from "@/lib/utils";

interface BrandMarkProps {
  /** Reserved slot for the future SVG mark so header and /login won't shift layout. */
  icon?: React.ReactNode;
  className?: string;
}

export function BrandMark({ icon, className }: BrandMarkProps) {
  if (!icon) {
    return (
      <span
        data-brand-mark-slot="reserved"
        aria-hidden="true"
        className={cn("inline-flex shrink-0 items-center justify-center empty:hidden", className)}
      />
    );
  }
  return (
    <span
      data-brand-mark-slot="active"
      aria-hidden="true"
      className={cn("inline-flex h-5 w-5 shrink-0 items-center justify-center", className)}
    >
      {icon}
    </span>
  );
}

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 cursor-pointer rounded-[2px]",
  {
    variants: {
      variant: {
        default: "bg-ink text-bg hover:bg-accent hover:text-on-accent",
        accent: "bg-accent text-on-accent hover:opacity-90",
        outline:
          "border border-hairline bg-transparent text-ink hover:border-ink hover:bg-mat",
        ghost: "bg-transparent text-muted hover:text-ink hover:bg-mat",
        link: "bg-transparent text-ink underline underline-offset-4 decoration-accent hover:text-accent p-0 h-auto",
      },
      size: {
        default: "min-h-10 px-5 py-2.5",
        sm: "min-h-8 px-3 py-1.5",
        lg: "min-h-12 px-6 py-3",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { buttonVariants };

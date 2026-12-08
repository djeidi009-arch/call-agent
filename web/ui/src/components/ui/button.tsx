import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-[var(--ease-out-expo)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "text-white bg-[image:var(--gradient-cta)] hover:brightness-110 shadow-[0_6px_16px_-6px_rgb(219_39_119/0.5),inset_0_1px_0_rgb(255_255_255/0.22)] hover:shadow-[0_10px_22px_-8px_rgb(219_39_119/0.6),inset_0_1px_0_rgb(255_255_255/0.22)] transition-[filter,box-shadow,transform] duration-300",
        ink: "bg-ink text-white hover:bg-ink/85",
        outline: "border border-line-strong bg-panel text-ink hover:bg-canvas hover:border-faint/40",
        soft: "bg-canvas text-ink hover:bg-line/70",
        ghost: "text-muted hover:bg-canvas hover:text-ink",
        danger: "bg-danger text-white hover:bg-danger/90",
        "danger-soft": "bg-danger-soft text-danger hover:bg-danger/15",
      },
      size: {
        default: "h-10 px-4 text-[14px]",
        sm: "h-8 rounded-lg px-3 text-[13px]",
        lg: "h-11 px-5 text-[15px]",
        icon: "size-10",
        "icon-sm": "size-8 rounded-lg",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
Button.displayName = "Button";
export { buttonVariants };

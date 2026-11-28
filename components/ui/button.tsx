import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Кнопка. Состояния берутся только из семантических токенов:
 * hover → *-hover, active → *-active, disabled → surface-muted/muted-soft,
 * focus → общий focus-ring (2px + отступ 2px).
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium",
    "focus-ring outline-none",
    "transition-[color,background-color,border-color,box-shadow,transform] duration-150",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100",
    "active:scale-[0.985] [&_svg]:size-4 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-brand text-white shadow-[0_1px_0_#ffffff33_inset,0_6px_16px_-8px_var(--color-brand)] hover:bg-brand-hover active:bg-brand-active disabled:bg-surface-muted disabled:text-muted-soft",
        secondary:
          "border border-line bg-surface text-ink card-shadow hover:bg-surface-hover hover:border-line-strong disabled:bg-surface-sunken disabled:text-muted-soft",
        ghost:
          "text-muted hover:bg-surface-muted hover:text-ink disabled:text-muted-soft",
        outline:
          "border border-line bg-transparent hover:border-line-strong hover:bg-surface disabled:text-muted-soft",
        danger:
          "bg-danger text-white hover:bg-danger-hover disabled:bg-surface-muted disabled:text-muted-soft",
        "danger-ghost":
          "text-danger hover:bg-danger-soft hover:text-danger-hover disabled:text-muted-soft",
        soft: "bg-brand-soft text-brand hover:bg-brand-soft-hover disabled:bg-surface-sunken disabled:text-muted-soft",
      },
      size: {
        sm: "h-8 px-3 text-[13px]",
        md: "h-10 px-4",
        lg: "h-11 px-5",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Действие выполняется: спиннер вместо иконки, кнопка заблокирована. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild,
  loading,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  if (asChild) {
    return (
      <Comp className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Comp>
    );
  }
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </Comp>
  );
}

export { buttonVariants };

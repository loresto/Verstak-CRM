import * as React from "react";
import { cn } from "@/lib/utils";

const tones: Record<string, string> = {
  slate: "bg-surface-muted text-muted ring-line",
  blue: "bg-info-soft text-info ring-info-line",
  amber: "bg-warning-soft text-warning ring-warning-line",
  violet: "bg-accent-soft text-accent ring-accent-line",
  green: "bg-success-soft text-success ring-success-line",
  red: "bg-danger-soft text-danger ring-danger-line",
};

export function Badge({
  tone = "slate",
  dot,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones | string; dot?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium ring-1 ring-inset",
        tones[tone] ?? tones.slate,
        className
      )}
      {...props}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current opacity-70" /> : null}
      {props.children}
    </span>
  );
}

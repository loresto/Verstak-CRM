import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Акцент карточки — имя токена, а не hex: цвет живёт в globals.css. */
export type StatAccent = "brand" | "success" | "warning" | "danger" | "info" | "muted";

const ACCENT: Record<StatAccent, string> = {
  brand: "var(--color-brand)",
  success: "var(--color-success-bright)",
  warning: "var(--color-warning-strong)",
  danger: "var(--color-danger)",
  info: "var(--color-info-bright)",
  muted: "var(--color-muted)",
};

export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  accent = "brand",
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  accent?: StatAccent;
  className?: string;
}) {
  const color = ACCENT[accent] ?? ACCENT.brand;
  return (
    <div
      className={cn(
        "rounded-xl2 border border-line bg-surface p-5 card-shadow",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <p className="text-[12.5px] font-medium text-muted">{label}</p>
        <span
          className="grid size-8 place-items-center rounded-lg"
          style={{
            background: `color-mix(in srgb, ${color} 12%, transparent)`,
            color,
          }}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-3 text-[26px] font-semibold leading-none tracking-[-0.03em]">{value}</p>
      {hint ? <p className="mt-2 text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}

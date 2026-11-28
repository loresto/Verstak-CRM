import { cn } from "@/lib/utils";
import { initials } from "@/lib/utils";

export function Avatar({
  name,
  color,
  className,
  size = 32,
}: {
  name: string;
  color?: string | null;
  className?: string;
  size?: number;
}) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white",
        className
      )}
      style={{ width: size, height: size, background: color || "var(--color-brand)" }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

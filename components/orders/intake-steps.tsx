import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type IntakeStep = {
  key: string;
  label: string;
  /** якорь подраздела внутри этапа приёмки */
  href: string;
  hint: string;
  done: boolean;
};

/**
 * Статус приёмки внутри этапа: одна строка «заполнено N из 5» и чипы
 * подшагов. Своего прогресс-бара нет — прогресс показывает только степпер этапов.
 */
export function IntakeSteps({ steps }: { steps: IntakeStep[] }) {
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  return (
    <div className="space-y-2.5">
      <p className="text-[11.5px] text-muted">
        Заполнено {done} из {steps.length}
        {next ? (
          <>
            {" · "}Дальше: <span className="font-medium text-ink">{next.label}</span> — {next.hint}
          </>
        ) : (
          <span className="text-success"> · Приёмка оформлена полностью</span>
        )}
      </p>

      <ol className="flex flex-wrap gap-1.5">
        {steps.map((s, idx) => (
          <li key={s.key} className="min-w-0">
            <Link
              href={`#${s.href}`}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] transition-colors",
                s.done
                  ? "border-line bg-surface text-muted hover:bg-surface-hover"
                  : s === next
                    ? "border-brand/30 bg-brand-soft font-medium text-brand hover:bg-brand-soft"
                    : "border-line bg-surface text-muted hover:bg-surface-hover"
              )}
            >
              <span
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full border text-[9px] font-semibold",
                  s.done
                    ? "border-success-bright bg-success-bright text-white"
                    : s === next
                      ? "border-brand bg-surface text-brand"
                      : "border-line text-muted"
                )}
              >
                {s.done ? <Check className="size-2.5" strokeWidth={3} /> : idx + 1}
              </span>
              <span className="shrink-0">{s.label}</span>
              <span className="truncate text-muted-soft">{s.hint}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

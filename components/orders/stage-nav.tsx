"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type StageItem = {
  key: string;
  label: string;
  /** Короткий факт: «3 из 5», «без решения: 2», «долг 20 300 ₽». */
  hint: string;
  done: boolean;
};

/**
 * Один прогресс на всю страницу: этапы наряда. Активный этап открыт,
 * остальные ведут на него же через ?stage=. Внутренние подшаги приёмки
 * своего прогресса больше не рисуют.
 */
export function StageNav({
  orderId,
  stages,
  active,
}: {
  orderId: number;
  stages: StageItem[];
  active: string;
}) {
  const box = React.useRef<HTMLDivElement>(null);

  // На телефоне активный шаг прокручиваем в видимую зону.
  React.useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current="step"]');
    el?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [active]);

  return (
    <nav
      aria-label="Этапы наряда"
      className="sticky top-16 z-10 -mx-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6"
    >
      <div ref={box} className="scrollbar-thin flex gap-1.5 overflow-x-auto">
        {stages.map((s, i) => {
          const isActive = s.key === active;
          return (
            <Link
              key={s.key}
              href={`/orders/${orderId}?stage=${s.key}`}
              aria-current={isActive ? "step" : undefined}
              className={cn(
                "flex min-w-[138px] shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors",
                isActive
                  ? "border-brand/30 bg-brand-soft"
                  : "border-line bg-surface hover:bg-surface-hover"
              )}
            >
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border text-[10.5px] font-semibold",
                  s.done
                    ? "border-success-bright bg-success-bright text-white"
                    : isActive
                      ? "border-brand bg-surface text-brand"
                      : "border-line text-muted"
                )}
              >
                {s.done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-[12.5px]",
                    isActive ? "font-medium text-brand" : "text-ink"
                  )}
                >
                  {s.label}
                </span>
                <span className="block truncate text-[10.5px] text-muted">{s.hint}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

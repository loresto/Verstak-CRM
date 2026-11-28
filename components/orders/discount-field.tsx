"use client";

import { Label, Input } from "@/components/ui/input";
import { cn, money } from "@/lib/utils";

export type DiscountMode = "amount" | "pct";

/**
 * Ручная скидка в заказ-наряде: сумма в ₽ или процент.
 * Управляемый компонент — режим и значение живут у родителя (итоги формы
 * пересчитываются от того же состояния). В форму кладётся готовая пара:
 * discount (₽) и discount_pct (процент, 0 — режим суммы).
 */
export function DiscountField({
  subtotal,
  mode,
  value,
  onChange,
  className,
}: {
  /** Подытог по позициям — процент считается от него. */
  subtotal: number;
  mode: DiscountMode;
  value: number;
  onChange: (next: { mode: DiscountMode; value: number }) => void;
  className?: string;
}) {
  const rub = mode === "pct" ? Math.round((subtotal * value) / 100) : value;
  const max = mode === "pct" ? 100 : undefined;

  const btn = (m: DiscountMode, title: string) => (
    <button
      type="button"
      title={m === "pct" ? "Скидка в процентах" : "Скидка суммой в рублях"}
      aria-pressed={mode === m}
      onClick={() => onChange({ mode: m, value })}
      className={cn(
        "h-10 min-w-10 rounded-lg px-2.5 text-[13px] font-medium transition-colors",
        mode === m
          ? "bg-brand-soft text-brand"
          : "text-muted hover:bg-surface-hover hover:text-ink"
      )}
    >
      {title}
    </button>
  );

  return (
    <div className={className}>
      <Label>Скидка</Label>
      <div className="flex items-stretch gap-1.5">
        <div
          role="group"
          aria-label="Единица скидки"
          className="flex shrink-0 items-center gap-0.5 rounded-xl border border-line bg-surface p-0.5"
        >
          {btn("amount", "₽")}
          {btn("pct", "%")}
        </div>
        <Input
          type="number"
          min={0}
          max={max}
          step={mode === "pct" ? 1 : 100}
          value={value === 0 ? "" : value}
          placeholder="0"
          onChange={(e) => {
            const n = Math.max(0, Number(e.target.value) || 0);
            onChange({ mode, value: mode === "pct" ? Math.min(100, n) : n });
          }}
          aria-label={mode === "pct" ? "Скидка, %" : "Скидка, ₽"}
        />
      </div>
      <input type="hidden" name="discount" value={rub} />
      <input type="hidden" name="discount_pct" value={mode === "pct" ? value : 0} />
      <p className="mt-1 text-[11px] text-muted">
        {rub > 0
          ? `−${money(rub)} от ${money(subtotal)}${mode === "pct" ? ` · ${value}%` : ""}`
          : "Без скидки"}
      </p>
    </div>
  );
}
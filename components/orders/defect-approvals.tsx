"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { setItemApproval } from "@/app/(app)/orders/actions";
import type { OrderItemRow } from "@/lib/types";
import { cn, money } from "@/lib/utils";

/** Согласование работ клиентом: отметки попадают в печатную дефектную ведомость. */
export function DefectApprovals({ orderId, items }: { orderId: number; items: OrderItemRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function toggle(item: OrderItemRow, approval: "approved" | "declined") {
    const next = item.approval === approval ? "pending" : approval;
    start(async () => {
      const res = await setItemApproval(orderId, item.id, next);
      if (!res.ok) {
        toast.error(res.error || "Не сохранилось");
        return;
      }
      router.refresh();
    });
  }

  const approved = items.filter((i) => i.approval === "approved");
  const declined = items.filter((i) => i.approval === "declined");
  const sum = (rows: OrderItemRow[]) => rows.reduce((acc, i) => acc + i.qty * i.price, 0);

  if (items.length === 0) {
    return (
      <p className="text-[12.5px] text-muted">
        Позиций нет — добавьте работы в блоке «Работы и запчасти», затем отметьте решение клиента.
      </p>
    );
  }

  return (
    <div>
      <div className="divide-y divide-line rounded-xl border border-line">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
            <span className="min-w-[140px] flex-1 text-[13px]">
              <span className="mr-1.5 text-[10px] uppercase text-muted">
                {i.kind === "part" ? "запч." : "раб."}
              </span>
              {i.name}
            </span>
            <span className="w-20 text-right text-[12.5px] tabular-nums text-muted">
              {money(i.qty * i.price)}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => toggle(i, "approved")}
                aria-pressed={i.approval === "approved"}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[12px] transition-colors",
                  i.approval === "approved"
                    ? "border-success-bright bg-success-soft font-medium text-success"
                    : "border-line text-muted hover:bg-surface-hover"
                )}
              >
                <Check className="size-3.5" strokeWidth={3} /> Согласовано
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => toggle(i, "declined")}
                aria-pressed={i.approval === "declined"}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[12px] transition-colors",
                  i.approval === "declined"
                    ? "border-danger-line bg-danger-soft font-medium text-danger"
                    : "border-line text-muted hover:bg-surface-hover"
                )}
              >
                <X className="size-3.5" strokeWidth={3} /> Отказ
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1.5 text-[12.5px]">
        <div className="flex justify-between">
          <span className="text-muted">Согласовано работ</span>
          <span className="tabular-nums text-success">
            {approved.length} на {money(sum(approved))}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Отказ клиента</span>
          <span className="tabular-nums text-danger">
            {declined.length} на {money(sum(declined))}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Без решения</span>
          <span className="tabular-nums">{items.length - approved.length - declined.length}</span>
        </div>
      </div>

      <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
        Эти отметки печатаются в дефектной ведомости: кнопка «Дефектная ведомость» в блоке документов.
        Повторное нажатие снимает отметку.
      </p>
    </div>
  );
}

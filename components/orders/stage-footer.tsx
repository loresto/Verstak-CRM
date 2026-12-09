"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closeOrderAndPrintAct } from "@/app/(app)/orders/actions";

/**
 * Липкая полоса внизу карточки наряда: главное действие активного этапа
 * всегда на виду, без прокрутки в конец страницы.
 */
export function StageFooter({
  orderId,
  index,
  total,
  label,
  prev,
  next,
  hint,
  closing,
}: {
  orderId: number;
  index: number;
  total: number;
  label: string;
  /** Ключ предыдущего этапа. */
  prev?: string;
  /** Ключ и подпись следующего этапа. */
  next?: { key: string; label: string };
  hint?: string;
  /** На этапе закрытия — кнопка «Закрыть наряд и напечатать акт». */
  closing?: { closed: boolean; canClose: boolean; hint: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function close() {
    if (!closing || (!closing.closed && !closing.canClose)) return;
    start(async () => {
      const res = await closeOrderAndPrintAct(orderId);
      if (!res.ok) {
        toast.error(res.error || "Не получилось");
        router.refresh();
        return;
      }
      toast.success(res.closed ? "Наряд закрыт, акт в очереди печати" : "Акт в очереди печати");
      router.refresh();
    });
  }

  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-4 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11.5px] text-muted">
          Этап {index + 1} из {total} · {label}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {prev ? (
            <Button asChild size="sm" variant="secondary">
              <Link href={`/orders/${orderId}?stage=${prev}`}>
                <ChevronLeft className="size-3.5" /> Назад
              </Link>
            </Button>
          ) : null}

          {closing ? (
            <Button size="sm" disabled={pending || (!closing.closed && !closing.canClose)} onClick={close}>
              <Printer className="size-4" />
              {pending
                ? "Сохраняю…"
                : closing.closed
                  ? "Напечатать акт"
                  : "Закрыть наряд и напечатать акт"}
            </Button>
          ) : next ? (
            <Button asChild size="sm">
              <Link href={`/orders/${orderId}?stage=${next.key}`}>
                {next.label} <ChevronRight className="size-3.5" />
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
      {(closing ? closing.hint : hint) ? (
        <p className="mt-1 text-[11px] text-muted">{closing ? closing.hint : hint}</p>
      ) : null}
    </div>
  );
}

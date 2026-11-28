"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BadgeCheck, Banknote, Loader2, RotateCcw, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { approveMonth, payMonth, revokeMonth } from "@/app/(app)/salary/actions";
import type { PayrollStatus } from "@/lib/payroll";

/**
 * Жизненный цикл начисления: начислено → утверждено → выплачено.
 * Выплаченный месяц не отменяется — история остаётся неизменной.
 */
export function PayrollActions({
  masterId,
  period,
  status,
}: {
  masterId: number;
  period: string;
  status: PayrollStatus | null;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okText: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error || "Не получилось");
        return;
      }
      toast.success(okText);
      router.refresh();
    });

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
      <Link
        href={`/salary/payslip/${masterId}/${period}`}
        target="_blank"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[11.5px] text-muted hover:bg-surface-hover"
      >
        <FileText className="size-3.5" /> Расчётный лист
      </Link>

      {!status ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => run(() => approveMonth(masterId, period), "Начисления утверждены")}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />}
          Утвердить
        </Button>
      ) : status === "approved" ? (
        <>
          <Button size="sm" disabled={pending} onClick={() => run(() => payMonth(masterId, period), "Выплата отмечена")}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
            Выплачено
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            title="Отменить утверждение"
            onClick={() => run(() => revokeMonth(masterId, period), "Утверждение отменено")}
          >
            <RotateCcw className="size-4" />
          </Button>
        </>
      ) : (
        <span className="text-[11.5px] font-medium text-success">Выплачено</span>
      )}
    </div>
  );
}

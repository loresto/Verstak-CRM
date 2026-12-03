"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { deletePayment } from "@/app/(app)/cash/actions";

/** Сторно платежа: возвращает сумму в долг наряда, поэтому спрашиваем подтверждение. */
export function DeletePaymentButton({ id, amount }: { id: number; amount: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      title="Сторнировать платёж"
      className="text-muted-soft transition-colors hover:text-ink disabled:opacity-40"
      onClick={() => {
        if (!confirm(`Сторнировать платёж на ${amount}? Сумма вернётся в долг наряда.`)) return;
        start(async () => {
          const res = await deletePayment(id);
          if (!res.ok) {
            toast.error(res.error || "Не получилось");
            return;
          }
          toast.success("Платёж сторнирован");
          router.refresh();
        });
      }}
    >
      <Trash2 className="size-3.5" />
    </button>
  );
}

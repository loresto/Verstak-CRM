"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { claimPaid } from "@/app/(app)/orders/actions";

/** Клиент подтверждает, что перевёл деньги. Это заявка, а не зачисление. */
export function ClaimButton({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (done) {
    return (
      <div className="rounded-xl bg-success-soft px-3 py-2.5 text-center text-[12.5px] text-success">
        Спасибо! Приёмщик проверит поступление и подтвердит оплату.
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant="secondary"
      className="w-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await claimPaid(token);
          if (!res.ok) {
            toast.error(res.error || "Не получилось отправить");
            return;
          }
          setDone(true);
        })
      }
    >
      Я оплатил(а) — сообщить в сервис
    </Button>
  );
}

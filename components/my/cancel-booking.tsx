"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelBookingByToken } from "@/app/my/actions";

/** Отмена записи в кабинете клиента: сначала вопрос, потом действие. */
export function CancelBookingButton({
  token,
  bookingId,
}: {
  token: string;
  bookingId: number;
}) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        Отменить
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11.5px] text-muted">Отменить запись?</span>
      <Button
        type="button"
        variant="danger-ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await cancelBookingByToken(token, bookingId);
            if (!res.ok) {
              toast.error(res.error);
              setConfirming(false);
              return;
            }
            toast.success("Запись отменена");
          })
        }
      >
        {pending ? "Отменяем…" : "Да"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => setConfirming(false)}
      >
        Нет
      </Button>
    </div>
  );
}
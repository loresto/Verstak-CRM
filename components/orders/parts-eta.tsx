"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savePartsEta } from "@/app/(app)/orders/actions";

export function PartsEta({ orderId, value }: { orderId: number; value: string | null }) {
  const [eta, setEta] = useState(value ?? "");
  const [pending, start] = useTransition();

  return (
    <form
      className="flex items-end gap-2"
      action={(fd) =>
        start(async () => {
          const res = await savePartsEta(orderId, fd);
          if (!res.ok) {
            toast.error(res.error || "Не сохранилось");
            return;
          }
          toast.success("Срок записан, клиент уведомлён");
        })
      }
    >
      <label className="min-w-0 flex-1">
        <span className="mb-1 flex items-center gap-1.5 text-[11px] text-muted">
          <Truck className="size-3.5" /> Запчасти в пути
        </span>
        <Input
          name="parts_eta"
          value={eta}
          onChange={(e) => setEta(e.target.value)}
          placeholder="завтра после 14:00"
          maxLength={120}
        />
      </label>
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? "…" : "Сохранить"}
      </Button>
    </form>
  );
}

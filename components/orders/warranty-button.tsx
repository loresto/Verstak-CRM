"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createWarrantyOrder } from "@/app/(app)/orders/actions";

/** Оформить повторный ремонт как гарантийный случай со ссылкой на этот наряд. */
export function WarrantyButton({ orderId }: { orderId: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function create() {
    if (!window.confirm("Создать гарантийный наряд? Работы скопируются с нулевой ценой, клиент не платит.")) return;
    start(async () => {
      const res = await createWarrantyOrder(orderId);
      if (!res.ok || !res.id) {
        toast.error(res.error || "Не получилось создать гарантийный наряд");
        return;
      }
      toast.success("Гарантийный наряд создан");
      router.push(`/orders/${res.id}`);
    });
  }

  return (
    <Button type="button" size="sm" variant="secondary" onClick={create} disabled={pending}>
      <ShieldAlert className="size-4" /> Гарантийный случай
    </Button>
  );
}

"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { orderPart } from "@/app/(app)/catalog/actions";

export function PartOrderButton({ partId, ordered }: { partId: number; ordered: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  if (ordered) {
    return <span className="whitespace-nowrap text-[11px] text-muted">заказ отправлен</span>;
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      title="Отметить заказ поставщику и напомнить администратору в MAX"
      onClick={() =>
        start(async () => {
          const res = await orderPart(partId);
          if (!res.ok) {
            toast.error(res.error || "Не получилось");
            return;
          }
          toast.success("Заказ отмечен, администратору ушло сообщение");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <PackagePlus className="size-3.5" />}
      Заказать
    </Button>
  );
}

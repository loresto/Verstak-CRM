"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendMaintenanceAll, sendMaintenanceNudge } from "@/app/(app)/maintenance/actions";

export function NudgeButton({ vehicleId, disabled }: { vehicleId: number; disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending || disabled}
      onClick={() =>
        start(async () => {
          const res = await sendMaintenanceNudge(vehicleId);
          if (!res.ok) {
            toast.error(res.error || "Не отправилось");
            return;
          }
          toast.success("Напоминание отправлено в MAX");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <BellRing className="size-3.5" />}
      Напомнить
    </Button>
  );
}

export function NudgeAll({ count }: { count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending || count === 0}
      onClick={() =>
        start(async () => {
          const res = await sendMaintenanceAll();
          if (!res.ok) {
            toast.error(res.error || "Не получилось");
            return;
          }
          toast.success(
            `Отправлено: ${res.sent ?? 0}${res.failed ? `, ошибок: ${res.failed}` : ""}`
          );
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
      Напомнить всем ({count})
    </Button>
  );
}

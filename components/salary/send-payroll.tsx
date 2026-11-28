"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendPayrollToMaster } from "@/app/(app)/salary/actions";

export function SendPayroll({ masterId, period }: { masterId: number; period: string }) {
  const [pending, start] = useTransition();

  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      title="Отправить расчёт мастеру в MAX"
      onClick={() =>
        start(async () => {
          const res = await sendPayrollToMaster(masterId, period);
          if (!res.ok) {
            toast.error(res.error || "Не отправилось");
            return;
          }
          toast.success("Расчёт отправлен мастеру");
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
    </Button>
  );
}

"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryPrintJob } from "@/app/(app)/documents/actions";

/** Задание упало (нет принтера, агент выключен) — возвращаем его в очередь. */
export function RetryPrintButton({ jobId }: { jobId: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={() => {
        start(async () => {
          const res = await retryPrintJob(jobId);
          if (!res.ok) {
            toast.error(res.error || "Не получилось");
            return;
          }
          toast.success("Задание снова в очереди печати");
          router.refresh();
        });
      }}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
      Повторить печать
    </Button>
  );
}

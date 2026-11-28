"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Printer } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { queueDocumentPrint } from "@/app/(app)/documents/actions";

/**
 * Печать через компьютер: телефон только ставит задание в очередь,
 * а PDF на USB-принтер отправляет агент, запущенный на ПК.
 */
export function PrintToPcButton({
  documentId,
  online = true,
  className,
  variant = "secondary",
  label,
}: {
  documentId: number;
  online?: boolean;
  className?: string;
  variant?: ButtonProps["variant"];
  /** Одинаковая подпись на всех экранах; без неё на телефоне «Печать», на ПК «На принтер». */
  label?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function send() {
    start(async () => {
      const res = await queueDocumentPrint(documentId);
      if (!res.ok) {
        toast.error(res.error || "Не получилось отправить на печать");
        return;
      }
      if (res.already) {
        toast("Этот документ уже в очереди печати");
      } else if (online) {
        toast.success("Задание отправлено на компьютер — печатаем");
      } else {
        toast.warning("Задание в очереди. Печатный агент на компьютере не запущен", {
          description: "Запустите его на ПК: npm run print-agent — документ напечатается сам.",
        });
      }
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={pending}
      onClick={send}
      title="Печать на принтере, подключённом к компьютеру сервиса"
      className={cn("w-full sm:w-auto", className)}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
      {label ?? (
        <>
          <span className="sm:hidden">Печать</span>
          <span className="hidden sm:inline">На принтер</span>
        </>
      )}
    </Button>
  );
}

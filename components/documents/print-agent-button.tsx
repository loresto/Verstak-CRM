"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Кнопка «Включить агент печати»: запускает агент на этом компьютере из интерфейса CRM. */
export function PrintAgentButton({ online }: { online: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (online) {
    return (
      <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-success-soft px-3 text-[12.5px] font-medium text-success">
        <Printer className="size-3.5" /> Агент печати на связи
      </span>
    );
  }

  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const res = await fetch("/api/print-agent/start", { method: "POST" });
            const data = (await res.json()) as { ok: boolean; status?: string; error?: string };
            if (!res.ok || !data.ok) {
              toast.error(data.error || "Не удалось запустить агент");
              return;
            }
            toast.success(
              data.status === "already"
                ? "Агент печати уже запущен"
                : "Агент печати запускается — через несколько секунд он будет на связи"
            );
            // Агент пишет отметку «жив» сразу при старте — обновляем статус чуть позже.
            setTimeout(() => router.refresh(), 2500);
          } catch {
            toast.error("Сервер не ответил — попробуйте ещё раз");
          }
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
      Включить агент печати
    </Button>
  );
}

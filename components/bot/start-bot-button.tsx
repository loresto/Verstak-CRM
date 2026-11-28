"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Показывает состояние воркера и позволяет запустить его, не открывая терминал. */
export function StartBotButton({ online, lastPoll }: { online: boolean; lastPoll?: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (online) {
    return (
      <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-success-soft px-3 text-[12.5px] font-medium text-success">
        <Play className="size-3.5" /> Бот работает
        {lastPoll ? <span className="text-[11.5px] font-normal">· опрос в {lastPoll.slice(11, 16)}</span> : null}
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
            const res = await fetch("/api/bot/start", { method: "POST" });
            const data = (await res.json()) as { ok: boolean; status?: string; error?: string };
            if (!res.ok || !data.ok) {
              toast.error(data.error || "Не удалось запустить бота");
              return;
            }
            toast.success(
              data.status === "already"
                ? "Бот уже работает"
                : "Бот запускается — через несколько секунд он начнёт отвечать"
            );
            setTimeout(() => router.refresh(), 3000);
          } catch {
            toast.error("Сервер не ответил — попробуйте ещё раз");
          }
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
      Запустить бота
    </Button>
  );
}

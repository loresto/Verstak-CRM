"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Activity, BellRing, Loader2, Send, Link2, Unlink as UnlinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  botCheck,
  sendBotTest,
  unlinkBotLink,
  linkPhoneManually,
  runRemindersNow,
} from "@/app/(app)/bot/actions";

export function BotCheck() {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ max: string; ai: string } | null>(null);

  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await botCheck();
            setRes({
              max: r.max.ok ? `MAX: ${r.max.name || "подключён"}` : `MAX: ${r.max.error || "нет связи"}`,
              ai: r.ai.ok ? `ИИ: ${r.ai.model} отвечает` : `ИИ: ${r.ai.error || "нет ответа"}`,
            });
          })
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Activity className="size-4" />}
        Проверить подключение
      </Button>
      {res ? (
        <div className="space-y-1 text-[11.5px]">
          <p className={res.max.startsWith("MAX:") && !res.max.includes("нет") ? "text-success" : "text-danger"}>{res.max}</p>
          <p className={res.ai.includes("отвечает") ? "text-success" : "text-danger"}>{res.ai}</p>
        </div>
      ) : null}
    </div>
  );
}

export function ReminderRun() {
  const [pending, start] = useTransition();
  const [info, setInfo] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await runRemindersNow();
            if (!r.ok) {
              toast.error(r.messages[0] || "Не получилось");
              setInfo(r.messages[0] || null);
              return;
            }
            setInfo(
              `Отправлено: ${r.sent} · пропущено (уже было): ${r.skipped}${r.failed ? ` · ошибок: ${r.failed}` : ""}` +
                (r.messages.length ? `\n${r.messages.slice(0, 3).join("\n")}` : "")
            );
            toast.success(r.sent ? `Отправлено сообщений: ${r.sent}` : "Новых напоминаний нет");
          })
        }
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
        Отправить напоминания сейчас
      </Button>
      {info ? <p className="whitespace-pre-wrap text-[11.5px] text-muted">{info}</p> : null}
    </div>
  );
}

export function TestSend({ userId }: { userId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Отправить тестовое сообщение"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await sendBotTest(userId, "Тест связи из Верстака ✅");
          if (!r.ok) { toast.error(r.error || "Не отправилось"); return; }
          toast.success("Сообщение ушло в MAX");
        })
      }
    >
      <Send className="size-3.5" />
    </Button>
  );
}

export function Unlink({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Отвязать"
      disabled={pending}
      onClick={() => {
        if (!confirm("Отвязать этот MAX-аккаунт от клиента?")) return;
        start(async () => {
          const r = await unlinkBotLink(id);
          if (!r.ok) { toast.error(r.error || "Не получилось"); return; }
          toast.success("Связка удалена");
          router.refresh();
        });
      }}
    >
      <UnlinkIcon className="size-3.5" />
    </Button>
  );
}

export function ManualLink() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={(fd) =>
        start(async () => {
          const r = await linkPhoneManually(fd);
          if (!r.ok) { toast.error(r.error || "Не получилось"); return; }
          toast.success("Клиент привязан к MAX");
          router.refresh();
        })
      }
    >
      <Input name="phone" placeholder="Телефон клиента" className="h-9 w-[190px]" />
      <Input name="max_user_id" placeholder="MAX user_id" className="h-9 w-[160px]" />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        <Link2 className="size-3.5" /> Привязать
      </Button>
    </form>
  );
}

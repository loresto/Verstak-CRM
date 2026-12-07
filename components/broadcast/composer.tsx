"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/input";
import { BROADCAST_KINDS, type BroadcastKind } from "@/lib/constants";
import { BROADCAST_TEMPLATES, PLACEHOLDERS } from "@/lib/broadcast";
import { sendBroadcast, type BroadcastResult } from "@/app/(app)/broadcast/actions";
import { cn } from "@/lib/utils";

export function BroadcastComposer({
  counts,
  target,
}: {
  counts: Record<BroadcastKind, number>;
  /** Адресная рассылка: конкретные клиенты из списка. */
  target?: { ids: number[]; count: number };
}) {
  const [kind, setKind] = useState<BroadcastKind>("ready");
  const [template, setTemplate] = useState(BROADCAST_TEMPLATES[0].key);
  const [text, setText] = useState(BROADCAST_TEMPLATES[0].text);
  const [result, setResult] = useState<BroadcastResult | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const audience = BROADCAST_KINDS.find((k) => k.value === kind);
  const recipients = target ? target.count : counts[kind] ?? 0;

  function pick(key: string) {
    setTemplate(key);
    const t = BROADCAST_TEMPLATES.find((x) => x.key === key);
    if (t) setText(t.text);
    setResult(null);
  }

  function submit() {
    if (!text.trim()) return toast.error("Напишите текст сообщения");
    if (!recipients) return toast.error("В этой аудитории нет получателей с MAX");
    start(async () => {
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("template", template);
      fd.set("text", text);
      if (target) fd.set("clients", target.ids.join(","));
      const res = await sendBroadcast(fd);
      setResult(res);
      if (res.ok) {
        toast.success(`Отправлено: ${res.sent}${res.failed ? `, ошибок: ${res.failed}` : ""}`);
        router.refresh();
      } else {
        toast.error(res.error || "Не отправилось");
      }
    });
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">Новая рассылка</h2>
          <p className="text-[12.5px] text-muted">
            Уходит в MAX-бот клиентам, у которых привязан телефон
          </p>
        </div>
        <span className="rounded-lg bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand">
          {recipients} получателей
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {BROADCAST_TEMPLATES.map((t) => (
          <button
            key={t.key}
            type="button"
            title={t.hint}
            onClick={() => pick(t.key)}
            className={cn(
              "h-8 rounded-lg border px-3 text-[12px] transition-colors",
              template === t.key
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 grid-cols-1 sm:grid-cols-2">
        {target ? (
          <Field label="Аудитория" hint="Клиенты, отмеченные в списке на странице «Клиенты»">
            <div className="flex h-9 items-center rounded-lg border border-line bg-surface-hover px-3 text-[12.5px]">
              Выбрано клиентов: {target.count} из {target.ids.length}
            </div>
          </Field>
        ) : (
          <Field label="Аудитория" hint={audience?.hint}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as BroadcastKind)}>
              {BROADCAST_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label} — {counts[k.value] ?? 0}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="text-[11.5px] text-muted">
          <p className="mb-1.5 font-medium text-ink">Подстановки</p>
          <div className="flex flex-wrap gap-1">
            {PLACEHOLDERS.map((p) => (
              <code key={p} className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[10.5px]">
                {p}
              </code>
            ))}
          </div>
        </div>
      </div>

      <Field label="Текст сообщения" className="mt-4">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={9}
          placeholder="Например: {имя}, ваш {авто} готов к выдаче 👋"
          className="min-h-[190px]"
        />
      </Field>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] text-muted">
          До 120 получателей за раз. Пустые плейсхолдеры аккуратно убираются.
        </p>
        <Button onClick={submit} disabled={pending || !recipients}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {pending ? "Отправляем…" : "Отправить"}
        </Button>
      </div>

      {result ? (
        <div
          className={cn(
            "mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-[12.5px]",
            result.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
          )}
        >
          {result.ok ? <CheckCircle2 className="mt-0.5 size-4" /> : <AlertTriangle className="mt-0.5 size-4" />}
          <span>
            {result.ok
              ? `Отправлено ${result.sent} из ${result.total}${result.failed ? `, ошибок ${result.failed}` : ""}${
                  result.skipped ? `, отложено ${result.skipped}` : ""
                }.`
              : result.error}
          </span>
        </div>
      ) : null}
    </Card>
  );
}

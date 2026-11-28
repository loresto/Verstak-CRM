"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Lightbulb, Loader2, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  offerFreeSlotAction,
  planForToday,
  rateInsight,
  remindDebtors,
} from "@/app/(app)/assistant/actions";
import type { Insight, InsightLevel } from "@/lib/insights";

const TONE: Record<InsightLevel, "red" | "amber" | "blue" | "green"> = {
  danger: "red",
  warning: "amber",
  info: "blue",
  good: "green",
};

const LABEL: Record<InsightLevel, string> = {
  danger: "срочно",
  warning: "важно",
  info: "к сведению",
  good: "хорошо",
};

/** Что требует внимания: сигналы собраны по базе, ИИ только собирает из них план. */
export function AssistantInsights({ items }: { items: Insight[] }) {
  const [plan, setPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  return (
    <section className="rounded-xl2 border border-line bg-surface p-5 card-shadow">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Что требует внимания</h2>
          <p className="text-[12.5px] text-muted">
            Правила по базе: долги, зависшие наряды, пустые посты, склад, явка, мастера
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await planForToday();
              if (!res.ok) {
                setError(res.error || "Не получилось");
                return;
              }
              setPlan(res.answer || "");
            })
          }
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          Собери план на сегодня
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 rounded-xl bg-success-soft px-4 py-3 text-[12.5px] text-success">
          Сигналов нет: долгов, зависших нарядов и пустых постов не видно.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {items.map((i) => (
            <article key={i.id} className="rounded-xl border border-line bg-surface-sunken p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge tone={TONE[i.level]}>{LABEL[i.level]}</Badge>
                  <button
                    type="button"
                    title="Полезно — поднять в списке"
                    aria-label="Сигнал полезен"
                    className="rounded-md p-1 text-muted transition hover:bg-surface hover:text-success"
                    onClick={() => {
                      void rateInsight(i.id, "up");
                      setNote({ id: i.id, text: "Спасибо, сигнал будет выше." });
                    }}
                  >
                    <ThumbsUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Шум — скрыть после двух отметок"
                    aria-label="Сигнал шумит"
                    className="rounded-md p-1 text-muted transition hover:bg-surface hover:text-danger"
                    onClick={() => {
                      void rateInsight(i.id, "down");
                      setNote({ id: i.id, text: "Понял, сигнал станет ниже. Два таких — и он уйдёт." });
                    }}
                  >
                    <ThumbsDown className="size-3.5" />
                  </button>
                </div>
                {i.href ? (
                  <Link
                    href={i.href}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-brand transition hover:text-brand-active"
                  >
                    Открыть <ArrowRight className="size-3.5" />
                  </Link>
                ) : null}
              </div>
              <p className="mt-2 text-[13px] font-medium leading-snug">{i.title}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">{i.detail}</p>
              {i.action ? (
                <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink">
                  <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" />
                  {i.action}
                </p>
              ) : null}
              {i.actionKey ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2.5"
                  disabled={acting === i.id}
                  onClick={async () => {
                    setActing(i.id);
                    const res =
                      i.actionKey === "remind-debt"
                        ? await remindDebtors().then((r) => ({
                            text: `Напоминания отправлены: ${r.sent} из ${r.total}.`,
                          }))
                        : await offerFreeSlotAction().then((r) => ({ text: r.text }));
                    setActing(null);
                    setNote({ id: i.id, text: res.text });
                  }}
                >
                  {acting === i.id ? <Loader2 className="size-4 animate-spin" /> : null}
                  {i.actionKey === "remind-debt" ? "Напомнить должникам" : "Предложить окно"}
                </Button>
              ) : null}
              {note && note.id === i.id ? (
                <p className="mt-2 text-[11.5px] text-muted">{note.text}</p>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {plan ? (
        <div className="mt-4 whitespace-pre-wrap rounded-xl border border-brand/20 bg-brand-soft px-4 py-3 text-[12.5px] leading-relaxed text-ink">
          <p className="mb-1 font-medium">План от ИИ</p>
          {plan}
        </div>
      ) : null}
      {error ? <p className="form-error mt-3">{error}</p> : null}
    </section>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { analyticsAdvice } from "@/app/(app)/analytics/actions";

/**
 * Разбор периода с ИИ. Цифры и прогноз считает сервер по базе,
 * модель объясняет их и предлагает шаги — ответ не является источником сумм.
 */
export function AiForecast({ from, to }: { from: string; to: string }) {
  const [answer, setAnswer] = useState("");
  const [model, setModel] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function run() {
    setError("");
    start(async () => {
      const res = await analyticsAdvice(from, to);
      if (!res.ok) {
        setError(res.error || "Не получилось получить разбор");
        return;
      }
      setAnswer(res.answer || "");
      setModel(res.model || "");
    });
  }

  return (
    <Card className="mt-4 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line p-4">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Sparkles className="size-4 text-brand" /> Разбор с ИИ
          </h2>
          <p className="mt-0.5 text-[12px] text-muted">
            Что цифры значат для будущего и на чём сфокусироваться. Суммы и прогноз считает
            CRM — модель только объясняет.
          </p>
        </div>
        <Button size="sm" variant={answer ? "secondary" : "default"} onClick={run} disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : answer ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />}
          {pending ? "Считаем…" : answer ? "Обновить разбор" : "Разобрать с ИИ"}
        </Button>
      </div>

      <div className="p-4">
        {pending ? (
          <p className="text-[12.5px] text-muted">
            Модель читает цифры периода. Локальный ответ обычно занимает 10–40 секунд.
          </p>
        ) : error ? (
          <p className="rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] text-danger">{error}</p>
        ) : answer ? (
          <>
            <p className="whitespace-pre-line text-[13px] leading-relaxed">{answer}</p>
            {model ? <p className="mt-3 text-[11px] text-muted-soft">Модель: {model}</p> : null}
          </>
        ) : (
          <p className="text-[12.5px] text-muted">
            Нажмите «Разобрать с ИИ»: получите прогноз на остаток месяца, риски и три конкретных
            шага по текущему периоду. Без модели страница работает как обычно — все цифры уже
            посчитаны выше.
          </p>
        )}
      </div>
    </Card>
  );
}

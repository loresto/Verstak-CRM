"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Eraser, Printer, Save, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { saveDiagnostic } from "@/app/(app)/orders/diagnostics-actions";
import { DIAG_GROUPS, DIAG_ITEMS } from "@/lib/diagnostics-data";
import {
  diagnosticStats,
  VERDICTS,
  type DiagMark,
  type DiagMarks,
  type DiagVerdict,
} from "@/lib/diagnostics";
import { cn } from "@/lib/utils";

function markOf(marks: DiagMarks, key: string): DiagMark {
  return marks[key] || { l: "", r: "" };
}

export function DiagnosticsForm({
  orderId,
  initialMarks,
  initialComment,
  updatedAt,
}: {
  orderId: number;
  initialMarks: DiagMarks;
  initialComment: string;
  updatedAt?: string | null;
}) {
  const router = useRouter();
  const [marks, setMarks] = useState<DiagMarks>(initialMarks);
  const [comment, setComment] = useState(initialComment);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const stats = diagnosticStats(marks);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DIAG_ITEMS.filter((item) => {
      const m = marks[item.key];
      const hasIssue =
        m &&
        (m.l === "attention" ||
          m.l === "replace" ||
          m.r === "attention" ||
          m.r === "replace" ||
          (m.signs?.length ?? 0) > 0);
      if (onlyIssues && !hasIssue) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.signs.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [marks, onlyIssues, query]);

  function setSide(key: string, side: "l" | "r", value: Exclude<DiagVerdict, "">) {
    setMarks((prev) => {
      const current = markOf(prev, key);
      const next = { ...current, [side]: current[side] === value ? "" : value };
      const out = { ...prev };
      if (!next.l && !next.r && !next.note) delete out[key];
      else out[key] = next;
      return out;
    });
  }

  function toggleSign(key: string, sign: string) {
    setMarks((prev) => {
      const current = markOf(prev, key);
      const set = new Set(current.signs || []);
      if (set.has(sign)) set.delete(sign);
      else set.add(sign);
      const next = { ...current, signs: [...set] };
      const out = { ...prev };
      if (!next.l && !next.r && !next.note && next.signs.length === 0) delete out[key];
      else out[key] = next;
      return out;
    });
  }

  function setNote(key: string, note: string) {
    setMarks((prev) => {
      const current = markOf(prev, key);
      const next = { ...current, note };
      const out = { ...prev };
      if (!next.l && !next.r && !next.note) delete out[key];
      else out[key] = next;
      return out;
    });
  }

  function save() {
    start(async () => {
      const res = await saveDiagnostic(orderId, marks, comment);
      if (!res.ok) {
        toast.error(res.error || "Не сохранилось");
        return;
      }
      toast.success("Диагностический лист сохранён");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl2 border border-line bg-surface p-4 card-shadow grid-cols-1 sm:grid-cols-4">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted">Отмечено</p>
          <p className="text-[20px] font-semibold tabular-nums">
            {stats.checked}
            <span className="text-[12px] font-normal text-muted"> / {stats.total}</span>
          </p>
          {stats.symptoms > 0 ? (
            <p className="text-[10.5px] text-muted">признаков: {stats.symptoms}</p>
          ) : null}
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted">Внимание</p>
          <p className="text-[20px] font-semibold tabular-nums text-warning">{stats.attention}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted">Требует замены</p>
          <p className="text-[20px] font-semibold tabular-nums text-danger">{stats.replace}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" asChild>
            <Link href={`/print/diagnostics/${orderId}?blank=1`} target="_blank">
              <Printer className="size-3.5" /> Пустой бланк
            </Link>
          </Button>
          <Button type="button" size="sm" disabled={pending} onClick={save}>
            <Save className="size-3.5" /> {pending ? "Сохраняем…" : "Сохранить"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти узел: амортизатор, шаровой, колодки…"
            className="pl-8"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyIssues((v) => !v)}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12px] transition-colors",
            onlyIssues
              ? "border-warning-line bg-warning-soft font-medium text-warning"
              : "border-line bg-surface text-muted hover:text-ink"
          )}
        >
          <AlertTriangle className="size-3.5" /> Только замечания
        </button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (!confirm("Очистить все отметки?")) return;
            setMarks({});
            setComment("");
          }}
        >
          <Eraser className="size-3.5" /> Очистить
        </Button>
        <Button type="button" variant="secondary" size="sm" asChild>
          <Link href={`/print/diagnostics/${orderId}`} target="_blank">
            <Printer className="size-3.5" /> Печать с отметками
          </Link>
        </Button>
      </div>

      {DIAG_GROUPS.map((group) => {
        const items = filtered.filter((i) => i.group === group.key);
        if (items.length === 0) return null;
        return (
          <section key={group.key} className="overflow-hidden rounded-xl2 border border-line bg-surface card-shadow">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-hover px-4 py-2.5">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide">{group.name}</h2>
              <span className="text-[11px] text-muted">{items.length} узлов</span>
            </div>

            <div className="divide-y divide-line">
              {items.map((item) => {
                const m = markOf(marks, item.key);
                const issue =
                  [m.l, m.r].some((v) => v === "attention" || v === "replace") ||
                  (m.signs?.length ?? 0) > 0;
                return (
                  <div key={item.key} className={cn("px-4 py-2.5", issue && "bg-warning-soft")}>
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-start">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium">{item.name}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {item.signs.map((sign) => {
                            const on = (m.signs || []).includes(sign);
                            return (
                              <button
                                key={sign}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggleSign(item.key, sign)}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10.5px] leading-tight transition-colors",
                                  on
                                    ? "border-warning-line bg-warning-soft font-medium text-warning"
                                    : "border-line bg-surface text-muted hover:border-warning-line/60 hover:text-ink"
                                )}
                              >
                                {on ? <Check className="size-2.5" /> : null}
                                {sign}
                              </button>
                            );
                          })}
                          {item.note ? (
                            <span className="text-[10px] text-muted">{item.note}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid shrink-0 grid-cols-2 gap-2">
                        {(["l", "r"] as const).map((side) => (
                          <div key={side}>
                            <p className="mb-1 text-[9.5px] uppercase tracking-wide text-muted">
                              {side === "l" ? "Левая" : "Правая"}
                            </p>
                            <div className="flex overflow-hidden rounded-lg border border-line">
                              {VERDICTS.map((v) => {
                                const active = m[side] === v.value;
                                return (
                                  <button
                                    key={v.value}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setSide(item.key, side, v.value)}
                                    className={cn(
                                      "h-7 px-2 text-[10.5px] transition-colors",
                                      active && v.value === "ok" && "bg-success-soft font-medium text-success",
                                      active && v.value === "attention" && "bg-warning-soft font-medium text-warning",
                                      active && v.value === "replace" && "bg-danger-soft font-medium text-danger",
                                      !active && "bg-surface text-muted hover:bg-surface-hover"
                                    )}
                                  >
                                    {v.short}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <Input
                      value={m.note || ""}
                      onChange={(e) => setNote(item.key, e.target.value)}
                      placeholder="Примечание / замер (необязательно)"
                      className="mt-2 h-8 text-[11.5px]"
                      maxLength={300}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {filtered.length === 0 ? (
        <div className="rounded-xl2 border border-line bg-surface p-8 text-center text-[12.5px] text-muted card-shadow">
          Ничего не найдено. Сбросьте фильтр «Только замечания».
        </div>
      ) : null}

      <div className="rounded-xl2 border border-line bg-surface p-4 card-shadow">
        <p className="mb-2 text-[12.5px] font-medium">Общий вывод и рекомендации</p>
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Что рекомендуем заменить, на что обратить внимание клиента…"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted">
            {updatedAt ? `Последнее сохранение: ${updatedAt}` : "Лист ещё не сохранялся"}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" asChild>
              <Link href={`/print/diagnostics/${orderId}?blank=1`} target="_blank">
                <Printer className="size-3.5" /> Бланк для ручки
              </Link>
            </Button>
            <Button type="button" size="sm" disabled={pending} onClick={save}>
              <Check className="size-3.5" /> {pending ? "Сохраняем…" : "Сохранить лист"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

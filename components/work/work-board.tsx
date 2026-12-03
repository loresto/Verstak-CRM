"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCheck, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toggleWorkItem, markAllDone } from "@/app/(app)/work/actions";
import type { OrderFull } from "@/lib/types";
import { money } from "@/lib/utils";
import { fmtDate } from "@/lib/date";

/** Отметки по пунктам наряда: id позиции → выполнено. */
type DoneMap = Record<number, boolean>;

function seed(orders: OrderFull[]): DoneMap {
  const map: DoneMap = {};
  for (const o of orders) for (const i of o.items) map[i.id] = Boolean(i.done);
  return map;
}

export function WorkBoard({ orders, canSeeAll }: { orders: OrderFull[]; canSeeAll: boolean }) {
  const router = useRouter();
  // Отметки держим локально: галочка срабатывает сразу, запрос уходит фоном.
  const [done, setDone] = useState<DoneMap>(() => seed(orders));
  const [busy, setBusy] = useState<DoneMap>({});

  // После router.refresh приходят свежие данные с сервера — берём их за истину.
  useEffect(() => {
    setDone(seed(orders));
  }, [orders]);

  function toggle(itemId: number) {
    const next = !done[itemId];
    setDone((prev) => ({ ...prev, [itemId]: next }));
    setBusy((prev) => ({ ...prev, [itemId]: true }));
    void toggleWorkItem(itemId).then((res) => {
      setBusy((prev) => ({ ...prev, [itemId]: false }));
      if (!res.ok) {
        setDone((prev) => ({ ...prev, [itemId]: !next }));
        toast.error(res.error || "Не получилось");
        return;
      }
      router.refresh();
    });
  }

  function all(order: OrderFull) {
    const left = order.items.filter((i) => !done[i.id]).length;
    if (left === 0) {
      toast("Все позиции уже отмечены");
      return;
    }
    if (!confirm(`Отметить выполненными ${left} поз.? Уже отмеченные работы не изменятся.`)) return;
    setDone((prev) => {
      const map = { ...prev };
      for (const i of order.items) map[i.id] = true;
      return map;
    });
    void markAllDone(order.id).then((res) => {
      if (!res.ok) {
        setDone(seed(orders));
        toast.error(res.error || "Не получилось");
        return;
      }
      toast.success("Наряд отмечен выполненным, администратор уведомлён");
      router.refresh();
    });
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-xl2 border border-line bg-surface p-10 text-center card-shadow">
        <p className="text-[14px] font-medium">Активных нарядов нет</p>
        <p className="mt-1 text-[12.5px] text-muted">
          Когда администратор назначит наряд, он появится здесь.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {orders.map((o) => {
        const total = o.items.length;
        const doneCount = o.items.filter((i) => done[i.id]).length;
        const works = o.items.filter((i) => i.kind === "service");
        const parts = o.items.filter((i) => i.kind === "part");
        const worksDone = works.filter((i) => done[i.id]).length;
        const partsDone = parts.filter((i) => done[i.id]).length;
        // Процент — только по работам: запчасти мастер не «выполняет», он их берёт со склада.
        const progress = works.length ? Math.round((worksDone / works.length) * 100) : 0;
        const worksLeft = works.length - worksDone;
        const partsLeft = parts.length - partsDone;
        const finished = total > 0 && doneCount === total;

        return (
          <div key={o.id} className="overflow-hidden rounded-xl border border-line bg-surface card-shadow">
            <div className="border-b border-line p-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  href={`/orders/${o.id}`}
                  className="font-mono text-[13px] font-semibold hover:text-brand"
                >
                  № {o.number}
                </Link>
                <span className="text-[13.5px] font-medium">{o.client_name || "—"}</span>
                {o.plate ? (
                  <span className="rounded-md bg-surface-sunken px-1.5 py-0.5 font-mono text-[11px] text-muted">
                    {o.plate}
                  </span>
                ) : null}
                {canSeeAll ? <span className="text-[11px] text-muted">{o.master_name}</span> : null}
              </div>
              <p className="mt-1 text-[11.5px] text-muted">
                {[o.make, o.model].filter(Boolean).join(" ") || "автомобиль"} ·{" "}
                {fmtDate(o.created_at)} · {money(o.total)}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="shrink-0 text-[11px] font-medium tabular-nums">
                  работы {worksDone}/{works.length}
                  {parts.length ? ` · запчасти ${partsDone}/${parts.length}` : ""}
                </span>
                <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                  <div
                    className={
                      finished ? "h-full rounded-full bg-success-bright" : "h-full rounded-full bg-brand"
                    }
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <span className="shrink-0 text-[12px] font-semibold tabular-nums">{progress}%</span>
              </div>
            </div>

            <div className="divide-y divide-line">
              {works.map((i) => {
                const isDone = Boolean(done[i.id]);
                const isBusy = Boolean(busy[i.id]);

                return (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => toggle(i.id)}
                    aria-pressed={isDone}
                    className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover active:bg-surface-muted"
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors ${
                        isDone
                          ? "border-success-bright bg-success-bright text-white"
                          : "border-line-strong text-transparent"
                      } ${isBusy ? "opacity-60" : ""}`}
                    >
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-[13.5px] leading-snug ${
                          isDone ? "text-muted line-through" : "font-medium"
                        }`}
                      >
                        {i.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted">
                        работа · {i.qty} × {money(i.price)}
                        {isDone && i.done_at ? ` · ${i.done_at.slice(11, 16)}` : ""}
                      </span>
                    </span>
                    {isDone ? (
                      <Circle className="size-1.5 shrink-0 fill-success-bright text-success-bright" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {parts.length ? (
              <div className="border-t border-line">
                <p className="bg-surface-sunken px-4 py-2 text-[11px] font-medium text-muted">
                  Запчасти по наряду · отметка списывает остаток со склада
                </p>
                <div className="divide-y divide-line">
                  {parts.map((i) => {
                    const isDone = Boolean(done[i.id]);
                    const isBusy = Boolean(busy[i.id]);
                    return (
                      <button
                        key={i.id}
                        type="button"
                        onClick={() => toggle(i.id)}
                        aria-pressed={isDone}
                        className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-hover active:bg-surface-muted"
                      >
                        <span
                          className={`grid size-5 shrink-0 place-items-center rounded-md border-2 transition-colors ${
                            isDone
                              ? "border-info bg-info text-white"
                              : "border-line-strong text-transparent"
                          } ${isBusy ? "opacity-60" : ""}`}
                        >
                          <Check className="size-3" strokeWidth={3} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-[12.5px] leading-snug ${isDone ? "text-muted" : "font-medium"}`}>
                            {i.name}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {isDone ? "выдано · списано со склада" : "не выдано"} · {i.qty} × {money(i.price)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="text-[11px] text-muted">
                {worksLeft || partsLeft
                  ? `Осталось: работы ${worksLeft} · запчасти ${partsLeft}`
                  : "Все работы отмечены, запчасти выданы"}
              </span>
              {!finished ? (
                <Button size="sm" variant="secondary" onClick={() => all(o)}>
                  <CheckCheck className="size-3.5" /> Всё готово
                </Button>
              ) : (
                <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-medium text-success">
                  готов к выдаче
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

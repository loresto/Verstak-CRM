"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Play, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setBookingStatus, bookingToOrder } from "@/app/(app)/bookings/actions";
import { setOrderStatus } from "@/app/(app)/orders/actions";
import type { BookingRow, OrderFull } from "@/lib/types";
import { ORDER_STATUSES } from "@/lib/constants";
import { fmtPhone, money } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { BookingStatusBadge } from "@/components/status";

export function MasterShift({ bookings, orders }: { bookings: BookingRow[]; orders: OrderFull[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const act = (fn: () => Promise<unknown>, message: string) =>
    start(async () => {
      const res = (await fn()) as { ok?: boolean; error?: string } | undefined;
      if (res && res.ok === false) {
        toast.error(res.error || "Не получилось");
        return;
      }
      toast.success(message);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <section className="rounded-xl2 border border-line bg-surface card-shadow">
        <div className="flex items-center justify-between border-b border-line p-4">
          <h2 className="text-[15px] font-semibold">Записи на сегодня</h2>
          <Link href="/bookings" className="text-[12px] text-brand hover:underline">
            Календарь
          </Link>
        </div>
        {bookings.length === 0 ? (
          <p className="p-4 text-[12.5px] text-muted">Записей нет — можно готовиться к завтрашнему дню.</p>
        ) : (
          <div className="divide-y divide-line">
            {bookings.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="w-14 shrink-0">
                  <p className="text-[16px] font-semibold tabular-nums">{b.start_at.slice(11, 16)}</p>
                  <p className="text-[10.5px] text-muted">{b.duration} мин</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium">
                    {b.client_name || "Клиент"} · <span className="font-mono text-[12px]">{b.plate || "—"}</span>
                  </p>
                  <p className="truncate text-[12px] text-muted">
                    {[b.make, b.model].filter(Boolean).join(" ") || "автомобиль"}
                    {b.service_name ? ` · ${b.service_name}` : ""}
                    {b.client_phone ? ` · ${fmtPhone(b.client_phone)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <BookingStatusBadge status={b.status} />
                  <span className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-[10px] text-muted">Пост {b.post}</span>
                </div>
                <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
                  {b.order_id ? (
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/orders/${b.order_id}`}>Наряд {b.order_number}</Link>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() => act(() => bookingToOrder(b.id), "Наряд создан")}
                    >
                      <Wrench className="size-3.5" /> Принял машину
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => act(() => setBookingStatus(b.id, "no_show"), "Отмечено: не приехал")}
                  >
                    Не приехал
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl2 border border-line bg-surface card-shadow">
        <div className="flex items-center justify-between border-b border-line p-4">
          <div>
            <h2 className="text-[15px] font-semibold">Машины в работе</h2>
            <p className="text-[11.5px] text-muted">Отметки по пунктам — в разделе «Работы»</p>
          </div>
          <Link href="/work" className="text-[12px] text-brand hover:underline">
            Отметить работы
          </Link>
        </div>
        {orders.length === 0 ? (
          <p className="p-4 text-[12.5px] text-muted">Активных нарядов нет.</p>
        ) : (
          <div className="divide-y divide-line">
            {orders.map((o) => {
              const total = o.items.length;
              const done = o.items.filter((i) => i.done).length;
              const progress = total ? Math.round((done / total) * 100) : 0;
              return (
                <div key={o.id} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/orders/${o.id}`} className="font-mono text-[12px] font-semibold hover:text-brand">
                      № {o.number}
                    </Link>
                    <span className="text-[13px] font-medium">{o.client_name || "—"}</span>
                    <span className="font-mono text-[11px] text-muted">{o.plate || ""}</span>
                    <span className="ml-auto text-[11.5px] text-muted">
                      {ORDER_STATUSES[o.status as keyof typeof ORDER_STATUSES]?.label ?? o.status} ·{" "}
                      {money(o.total)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className={cn("h-full rounded-full", progress === 100 ? "bg-success-bright" : "bg-brand")}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <span className="text-[11px] tabular-nums text-muted">
                      {done}/{total}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {o.status === "new" ? (
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => act(() => setOrderStatus(o.id, "in_progress"), "Наряд в работе")}
                      >
                        <Play className="size-3.5" /> Приступил
                      </Button>
                    ) : null}
                    {o.status !== "ready" ? (
                      <Button
                        size="sm"
                        variant="soft"
                        disabled={pending}
                        onClick={() => act(() => setOrderStatus(o.id, "ready"), "Наряд готов к выдаче")}
                      >
                        <CheckCircle2 className="size-3.5" /> Машина готова
                      </Button>
                    ) : (
                      <span className="rounded-full bg-success-soft px-2 py-1 text-[11px] font-medium text-success">
                        готов к выдаче
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

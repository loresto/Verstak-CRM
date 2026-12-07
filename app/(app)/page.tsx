import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Wallet,
  ClipboardList,
  CalendarDays,
  Users,
  ArrowUpRight,
  Clock,
  Car,
  ChevronRight,
  Bookmark,
} from "lucide-react";
import { dashboard, savedViews, stuckOrders } from "@/lib/queries";
import { currentUser } from "@/lib/auth";
import { money, fmtPhone } from "@/lib/utils";
import { fmtDate, fmtTime } from "@/lib/date";
import { Stat } from "@/components/stat";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { OrderStatusBadge, BookingStatusBadge } from "@/components/status";
import { Empty } from "@/components/empty";
import { WEEKDAYS } from "@/lib/date";

export const dynamic = "force-dynamic";

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return "Доброй ночи";
  if (h < 12) return "Доброе утро";
  if (h < 18) return "Добрый день";
  return "Добрый вечер";
}

export default async function DashboardPage() {
  const user = await currentUser();
  if (user?.role === "master") redirect("/work");
  const d = dashboard();
  const views = savedViews("");
  const stuck = stuckOrders(3);
  const maxBar = Math.max(1, ...d.week.map((w) => w.total));
  const weekTotal = d.week.reduce((s, w) => s + Number(w.total || 0), 0);
  const firstName = (user?.name || "").split(" ")[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12.5px] font-medium text-brand">Рабочий день</p>
          <h1 className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.03em]">
            {greeting()}, {firstName}
          </h1>
        </div>
        <p className="text-[12.5px] text-muted">
          {d.bookingsToday} записей · {d.activeOrders} нарядов в работе
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Выручка сегодня"
          value={money(d.revenueToday)}
          hint={`За месяц: ${money(d.revenueMonth)}`}
          icon={Wallet}
          accent="success"
        />
        <Stat
          label="Активные наряды"
          value={String(d.activeOrders)}
          icon={ClipboardList}
          accent="brand"
        />
        <Stat
          label="Записи на сегодня"
          value={String(d.bookingsToday)}
          hint="Календарь приёма"
          icon={CalendarDays}
          accent="info"
        />
        <Stat
          label="Долги по нарядам"
          value={money(d.debt)}
          hint="Сумма к оплате клиентами"
          icon={Clock}
          accent={d.debt > 0 ? "warning" : "muted"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between p-5 pb-2">
            <div>
              <h2 className="text-[15px] font-semibold">Записи на сегодня</h2>
              <p className="text-[12.5px] text-muted">Приём автомобилей и загрузка мастеров</p>
            </div>
            <Link
              href="/bookings"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline"
            >
              Календарь <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-line border-t border-line">
            {d.bookings.length === 0 ? (
              <Empty title="На сегодня записей нет" hint="Добавьте запись через календарь приёма." />
            ) : (
              d.bookings.map((b) => (
                <div key={b.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-[14px] font-semibold tabular-nums">{fmtTime(b.start_at)}</p>
                    <p className="text-[10.5px] text-muted">{b.duration} мин</p>
                  </div>
                  <div className="h-9 w-px bg-line" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{b.client_name || "Клиент"}</p>
                    <p className="truncate text-[12px] text-muted">
                      {[b.make, b.model].filter(Boolean).join(" ") || "—"}
                      {b.plate ? ` · ${b.plate}` : ""} · {b.service_name || "без услуги"}
                    </p>
                  </div>
                  <div className="hidden items-center gap-2 sm:flex">
                    <BookingStatusBadge status={b.status} />
                  </div>
                  <Avatar name={b.master_name || "—"} color={b.master_color} size={28} />
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold">Выручка за неделю</h2>
              <span className="text-[12px] text-muted">по оплатам</span>
            </div>
            {weekTotal === 0 ? (
              <p className="mt-4 rounded-lg bg-surface-hover px-3 py-4 text-[12px] text-muted">
                За последние 7 дней оплат не было — график появится после первого платежа.
              </p>
            ) : (
            <div className="mt-4 flex h-24 items-end gap-1.5">
              {d.week.map((w, i) => {
                const day = new Date(w.day + "T00:00:00");
                return (
                  <div key={w.day} className="group flex flex-1 flex-col items-center gap-2">
                    <div className="relative flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-md bg-brand/85 transition-colors group-hover:bg-brand"
                        style={{ height: `${Math.max(4, (w.total / maxBar) * 100)}%` }}
                        title={`${fmtDate(w.day)}: ${money(w.total)}`}
                      />
                    </div>
                    <span className="text-[10px] text-muted">
                      {WEEKDAYS[(day.getDay() + 6) % 7]}
                    </span>
                    {i === 6 ? <span className="sr-only">сегодня</span> : null}
                  </div>
                );
              })}
            </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Мастера</h2>
              <Link href="/settings" className="text-[12px] text-muted hover:text-ink">
                Все
              </Link>
            </div>
            <div className="mt-3 space-y-2.5">
              {d.masters.slice(0, 4).map((m) => (
                <div key={m.id} className="flex items-center gap-2.5">
                  <Avatar name={m.name} color={m.color} size={30} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{m.name}</p>
                    <p className="text-[11.5px] text-muted">
                      {m.active_orders} в работе · {money(m.revenue_month)} за месяц
                    </p>
                  </div>
                  <Badge tone={m.active_orders > 3 ? "amber" : "slate"}>{m.active_orders}</Badge>
                </div>
              ))}
            </div>
          </Card>

          {views.length ? (
            <Card className="p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <Bookmark className="size-4 text-muted" /> Выборки
              </h2>
              <div className="mt-3 space-y-0.5">
                {views.slice(0, 6).map((v) => (
                  <Link
                    key={v.id}
                    href={v.href}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-muted transition hover:bg-surface-muted hover:text-ink"
                  >
                    <span className="truncate">{v.name}</span>
                    <ChevronRight className="size-3.5 shrink-0 opacity-60" />
                  </Link>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      {stuck.length ? (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between p-5 pb-3">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Clock className="size-4 text-warning" /> Требуют внимания
            </h2>
            <Link href="/stuck" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
              Все <ChevronRight className="size-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-line border-t border-line">
            {stuck.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-surface-hover"
              >
                <span className="w-20 shrink-0 font-mono text-[12px] text-muted">{o.number}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{o.client_name || "—"}</p>
                  <p className="truncate text-[11.5px] text-muted">{o.reason}</p>
                </div>
                <span className="shrink-0 text-[11.5px] text-warning">{o.idle_days} дн.</span>
              </Link>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="flex items-center justify-between p-5 pb-3">
          <h2 className="text-[15px] font-semibold">Последние заказ-наряды</h2>
          <Link
            href="/orders"
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline"
          >
            Все наряды <ChevronRight className="size-3.5" />
          </Link>
        </div>
        <div className="divide-y divide-line border-t border-line">
          {d.recent.map((o) => (
            <Link
              key={o.id}
              href={`/orders/${o.id}`}
              className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-hover"
            >
              <span className="w-20 shrink-0 font-mono text-[12px] text-muted">{o.number}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium">{o.client_name || "—"}</p>
                <p className="truncate text-[12px] text-muted">
                  <Car className="mr-1 inline size-3" />
                  {[o.make, o.model].filter(Boolean).join(" ") || "—"} {o.plate ? `· ${o.plate}` : ""}
                  {o.client_phone ? ` · ${fmtPhone(o.client_phone)}` : ""}
                </p>
              </div>
              <div className="hidden sm:block">
                <OrderStatusBadge status={o.status} />
              </div>
              <div className="w-24 text-right">
                <p className="text-[13px] font-semibold tabular-nums">{money(o.total)}</p>
                {o.total - o.paid > 0 ? (
                  <p className="text-[10.5px] text-danger">долг {money(o.total - o.paid)}</p>
                ) : (
                  <p className="text-[10.5px] text-muted">{fmtDate(o.created_at)}</p>
                )}
              </div>
            </Link>
          ))}
        </div>
      </Card>

      <span className="sr-only">
        <Users />
      </span>
    </div>
  );
}

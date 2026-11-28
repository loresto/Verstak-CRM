import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarDays,
  CreditCard,
  Percent,
  Star,
  Wallet,
} from "lucide-react";
import { currentUser } from "@/lib/auth";
import { getOrder, listBookings, listOrders } from "@/lib/queries";
import { shiftReport } from "@/lib/shift";
import { addDays, fmtDayLong, isoDate } from "@/lib/date";
import { money } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Stat } from "@/components/stat";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PrintNowButton } from "@/components/documents/print-button";
import { MasterShift } from "@/components/shift/master-shift";
import { OrderStatusBadge } from "@/components/status";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ShiftPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || "") ? sp.date! : isoDate(new Date());
  const anchor = new Date(`${date}T00:00:00`);

  if (user.role === "master") {
    const bookings = listBookings(`${date}T00:00`, `${isoDate(addDays(anchor, 1))}T00:00`, user.id);
    const active = listOrders({ masterId: user.id, status: "active", limit: 20 })
      .map((o) => getOrder(o.id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o));
    return (
      <div>
        <PageHeader
          title="Моя смена"
          subtitle="План дня: записи, приём машин и статусы нарядов. Отметки работ — в разделе «Работы»"
        >
          <Badge tone="blue" className="h-7 px-3">
            <CalendarDays className="size-3.5" /> {fmtDayLong(date)}
          </Badge>
          <Badge tone="violet" className="h-7 px-3">
            <Wallet className="size-3.5" /> {active.length} в работе
          </Badge>
        </PageHeader>
        <div className="mb-4 flex items-center gap-1">
          <Button asChild variant="secondary" size="icon" aria-label="Предыдущий день">
            <Link href={`/shift?date=${isoDate(addDays(anchor, -1))}`}>
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/shift">Сегодня</Link>
          </Button>
          <Button asChild variant="secondary" size="icon" aria-label="Следующий день">
            <Link href={`/shift?date=${isoDate(addDays(anchor, 1))}`}>
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <p className="ml-2 text-[13px] font-medium first-letter:uppercase">{fmtDayLong(date)}</p>
        </div>
        <MasterShift bookings={bookings} orders={active} />
      </div>
    );
  }

  const r = shiftReport(date);
  const maxPayment = Math.max(1, ...r.byPayment.map((p) => p.amount));
  const cash = r.byPayment.find((p) => p.method === "cash")?.amount ?? 0;
  const card = r.byPayment
    .filter((p) => p.method !== "cash")
    .reduce((s, p) => s + p.amount, 0);

  return (
    <div>
      <PageHeader
        title="Итог смены"
        subtitle="Касса, долги и начисления мастерам за день — можно распечатать или сохранить в PDF"
      >
        <PrintNowButton />
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2 no-print">
        <Button asChild variant="secondary" size="icon" aria-label="Предыдущий день">
          <Link href={`/shift?date=${isoDate(addDays(anchor, -1))}`}>
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Button asChild variant="secondary" size="sm">
          <Link href="/shift">Сегодня</Link>
        </Button>
        <Button asChild variant="secondary" size="icon" aria-label="Следующий день">
          <Link href={`/shift?date=${isoDate(addDays(anchor, 1))}`}>
            <ArrowRight className="size-4" />
          </Link>
        </Button>
        <p className="ml-1 text-[13.5px] font-medium first-letter:uppercase">{fmtDayLong(date)}</p>
        <span className="ml-auto text-[11.5px] text-muted">
          Закрыто нарядов: {r.closedCount} · создано: {r.created} · записей: {r.bookings}
          {r.noShows ? ` · не приехали: ${r.noShows}` : ""}
        </span>
      </div>

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Выручка за день"
          value={money(r.revenue)}
          hint={`Наличные ${money(cash)} · безнал ${money(card)}`}
          icon={Banknote}
          accent="success"
        />
        <Stat
          label="Средний чек"
          value={money(r.avgCheck)}
          hint={`${r.closedCount} закрытых нарядов`}
          icon={CreditCard}
          accent="brand"
        />
        <Stat
          label="Не оплачено"
          value={money(r.unpaidTotal)}
          hint={`${r.unpaidCount} нарядов с долгом`}
          icon={Wallet}
          accent={r.unpaidTotal > 0 ? "warning" : "muted"}
        />
        <Stat
          label="Мастерам за день"
          value={money(r.salaryTotal)}
          hint={`${r.salaries.length} мастеров с начислениями`}
          icon={Percent}
          accent="info"
        />
      </div>

      <div className="mt-4 grid gap-4 grid-cols-1 lg:grid-cols-2">
        <Card className="print-page">
          <div className="border-b border-line p-5 pb-3">
            <h2 className="text-[15px] font-semibold">Оплаты</h2>
            <p className="text-[12px] text-muted">Способы оплаты по закрытым за день нарядам</p>
          </div>
          {r.byPayment.length === 0 ? (
            <p className="p-5 text-[12.5px] text-muted">Оплат за день не было.</p>
          ) : (
            <div className="space-y-3 p-5">
              {r.byPayment.map((p) => (
                <div key={p.method || "none"}>
                  <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="font-medium">{p.label}</span>
                    <span className="tabular-nums">
                      {money(p.amount)} <span className="text-muted">· {p.count}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        p.method === "cash" ? "bg-success-bright" : "bg-brand"
                      )}
                      style={{ width: `${Math.max(3, (p.amount / maxPayment) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              <div className="flex items-baseline justify-between border-t border-line pt-3 text-[13px]">
                <span className="font-medium">Итого за день</span>
                <span className="text-[16px] font-semibold tabular-nums">{money(r.revenue)}</span>
              </div>
            </div>
          )}
        </Card>

        <Card className="print-page">
          <div className="flex items-center justify-between border-b border-line p-5 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold">Мастерам к начислению</h2>
              <p className="text-[12px] text-muted">По выполненным работам за день</p>
            </div>
            <span className="text-[15px] font-semibold tabular-nums">{money(r.salaryTotal)}</span>
          </div>
          {r.salaries.length === 0 ? (
            <p className="p-5 text-[12.5px] text-muted">
              Сегодня работы ещё не отмечали — начислений нет.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {r.salaries.map((m) => (
                <div key={m.name} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{m.name}</p>
                    <p className="text-[11px] text-muted">{m.items} работ(ы)</p>
                  </div>
                  <span className="text-[13px] font-semibold tabular-nums">{money(m.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="print-page lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line p-5 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold">Наряды с долгом</h2>
              <p className="text-[12px] text-muted">Всё, что клиенты ещё не оплатили — не только за сегодня</p>
            </div>
            <Badge tone={r.unpaidTotal > 0 ? "amber" : "green"}>{money(r.unpaidTotal)}</Badge>
          </div>
          {r.unpaid.length === 0 ? (
            <p className="p-5 text-[12.5px] text-muted">Долгов нет — все наряды оплачены.</p>
          ) : (
            <div className="divide-y divide-line">
              {r.unpaid.slice(0, 12).map((o) => (
                <Link
                  key={o.id}
                  href={`/orders/${o.id}`}
                  className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-surface-hover"
                >
                  <span className="w-20 shrink-0 font-mono text-[11.5px] text-muted">{o.number}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px]">
                    {o.client_name || "—"}
                    {o.plate ? <span className="ml-1.5 font-mono text-[11px] text-muted">{o.plate}</span> : null}
                  </span>
                  <OrderStatusBadge status={o.status} />
                  <span className="w-20 text-right text-[12.5px] font-medium tabular-nums">{money(o.due)}</span>
                </Link>
              ))}
              {r.unpaid.length > 12 ? (
                <Link href="/orders" className="block px-5 py-2.5 text-[12px] text-brand hover:underline">
                  Ещё {r.unpaid.length - 12} нарядов — открыть список
                </Link>
              ) : null}
            </div>
          )}
        </Card>
      </div>

      <p className="mt-4 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
        <Star className="size-3.5" />
        Оценки за день: {r.ratings.count ? `${r.ratings.avg.toFixed(1)} из 5 (${r.ratings.count})` : "пока нет"}
        <span>·</span>
        Выручка считается по суммам оплат в закрытых сегодня нарядах.
      </p>
    </div>
  );
}

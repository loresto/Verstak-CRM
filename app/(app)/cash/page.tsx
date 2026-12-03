import Link from "next/link";
import { redirect } from "next/navigation";
import { Banknote, ChevronLeft, ChevronRight, CreditCard, Landmark, Wallet } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { cashClients, cashDay } from "@/lib/payments";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Empty } from "@/components/empty";
import { fmtDate, fmtDateTime, todayISO } from "@/lib/date";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { DeletePaymentButton } from "@/components/cash/delete-payment";
import { ManualPayment } from "@/components/cash/manual-payment";

export const dynamic = "force-dynamic";

const ICONS: Record<string, typeof Banknote> = {
  cash: Banknote,
  card: CreditCard,
  transfer: Landmark,
};

function shift(dateISO: string, days: number) {
  const d = new Date(`${dateISO}T12:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function CashPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role === "master") redirect("/work");

  const sp = await searchParams;
  const today = todayISO();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || "") ? (sp.date as string) : today;
  const summary = cashDay(date);
  const clients = cashClients();

  return (
    <div>
      <PageHeader title="Касса" subtitle="Фактические поступления за день: наличные, карта, перевод">
        <Badge tone="green" className="h-7 px-3">
          <Wallet className="size-3.5" /> {money(summary.total)}
        </Badge>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button asChild variant="secondary" size="icon" aria-label="Предыдущий день">
          <Link href={`/cash?date=${shift(date, -1)}`}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <p className="min-w-[170px] text-center text-[14px] font-medium">{fmtDate(date)}</p>
        <Button asChild variant="secondary" size="icon" aria-label="Следующий день">
          <Link href={`/cash?date=${shift(date, 1)}`}>
            <ChevronRight className="size-4" />
          </Link>
        </Button>
        {date !== today ? (
          <Link href="/cash" className="text-[12.5px] text-brand hover:underline">
            Сегодня
          </Link>
        ) : null}
        <span className="ml-auto text-[12.5px] text-muted">Платежей: {summary.count}</span>
      </div>

      <ManualPayment clients={clients} />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summary.byMethod.map((m) => {
          const Icon = ICONS[m.method] || Banknote;
          return (
            <Card key={m.method} className="flex items-center gap-3 p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-surface-muted text-muted">
                <Icon className="size-4" />
              </div>
              <div>
                <p className="text-[11.5px] text-muted">{m.label}</p>
                <p className="text-[16px] font-semibold tabular-nums">{money(m.total)}</p>
                <p className="text-[11px] text-muted-soft">{m.count} шт.</p>
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        {summary.rows.length ? (
          <div className="overflow-auto">
            <Table>
              <THead>
                <tr>
                  <th>Время</th>
                  <th>Способ</th>
                  <th>Наряд / клиент</th>
                  <th>Принял</th>
                  <th className="text-right">Сумма</th>
                  <th className="w-8" />
                </tr>
              </THead>
              <TBody>
                {summary.rows.map((r) => (
                  <Row key={r.id}>
                    <td className="whitespace-nowrap text-[12.5px] text-muted">
                      {fmtDateTime(r.created_at).slice(11) || r.created_at.slice(11, 16)}
                    </td>
                    <td>
                      <Badge tone={r.method === "cash" ? "green" : r.method === "card" ? "blue" : "violet"}>
                        {r.method === "cash" ? "Наличные" : r.method === "card" ? "Карта" : "Перевод"}
                      </Badge>
                    </td>
                    <td className="text-[12.5px]">
                      {r.order_id ? (
                        <Link href={`/orders/${r.order_id}`} className="font-medium text-brand hover:underline">
                          № {r.order_number}
                        </Link>
                      ) : (
                        <span className="text-muted">без наряда</span>
                      )}
                      {r.client_name ? <span className="text-muted"> · {r.client_name}</span> : null}
                    </td>
                    <td className="text-[12.5px] text-muted">{r.user_name || "—"}</td>
                    <td className={cn("whitespace-nowrap text-right text-[13px] font-medium tabular-nums")}>
                      {money(r.amount)}
                    </td>
                    <td className="text-right">
                      <DeletePaymentButton id={r.id} amount={money(r.amount)} />
                    </td>
                  </Row>
                ))}
              </TBody>
            </Table>
          </div>
        ) : (
          <Empty title="Платежей за этот день нет" hint="Примите оплату по наряду или добавьте платёж без наряда выше." />
        )}
      </Card>
    </div>
  );
}

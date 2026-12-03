import Link from "next/link";
import { Search, Plus, ClipboardList } from "lucide-react";
import { listOrders } from "@/lib/queries";
import { ORDER_STATUS_LIST } from "@/lib/constants";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { OrderStatusBadge } from "@/components/status";
import { Empty } from "@/components/empty";
import { fmtDate } from "@/lib/date";
import { money } from "@/lib/utils";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TABS = [
  { value: "all", label: "Все" },
  { value: "active", label: "В работе" },
  ...ORDER_STATUS_LIST.map((s) => ({ value: s.value, label: s.label })),
];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const status = sp.status || "all";
  const q = sp.q || "";
  const rows = listOrders({ status, q, limit: 300 });
  const total = rows.reduce((s, o) => s + o.total, 0);
  const debt = rows.reduce((s, o) => s + Math.max(0, o.total - o.paid), 0);

  return (
    <div>
      <PageHeader
        title="Заказ-наряды"
        subtitle={`${rows.length} нарядов · итоги по фильтру: ${money(total)} · долг ${money(debt)}`}
      >
        <Button asChild size="sm">
          <Link href="/orders/new">
            <Plus className="size-4" /> Новый наряд
          </Link>
        </Button>
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/orders?status=${t.value}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={cn(
              "inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] transition-colors",
              status === t.value
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-surface text-muted hover:text-ink"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <Card>
        <form className="flex items-center gap-2 border-b border-line p-3" action="/orders">
          <input type="hidden" name="status" value={status} />
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input name="q" defaultValue={q} placeholder="Номер, клиент, телефон, госномер" className="pl-9" />
          </div>
          <Button type="submit" variant="secondary">
            Найти
          </Button>
          {q ? (
            <Button asChild variant="ghost">
              <Link href={`/orders?status=${status}`}>Сбросить</Link>
            </Button>
          ) : null}
        </form>

        {rows.length === 0 ? (
          <Empty
            title="Нарядов нет"
            hint="Создайте первый заказ-наряд или измените фильтр."
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <th>Наряд</th>
                <th>Клиент</th>
                <th>Автомобиль</th>
                <th>Мастер</th>
                <th>Статус</th>
                <th>Готовность</th>
                <th>Дата</th>
                <th className="text-right">Итого</th>
                <th className="text-right">Оплачено</th>
              </tr>
            </THead>
            <TBody>
              {rows.map((o) => (
                <Row key={o.id}>
                  <td>
                    <Link href={`/orders/${o.id}`} className="font-mono text-[12.5px] font-medium hover:text-brand">
                      {o.number}
                    </Link>
                    {o.docs_count > 0 ? (
                      <span className="ml-1.5 text-[10px] text-muted">док.</span>
                    ) : null}
                  </td>
                  <td>
                    <Link href={`/orders/${o.id}`} className="block hover:text-brand">
                      <p className="text-[13px] font-medium">{o.client_name || "—"}</p>
                      <p className="text-[11px] text-muted">{o.client_phone || ""}</p>
                    </Link>
                  </td>
                  <td>
                    <Link href={`/orders/${o.id}`} className="block hover:text-brand">
                      <p className="font-mono text-[11.5px]">{o.plate || "—"}</p>
                      <p className="text-[11px] text-muted">{[o.make, o.model].filter(Boolean).join(" ")}</p>
                    </Link>
                  </td>
                  <td className="text-[12.5px] text-muted">{o.master_name?.split(" ")[0] || "—"}</td>
                  <td><OrderStatusBadge status={o.status} /></td>
                  <td className="min-w-[90px]">
                    {o.items_count > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <div className="h-1 w-12 overflow-hidden rounded-full bg-surface-sunken">
                          <div
                            className={`h-full rounded-full ${o.done_count === o.items_count ? "bg-success-bright" : "bg-brand"}`}
                            style={{ width: `${Math.round((o.done_count / o.items_count) * 100)}%` }}
                          />
                        </div>
                        <span className="text-[11px] tabular-nums text-muted">
                          {o.done_count}/{o.items_count}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-[12px] text-muted">{fmtDate(o.created_at)}</td>
                  <td className="text-right font-medium tabular-nums">{money(o.total)}</td>
                  <td className="text-right tabular-nums">
                    <span className={o.total - o.paid > 0 ? "text-danger" : "text-muted"}>
                      {money(o.paid)}
                    </span>
                  </td>
                </Row>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-muted">
        <ClipboardList className="size-3.5" /> Из наряда создаются акт, счёт и договор-заказ.
      </p>
    </div>
  );
}

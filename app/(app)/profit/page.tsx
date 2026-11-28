import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, TrendingUp, Package, Wallet, Percent } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { profitByCategory, profitByMaster, profitOrders } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { money } from "@/lib/utils";
import { fmtDate } from "@/lib/date";

export const dynamic = "force-dynamic";

const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];

function monthShift(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default async function ProfitPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/work");

  const sp = await searchParams;
  const now = new Date();
  const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = /^\d{4}-\d{2}$/.test(sp.month || "") ? (sp.month as string) : cur;

  const orders = profitOrders(month);
  const masters = profitByMaster(month);
  const categories = profitByCategory(month);

  const gross = orders.reduce((s, o) => s + o.gross, 0);
  const discount = orders.reduce((s, o) => s + o.discount, 0);
  const cost = orders.reduce((s, o) => s + o.cost, 0);
  const salary = orders.reduce((s, o) => s + o.salary, 0);
  const revenue = gross - discount;
  const profit = revenue - cost - salary;
  const margin = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;

  const [y, m] = month.split("-").map(Number);

  const stat = (label: string, value: number, tone?: string) => (
    <Card className="p-4">
      <p className="text-[10.5px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-[19px] font-semibold tabular-nums ${tone || ""}`}>{money(value)}</p>
    </Card>
  );

  return (
    <div>
      <PageHeader
        title="Прибыль"
        subtitle="Выручка − себестоимость запчастей − начисления мастерам. Считается по закрытым нарядам."
      >
        <Badge tone={profit >= 0 ? "green" : "red"} className="h-7 px-3">
          <TrendingUp className="size-3.5" /> {money(profit)} · {margin}%
        </Badge>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button asChild variant="secondary" size="icon" aria-label="Предыдущий месяц">
          <Link href={`/profit?month=${monthShift(month, -1)}`}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <p className="min-w-[140px] text-center text-[14px] font-medium">
          {MONTHS[m - 1]} {y}
        </p>
        <Button asChild variant="secondary" size="icon" aria-label="Следующий месяц">
          <Link href={`/profit?month=${monthShift(month, 1)}`}>
            <ChevronRight className="size-4" />
          </Link>
        </Button>
        <span className="mx-1 h-5 w-px bg-line" />
        <Link
          href="/salary"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted hover:text-ink"
        >
          <Wallet className="size-3.5" /> Зарплата
        </Link>
        <Link
          href="/documents"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[12px] text-muted hover:text-ink"
        >
          <Package className="size-3.5" /> Документы
        </Link>
      </div>

      <div className="mb-4 grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {stat("Выручка (без скидок)", revenue)}
        {stat("Себестоимость запчастей", cost, "text-danger")}
        {stat("Начисления мастерам", salary, "text-danger")}
        {stat("Валовая прибыль", profit, profit >= 0 ? "text-success" : "text-danger")}
      </div>

      <div className="mb-4 grid gap-4 grid-cols-1 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">По мастерам</h2>
            <span className="text-[11.5px] text-muted">{masters.length}</span>
          </div>
          <Table>
            <THead>
              <tr>
                <th>Мастер</th>
                <th className="text-right">Выручка</th>
                <th className="text-right">Себест.</th>
                <th className="text-right">Зарплата</th>
                <th className="text-right">Прибыль</th>
              </tr>
            </THead>
            <TBody>
              {masters.map((r) => {
                const p = r.gross - r.cost - r.salary;
                return (
                  <Row key={r.name}>
                    <td className="text-[12.5px]">{r.name}</td>
                    <td className="text-right text-[12.5px] tabular-nums">{money(r.gross)}</td>
                    <td className="text-right text-[12.5px] tabular-nums text-muted">{money(r.cost)}</td>
                    <td className="text-right text-[12.5px] tabular-nums text-muted">{money(r.salary)}</td>
                    <td className="text-right text-[12.5px] font-medium tabular-nums">
                      <span className={p >= 0 ? "text-success" : "text-danger"}>{money(p)}</span>
                    </td>
                  </Row>
                );
              })}
              {masters.length === 0 ? (
                <Row>
                  <td colSpan={5} className="py-6 text-center text-[12.5px] text-muted">
                    За месяц нарядов нет
                  </td>
                </Row>
              ) : null}
            </TBody>
          </Table>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-[13px] font-semibold">По категориям</h2>
            <span className="text-[11.5px] text-muted">до скидок</span>
          </div>
          <Table>
            <THead>
              <tr>
                <th>Категория</th>
                <th className="text-right">Выручка</th>
                <th className="text-right">Себест.</th>
                <th className="text-right">Прибыль</th>
              </tr>
            </THead>
            <TBody>
              {categories.map((r) => {
                const p = r.gross - r.cost - r.salary;
                return (
                  <Row key={r.category}>
                    <td className="text-[12.5px]">{r.category}</td>
                    <td className="text-right text-[12.5px] tabular-nums">{money(r.gross)}</td>
                    <td className="text-right text-[12.5px] tabular-nums text-muted">{money(r.cost)}</td>
                    <td className="text-right text-[12.5px] font-medium tabular-nums">
                      <span className={p >= 0 ? "text-success" : "text-danger"}>{money(p)}</span>
                    </td>
                  </Row>
                );
              })}
              {categories.length === 0 ? (
                <Row>
                  <td colSpan={4} className="py-6 text-center text-[12.5px] text-muted">
                    Позиций нет
                  </td>
                </Row>
              ) : null}
            </TBody>
          </Table>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
          <div>
            <h2 className="text-[15px] font-semibold">Наряды за месяц</h2>
            <p className="text-[12.5px] text-muted">
              Прибыль = сумма позиций − скидка − себестоимость − % мастера
            </p>
          </div>
          <p className="flex items-center gap-2 text-[12.5px]">
            <Percent className="size-3.5 text-muted" />
            <span className="text-muted">маржа</span>
            <span className="font-semibold tabular-nums">{margin}%</span>
          </p>
        </div>
        <Table>
          <THead>
            <tr>
              <th>Наряд</th>
              <th>Дата</th>
              <th>Клиент</th>
              <th>Мастер</th>
              <th className="text-right">Сумма</th>
              <th className="text-right">Скидка</th>
              <th className="text-right">Себест.</th>
              <th className="text-right">Мастеру</th>
              <th className="text-right">Прибыль</th>
            </tr>
          </THead>
          <TBody>
            {orders.map((o) => (
              <Row key={o.id}>
                <td>
                  <Link href={`/orders/${o.id}`} className="font-mono text-[12px] font-medium hover:text-brand">
                    {o.number}
                  </Link>
                </td>                    <td className="whitespace-nowrap text-[12px] text-muted">
                      {fmtDate(o.closed_at || o.created_at)}
                    </td>
                <td className="max-w-[180px] truncate text-[12.5px]">{o.client_name || "—"}</td>
                <td className="max-w-[140px] truncate text-[12.5px] text-muted">{o.master_name || "—"}</td>
                <td className="text-right text-[12.5px] tabular-nums">{money(o.gross)}</td>
                <td className="text-right text-[12.5px] tabular-nums text-muted">{money(o.discount)}</td>
                <td className="text-right text-[12.5px] tabular-nums text-muted">{money(o.cost)}</td>
                <td className="text-right text-[12.5px] tabular-nums text-muted">{money(o.salary)}</td>
                <td className="text-right text-[13px] font-medium tabular-nums">
                  <span className={o.profit >= 0 ? "text-success" : "text-danger"}>{money(o.profit)}</span>
                </td>
              </Row>
            ))}
            {orders.length === 0 ? (
              <Row>
                <td colSpan={9} className="py-8 text-center text-[12.5px] text-muted">
                  В этом месяце нарядов не было
                </td>
              </Row>
            ) : null}
          </TBody>
        </Table>
      </Card>

      <p className="mt-4 text-[11.5px] text-muted">
        Наряды учитываются по дате закрытия, незакрытые — по дате создания. Отменённые не входят.
        Постоянные расходы (аренда, реклама) здесь не учитываются — это валовая прибыль.
      </p>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { Calculator, ChevronLeft, ChevronRight, Percent } from "lucide-react";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, THead, Row } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { money } from "@/lib/utils";
import { fmtDate } from "@/lib/date";
import { payrollsOf } from "@/lib/payroll";
import { PayrollActions } from "@/components/salary/payroll-actions";
import { SendPayroll } from "@/components/salary/send-payroll";

export const dynamic = "force-dynamic";

type DoneRow = {
  item_id: number;
  item_name: string;
  kind: string;
  qty: number;
  price: number;
  done_at: string;
  done_percent: number | null;
  order_id: number;
  order_number: string;
  client_name: string | null;
  master_id: number | null;
  master_name: string | null;
  master_percent: number;
};

const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];

function monthShift(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default async function SalaryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; master?: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/work");

  const sp = await searchParams;
  const now = new Date();
  const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = /^\d{4}-\d{2}$/.test(sp.month || "") ? (sp.month as string) : cur;
  const masterId = Number(sp.master) || 0;

  const masters = sqlite
    .prepare(
      "SELECT id, name, color, pay_percent FROM users WHERE active = 1 AND role = 'master' ORDER BY name"
    )
    .all() as { id: number; name: string; color: string; pay_percent: number }[];

  const rows = sqlite
    .prepare(
      `SELECT i.id item_id, i.name item_name, i.kind, i.qty, i.price, i.done_at, i.done_percent,
              o.id order_id, o.number order_number, c.name client_name,
              u.id master_id, u.name master_name, u.pay_percent master_percent
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE i.done = 1 AND i.done_at IS NOT NULL
         AND i.kind = 'service'
         AND strftime('%Y-%m', i.done_at) = ?
         AND (? = 0 OR u.id = ?)
       ORDER BY i.done_at DESC, i.id DESC`
    )
    .all(month, masterId, masterId) as DoneRow[];

  const withPay = rows.map((r) => {
    const pct = Number(r.done_percent ?? r.master_percent ?? 0);
    const base = r.qty * r.price;
    return { ...r, pct, base, pay: Math.round(base * pct) / 100 };
  });

  const totalBase = withPay.reduce((s, r) => s + r.base, 0);
  const totalPay = withPay.reduce((s, r) => s + r.pay, 0);

  const byMaster = masters
    .map((m) => {
      const list = withPay.filter((r) => r.master_id === m.id);
      return {
        ...m,
        count: list.length,
        base: list.reduce((s, r) => s + r.base, 0),
        pay: list.reduce((s, r) => s + r.pay, 0),
      };
    })
    .filter((m) => m.count > 0 || !masterId);

  const payrollBy = new Map(payrollsOf(month).map((p) => [p.master_id, p]));
  const [y, m] = month.split("-").map(Number);

  return (
    <div>
      <PageHeader
        title="Зарплата"
        subtitle="Расчёт от стоимости выполненных работ: % мастера × сумма работ"
      >
        <Badge tone="green" className="h-7 px-3">
          <Calculator className="size-3.5" /> {money(totalPay)} к выплате
        </Badge>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button asChild variant="secondary" size="icon" aria-label="Предыдущий месяц">
          <Link href={`/salary?month=${monthShift(month, -1)}${masterId ? `&master=${masterId}` : ""}`}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <p className="min-w-[140px] text-center text-[14px] font-medium">
          {MONTHS[m - 1]} {y}
        </p>
        <Button asChild variant="secondary" size="icon" aria-label="Следующий месяц">
          <Link href={`/salary?month=${monthShift(month, 1)}${masterId ? `&master=${masterId}` : ""}`}>
            <ChevronRight className="size-4" />
          </Link>
        </Button>

        <span className="mx-1 h-5 w-px bg-line" />

        <Link
          href={`/salary?month=${month}`}
          className={`inline-flex h-8 items-center rounded-lg border px-3 text-[12px] ${
            !masterId ? "border-brand/30 bg-brand-soft font-medium text-brand" : "border-line bg-surface text-muted"
          }`}
        >
          Все мастера
        </Link>
        {masters.map((m) => (
          <Link
            key={m.id}
            href={`/salary?month=${month}&master=${m.id}`}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] ${
              masterId === m.id
                ? "border-brand/30 bg-brand-soft font-medium text-brand"
                : "border-line bg-surface text-muted"
            }`}
          >
            <span className="size-2 rounded-full" style={{ background: m.color }} />
            {m.name.split(" ")[0]} · {m.pay_percent}%
          </Link>
        ))}
      </div>

      <div className="mb-4 grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {byMaster.map((m) => (
          <Card key={m.id} className="p-4">
            <div className="flex items-center gap-2.5">
              <Avatar name={m.name} color={m.color} size={34} />
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium">{m.name}</p>
                <p className="text-[11px] text-muted">
                  {m.pay_percent}% · {m.count} работ
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Работ на {money(m.base)}</p>
                <p className="text-[17px] font-semibold text-success">{money(m.pay)}</p>
              </div>
              <Percent className="size-4 text-muted" />
            </div>
            <p className="mt-2 text-[10.5px] text-muted">
              {payrollBy.get(m.id)?.status === "paid"
                ? "Выплачено"
                : payrollBy.get(m.id)?.status === "approved"
                  ? "Утверждено, ждёт выплаты"
                  : "Ждёт утверждения"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <PayrollActions masterId={m.id} period={month} status={payrollBy.get(m.id)?.status ?? null} />
              <SendPayroll masterId={m.id} period={month} />
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
          <div>
            <h2 className="text-[15px] font-semibold">История выполненных работ</h2>
            <p className="text-[12.5px] text-muted">
              За каждую работу видно сумму, % на момент отметки и начисление
            </p>
          </div>
          <p className="text-[13px]">
            <span className="text-muted">Работы на сумму </span>
            <span className="font-medium tabular-nums">{money(totalBase)}</span>
            <span className="text-muted"> · зарплата </span>
            <span className="font-semibold tabular-nums text-success">{money(totalPay)}</span>
          </p>
        </div>
        <Table>
          <THead>
            <tr>
              <th>Дата</th>
              <th>Наряд</th>
              <th>Работа</th>
              <th>Мастер</th>
              <th className="text-right">Сумма</th>
              <th className="text-right">%</th>
              <th className="text-right">К начислению</th>
            </tr>
          </THead>
          <TBody>
            {withPay.map((r) => (
              <Row key={r.item_id}>
                <td className="whitespace-nowrap text-[12px] text-muted">{fmtDate(r.done_at)}</td>
                <td>
                  <Link href={`/orders/${r.order_id}`} className="text-[12.5px] text-brand hover:underline">
                    № {r.order_number}
                  </Link>
                  <p className="truncate text-[11px] text-muted">{r.client_name || "—"}</p>
                </td>
                <td className="text-[12.5px]">
                  {r.item_name}
                  <span className="ml-1.5 text-[10.5px] uppercase text-muted">
                    {r.kind === "part" ? "запч." : "раб."}
                  </span>
                  <p className="text-[11px] text-muted">
                    {r.qty} × {money(r.price)}
                  </p>
                </td>
                <td className="text-[12.5px]">{r.master_name || "—"}</td>
                <td className="whitespace-nowrap text-right text-[12.5px] tabular-nums">
                  {money(r.base)}
                </td>
                <td className="text-right text-[12.5px] tabular-nums">
                  {r.pct > 0 ? `${r.pct}%` : <span className="text-muted">0%</span>}
                </td>
                <td className="whitespace-nowrap text-right text-[13px] font-medium tabular-nums text-success">
                  {money(r.pay)}
                </td>
              </Row>
            ))}
            {withPay.length === 0 ? (
              <Row>
                <td colSpan={7} className="py-8 text-center text-[12.5px] text-muted">
                  В этом месяце нет выполненных работ. Отметьте работы в разделе «Выполнение работ».
                </td>
              </Row>
            ) : null}
          </TBody>
        </Table>
      </Card>

      <p className="mt-4 text-[11.5px] text-muted">
        Процент фиксируется в момент отметки о выполнении — изменение % в профиле не меняет
        прошлые начисления. Меняется % в разделе «Команда».
      </p>
    </div>
  );
}

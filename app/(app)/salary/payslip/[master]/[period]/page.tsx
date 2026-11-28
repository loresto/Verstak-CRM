import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sqlite } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { payroll, payrollItems, payrollSummary } from "@/lib/payroll";
import { fmtDate } from "@/lib/date";
import { money } from "@/lib/utils";
import { PrintPayslip } from "@/components/salary/print-payslip";

export const dynamic = "force-dynamic";

const MONTHS = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
];

export default async function PayslipPage({
  params,
}: {
  params: Promise<{ master: string; period: string }>;
}) {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/work");

  const { master, period } = await params;
  const masterId = Number(master);
  if (!Number.isInteger(masterId) || !/^\d{4}-\d{2}$/.test(period)) notFound();

  const user = sqlite.prepare("SELECT id, name, pay_percent FROM users WHERE id = ?").get(masterId) as
    | { id: number; name: string; pay_percent: number }
    | undefined;
  if (!user) notFound();

  const items = payrollItems(masterId, period);
  const sum = payrollSummary(masterId, period);
  const p = payroll(masterId, period);
  const org = readSettings(["org_name", "org_phone", "org_address"]);
  const [y, m] = period.split("-").map(Number);
  const status = !p ? "начислено" : p.status === "approved" ? "утверждено" : "выплачено";

  return (
    <div className="mx-auto max-w-3xl bg-surface p-4 print:p-0">
      <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
        <Link href={`/salary?month=${period}`} className="text-[12.5px] text-brand hover:underline">
          ← К зарплате
        </Link>
        <PrintPayslip />
      </div>

      <div className="rounded-xl2 border border-line bg-surface p-6 print:border-0 print:p-0">
        <div className="text-center">
          <h1 className="text-[16px] font-semibold">Расчётный лист</h1>
          <p className="text-[12px] text-muted">
            {org.org_name} · {MONTHS[m - 1]} {y}
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 text-[12.5px]">
          <p>
            <span className="text-muted">Сотрудник: </span>
            {user.name}
          </p>
          <p>
            <span className="text-muted">Процент: </span>
            {user.pay_percent}%
          </p>
          <p>
            <span className="text-muted">Работ: </span>
            {sum.works}
          </p>
          <p>
            <span className="text-muted">Статус: </span>
            {status}
            {p?.paid_at ? ` от ${fmtDate(p.paid_at)}` : ""}
          </p>
        </div>

        <table className="mt-5 w-full border-collapse text-[11.5px]">
          <thead>
            <tr className="border-b border-line-strong text-left text-muted">
              <th className="py-1.5 pr-2">Дата</th>
              <th className="py-1.5 pr-2">Наряд</th>
              <th className="py-1.5 pr-2">Работа</th>
              <th className="py-1.5 pr-2 text-right">Сумма</th>
              <th className="py-1.5 pr-2 text-right">%</th>
              <th className="py-1.5 text-right">Начислено</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.item_id} className="border-b border-line">
                <td className="py-1.5 pr-2">{fmtDate(i.done_at)}</td>
                <td className="py-1.5 pr-2">{i.order_number}</td>
                <td className="py-1.5 pr-2">
                  {i.item_name}
                  {i.client_name ? <span className="text-muted"> · {i.client_name}</span> : null}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money(i.qty * i.price)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{i.pct}%</td>
                <td className="py-1.5 text-right tabular-nums">{money(i.pay)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5} className="py-2 text-right font-medium">
                Итого к выплате
              </td>
              <td className="py-2 text-right text-[13px] font-semibold tabular-nums">{money(sum.amount)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-8 grid grid-cols-2 gap-8 text-[11.5px] text-muted">
          <div className="border-t border-line pt-1">Сотрудник</div>
          <div className="border-t border-line pt-1">Руководитель</div>
        </div>

        <p className="mt-4 text-[10.5px] text-muted-soft">
          Запчасти не оплачиваются: процент начисляется только за работы. Проценты зафиксированы на момент отметки работ.
        </p>
      </div>
    </div>
  );
}

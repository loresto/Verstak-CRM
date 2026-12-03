/**
 * Зарплата: начисление считается по отметкам мастера, администратор утверждает
 * месяц и отмечает выплату. Проценты фиксируются на момент отметки работ,
 * поэтому утверждение не меняет прошлые суммы.
 */
import { sqlite } from "@/lib/db";
import { logAction } from "@/lib/audit";

export type PayrollStatus = "draft" | "approved" | "paid";

export type Payroll = {
  master_id: number;
  master_name: string;
  period: string;
  status: PayrollStatus;
  amount: number;
  works: number;
  approved_at: string | null;
  paid_at: string | null;
};

const SELECT = `
  SELECT p.master_id, u.name master_name, p.period, p.status, p.amount, p.works, p.approved_at, p.paid_at
  FROM payrolls p JOIN users u ON u.id = p.master_id`;

export function payrollsOf(period: string): Payroll[] {
  return sqlite.prepare(`${SELECT} WHERE p.period = ? ORDER BY u.name`).all(period) as Payroll[];
}

export function payroll(masterId: number, period: string): Payroll | null {
  return (sqlite.prepare(`${SELECT} WHERE p.master_id = ? AND p.period = ?`).get(masterId, period) as Payroll | undefined) || null;
}

export type PayrollItem = {
  item_id: number;
  item_name: string;
  order_number: string;
  client_name: string | null;
  done_at: string;
  qty: number;
  price: number;
  pct: number;
  pay: number;
  approved: number;
};

/** Позиции мастера за месяц — основа и расчёта, и расчётного листа. */
export function payrollItems(masterId: number, period: string): PayrollItem[] {
  return sqlite
    .prepare(
      `SELECT i.id item_id, i.name item_name, o.number order_number, c.name client_name, i.done_at,
              i.qty, i.price, i.approved,
              COALESCE(i.done_percent, u.pay_percent, 0) pct,
              ROUND(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0, 2) pay
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN users u ON u.id = COALESCE(i.done_by, o.master_id)
       WHERE COALESCE(i.done_by, o.master_id) = ? AND i.kind = 'service' AND i.done = 1 AND i.done_at IS NOT NULL
         AND strftime('%Y-%m', i.done_at) = ?
       ORDER BY i.done_at, i.id`
    )
    .all(masterId, period) as PayrollItem[];
}

export function payrollSummary(masterId: number, period: string): { amount: number; works: number } {
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) works,
              COALESCE(SUM(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0), 0) amount
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN users u ON u.id = COALESCE(i.done_by, o.master_id)
       WHERE COALESCE(i.done_by, o.master_id) = ? AND i.kind = 'service' AND i.done = 1 AND i.done_at IS NOT NULL
         AND strftime('%Y-%m', i.done_at) = ?`
    )
    .get(masterId, period) as { works: number; amount: number };
  return { works: Number(row.works) || 0, amount: Math.round(Number(row.amount) || 0) };
}

/** Утвердить месяц: начисления фиксируются, статус — approved. */
export function approvePayroll(masterId: number, period: string, userId: number): { ok: boolean; error?: string } {
  const sum = payrollSummary(masterId, period);
  if (!sum.works) return { ok: false, error: "За этот месяц нет выполненных работ" };
  const existing = payroll(masterId, period);
  if (existing?.status === "paid") return { ok: false, error: "Месяц уже выплачен" };
  if (existing?.status === "approved") {
    if (Math.abs(Number(existing.amount) - sum.amount) <= 0.5) return { ok: true };
    return {
      ok: false,
      error: `Месяц уже утверждён на ${existing.amount} ₽. Сначала отмените утверждение, чтобы пересчитать.`,
    };
  }

  sqlite
    .prepare(
      `INSERT INTO payrolls (master_id, period, status, amount, works, approved_at)
       VALUES (?,?,'approved',?,?,datetime('now','localtime'))
       ON CONFLICT(master_id, period) DO UPDATE SET
         status = 'approved', amount = excluded.amount, works = excluded.works,
         approved_at = excluded.approved_at`
    )
    .run(masterId, period, sum.amount, sum.works);

  sqlite
    .prepare(
      `UPDATE order_items SET approved = 1, approved_at = datetime('now','localtime'), approved_by = ?
       WHERE id IN (
         SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id
         WHERE COALESCE(i.done_by, o.master_id) = ? AND i.kind = 'service' AND i.done = 1
           AND strftime('%Y-%m', i.done_at) = ?
       )`
    )
    .run(userId, masterId, period);

  logAction(userId, "payroll.approve", "user", masterId, { period, ...sum });
  return { ok: true };
}

/** Отметить выплату. */
export function payPayroll(masterId: number, period: string, userId: number): { ok: boolean; error?: string } {
  const p = payroll(masterId, period);
  if (!p) return { ok: false, error: "Месяц ещё не утверждён" };
  if (p.status === "paid") return { ok: false, error: "Уже выплачено" };
  sqlite
    .prepare("UPDATE payrolls SET status = 'paid', paid_at = datetime('now','localtime') WHERE master_id = ? AND period = ?")
    .run(masterId, period);
  logAction(userId, "payroll.pay", "user", masterId, { period, amount: p.amount });
  return { ok: true };
}

/** Отменить утверждение (если нашли ошибку до выплаты). */
export function revokePayroll(masterId: number, period: string, userId: number): { ok: boolean; error?: string } {
  const p = payroll(masterId, period);
  if (!p) return { ok: false, error: "Нечего отменять" };
  if (p.status === "paid") return { ok: false, error: "Выплаченный месяц не отменяется" };
  sqlite.prepare("DELETE FROM payrolls WHERE master_id = ? AND period = ?").run(masterId, period);
  sqlite
    .prepare(
      `UPDATE order_items SET approved = 0, approved_at = NULL, approved_by = NULL
       WHERE id IN (
         SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id
         WHERE COALESCE(i.done_by, o.master_id) = ? AND strftime('%Y-%m', i.done_at) = ?
       )`
    )
    .run(masterId, period);
  logAction(userId, "payroll.revoke", "user", masterId, { period });
  return { ok: true };
}

/** Текст для мастера в MAX: статус его зарплаты за месяц. */
export function payrollStatusText(masterId: number, period: string, amount: number, works: number): string {
  const p = payroll(masterId, period);
  if (!p) return `Статус: начислено, ждёт утверждения администратором.`;
  if (p.status === "approved") return `Статус: утверждено администратором${p.approved_at ? ` ${p.approved_at.slice(0, 10)}` : ""}, ждёт выплаты.`;
  return `Статус: выплачено${p.paid_at ? ` ${p.paid_at.slice(0, 10)}` : ""}.`;
}

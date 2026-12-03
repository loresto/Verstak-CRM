/**
 * Платежи по нарядам: касса, способы оплаты, выручка и долги.
 * Суммы дублируются в orders.paid, чтобы старые экраны продолжали работать.
 */
import { sqlite } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { todayISO } from "@/lib/date";

export const PAYMENT_METHODS: Record<string, string> = {
  cash: "Наличные",
  card: "Карта",
  transfer: "Перевод",
};

export type CashRow = {
  id: number;
  amount: number;
  method: string;
  note: string | null;
  created_at: string;
  order_id: number | null;
  order_number: string | null;
  client_name: string | null;
  user_name: string | null;
};

export type CashSummary = {
  rows: CashRow[];
  total: number;
  byMethod: { method: string; label: string; total: number; count: number }[];
  count: number;
};

export function addPayment(opts: {
  orderId: number | null;
  amount: number;
  method: string;
  note?: string | null;
  userId: number;
  /** Клиент для платежа без наряда (предоплата, аренда, услуга вне наряда). */
  clientId?: number | null;
}): { ok: boolean; error?: string } {
  const amount = Math.round(Number(opts.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Сумма должна быть больше нуля" };
  const method = PAYMENT_METHODS[opts.method] ? opts.method : "cash";

  let clientId: number | null = opts.orderId ? null : (opts.clientId ?? null);
  if (clientId) {
    const client = sqlite.prepare("SELECT id FROM clients WHERE id = ?").get(clientId) as { id: number } | undefined;
    if (!client) return { ok: false, error: "Клиент не найден" };
  }
  if (opts.orderId) {
    const order = sqlite
      .prepare(
        `SELECT o.id, o.client_id,
                COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id = o.id),0)
                  - o.discount - o.paid AS due
         FROM orders o WHERE o.id = ?`
      )
      .get(opts.orderId) as { id: number; client_id: number | null; due: number } | undefined;
    if (!order) return { ok: false, error: "Наряд не найден" };
    // Переплата не создаёт отрицательный долг: сумма ограничена остатком наряда.
    const due = Math.round(Number(order.due || 0) * 100) / 100;
    if (due <= 0.5) return { ok: false, error: "Наряд уже оплачен — принимать больше нечего" };
    if (amount > due + 0.5) {
      return { ok: false, error: `Сумма больше остатка: к оплате ${due.toFixed(2)} ₽` };
    }
    clientId = order.client_id;
  }

  sqlite
    .prepare(
      `INSERT INTO payments (order_id, client_id, amount, method, note, created_by)
       VALUES (?,?,?,?,?,?)`
    )
    .run(opts.orderId, clientId, amount, method, (opts.note || "").slice(0, 200) || null, opts.userId);

  if (opts.orderId) {
    sqlite
      .prepare("UPDATE orders SET paid = ROUND(COALESCE(paid,0) + ?, 2), payment = ? WHERE id = ?")
      .run(amount, PAYMENT_METHODS[method], opts.orderId);
  }

  logAction(opts.userId, "payment.add", opts.orderId ? "order" : "client", opts.orderId || clientId || undefined, {
    amount,
    method,
  });
  return { ok: true };
}

/** Клиенты для ручного платежа в кассе: короткий список без лишних полей. */
export function cashClients(): { id: number; name: string; phone: string }[] {
  return sqlite
    .prepare("SELECT id, name, phone FROM clients ORDER BY favorite DESC, name LIMIT 300")
    .all() as { id: number; name: string; phone: string }[];
}

export function cashDay(dateISO?: string): CashSummary {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateISO || "") ? (dateISO as string) : todayISO();
  const rows = sqlite
    .prepare(
      `SELECT p.id, p.amount, p.method, p.note, p.created_at, p.order_id,
              o.number order_number, c.name client_name, u.name user_name
       FROM payments p
       LEFT JOIN orders o ON o.id = p.order_id
       LEFT JOIN clients c ON c.id = p.client_id
       LEFT JOIN users u ON u.id = p.created_by
       WHERE date(p.created_at) = ?
       ORDER BY p.id DESC`
    )
    .all(date) as CashRow[];

  const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
  const byMethod = Object.entries(PAYMENT_METHODS).map(([method, label]) => {
    const list = rows.filter((r) => r.method === method);
    return { method, label, total: list.reduce((s, r) => s + Number(r.amount || 0), 0), count: list.length };
  });

  return { rows, total, byMethod, count: rows.length };
}

/**
 * Выручка по платежам. Если за период платежей нет (старые наряды),
 * падаем на orders.paid по закрытым нарядам — цифра не обнуляется.
 */
export function revenueBetween(fromISO: string, toISO: string): { total: number; count: number } {
  const pay = sqlite
    .prepare("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM payments WHERE date(created_at) BETWEEN ? AND ?")
    .get(fromISO, toISO) as { c: number; s: number };
  if (pay.c > 0) return { total: Number(pay.s), count: Number(pay.c) };
  const old = sqlite
    .prepare(
      "SELECT COUNT(*) c, COALESCE(SUM(paid),0) s FROM orders WHERE closed_at IS NOT NULL AND date(closed_at) BETWEEN ? AND ?"
    )
    .get(fromISO, toISO) as { c: number; s: number };
  return { total: Number(old.s), count: Number(old.c) };
}

export function revenueToday(): { total: number; count: number } {
  const d = todayISO();
  return revenueBetween(d, d);
}

export function revenueMonth(): { total: number; count: number } {
  const d = todayISO();
  return revenueBetween(`${d.slice(0, 7)}-01`, d);
}

export type DebtRow = { order_id: number; number: string; client: string | null; plate: string | null; due: number; closed_at: string | null };

export function debts(limit = 20): DebtRow[] {
  return sqlite
    .prepare(
      `SELECT o.id order_id, o.number, c.name client, v.plate, o.closed_at,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.status <> 'canceled'
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5
       ORDER BY due DESC LIMIT ?`
    )
    .all(limit) as DebtRow[];
}

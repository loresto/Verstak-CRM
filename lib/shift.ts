import "server-only";
import { sqlite } from "@/lib/db";
import { PAYMENTS } from "@/lib/constants";
import { isoDate } from "@/lib/date";

export type ShiftReport = {
  date: string;
  closedCount: number;
  revenue: number;
  avgCheck: number;
  created: number;
  dueFromClosed: number;
  byPayment: { method: string; label: string; count: number; amount: number }[];
  unpaid: {
    id: number;
    number: string;
    client_name: string | null;
    plate: string | null;
    status: string;
    due: number;
  }[];
  unpaidTotal: number;
  unpaidCount: number;
  salaries: { name: string; items: number; amount: number }[];
  salaryTotal: number;
  bookings: number;
  noShows: number;
  ratings: { count: number; avg: number };
};

/** Итог дня для администратора: касса, долги, зарплата мастерам, оценки. */
export function shiftReport(date?: string): ShiftReport {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date! : isoDate(new Date());
  const one = <T,>(sql: string, ...args: unknown[]) =>
    sqlite.prepare(sql).get(...(args as never[])) as T;

  const closed = one<{ c: number; sum: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(paid),0) sum FROM orders
     WHERE status = 'closed' AND date(closed_at) = ?`,
    day
  );
  const created = one<{ c: number }>(
    "SELECT COUNT(*) c FROM orders WHERE date(created_at) = ?",
    day
  ).c;

  const byPayment = (
    sqlite
      .prepare(
        `SELECT COALESCE(NULLIF(payment,''),'') AS method, COUNT(*) AS count,
                COALESCE(SUM(paid),0) AS amount
         FROM orders WHERE status = 'closed' AND date(closed_at) = ?
         GROUP BY COALESCE(NULLIF(payment,''),'') ORDER BY amount DESC`
      )
      .all(day) as { method: string; count: number; amount: number }[]
  ).map((r) => ({
    ...r,
    label: PAYMENTS[r.method as keyof typeof PAYMENTS] ?? (r.method ? r.method : "Не указан"),
  }));

  const unpaid = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, c.name AS client_name, v.plate,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0)
                - o.discount - o.paid AS due
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.status NOT IN ('canceled')
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0)
             - o.discount - o.paid > 0.5
       ORDER BY o.id DESC LIMIT 30`
    )
    .all() as ShiftReport["unpaid"];

  const unpaidTotals = one<{ c: number; sum: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(
        COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0)
          - o.discount - o.paid),0) sum
     FROM orders o WHERE o.status NOT IN ('canceled')
       AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0)
           - o.discount - o.paid > 0.5`
  );

  const salaries = sqlite
    .prepare(
      `SELECT COALESCE(u.name, '—') AS name, COUNT(*) AS items,
              COALESCE(SUM(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0),0) AS amount
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE i.done = 1 AND i.kind = 'service' AND date(i.done_at) = ? AND o.status <> 'canceled'
       GROUP BY o.master_id, u.name
       ORDER BY amount DESC`
    )
    .all(day) as { name: string; items: number; amount: number }[];

  const bookings = one<{ c: number }>(
    "SELECT COUNT(*) c FROM bookings WHERE date(start_at) = ? AND status <> 'canceled'",
    day
  ).c;
  const noShows = one<{ c: number }>(
    "SELECT COUNT(*) c FROM bookings WHERE date(start_at) = ? AND status = 'no_show'",
    day
  ).c;

  const ratingRows = sqlite
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(AVG(score),0) AS avg FROM ratings
       WHERE score IS NOT NULL AND date(COALESCE(answered_at, created_at)) = ?`
    )
    .get(day) as { count: number; avg: number };

  const revenue = Number(closed.sum) || 0;
  return {
    date: day,
    closedCount: closed.c,
    revenue,
    avgCheck: closed.c ? revenue / closed.c : 0,
    created,
    dueFromClosed: 0,
    byPayment,
    unpaid,
    unpaidTotal: Number(unpaidTotals.sum) || 0,
    unpaidCount: unpaidTotals.c,
    salaries,
    salaryTotal: salaries.reduce((s, m) => s + m.amount, 0),
    bookings,
    noShows,
    ratings: { count: ratingRows.count, avg: Number(ratingRows.avg) || 0 },
  };
}

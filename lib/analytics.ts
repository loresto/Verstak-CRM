import "server-only";
import { sqlite } from "@/lib/db";
import { addDaysISO, diffDays } from "@/lib/period";
import { MONTHS_SHORT, WEEKDAYS, isoDate, startOfWeek, todayISO } from "@/lib/date";
import { readSettings } from "@/lib/settings";

/**
 * Аналитика за период: деньги, наряды, клиенты, записи, мастера и работы.
 * Все запросы параметризованы датами — страница сравнивает два периода.
 */
export type Analytics = {
  revenue: {
    total: number;
    count: number;
    cash: number;
    card: number;
    transfer: number;
  };
  orders: {
    created: number;
    closed: number;
    canceled: number;
    avgCheck: number;
    avgHours: number | null;
  };
  clients: {
    newCount: number;
    repeat: number;
    repeatShare: number;
    ltv: number;
  };
  bookings: {
    total: number;
    converted: number;
    conversion: number;
    bySource: { source: string; label: string; count: number }[];
  };
  approvals: {
    declined: number;
    declinedSum: number;
    approved: number;
    approvedSum: number;
    undecided: number;
    topDeclined: { name: string; count: number; sum: number }[];
  };
  masters: { id: number; name: string; closed: number; avg: number; revenue: number }[];
  topWorks: { name: string; uses: number; avg: number }[];
  topModels: { model: string; orders: number; avg: number }[];
  topClients: { name: string; orders: number; sum: number }[];
  warranty: {
    orders: number;
    works: number;
    cost: number;
    top: { name: string; count: number }[];
  };
  ratings: { count: number; avg: number };
  debt: number;
  parts: { revenue: number; cost: number };
  works: { revenue: number; cost: number };
  /** Ряд поступлений по дням/неделям/месяцам — шаг зависит от длины периода. */
  series: { label: string; total: number; orders: number }[];
  /** Когда приезжают: записи по дням недели и часам, выручка по дням закрытия. */
  load: {
    byWeekday: { day: number; label: string; bookings: number; revenue: number }[];
    byHour: { hour: number; count: number }[];
    busiestDay: string | null;
    quietestDay: string | null;
    busiestHour: number | null;
  };
  /** Долг клиентов по возрасту: чем старше, тем хуже возвращается. */
  debtAging: { label: string; amount: number; count: number }[];
  /** База клиентов по давности последнего визита — сколько можно вернуть. */
  clientBase: {
    active90: number;
    days91to180: number;
    days181to365: number;
    older365: number;
    never: number;
  };
  topParts: { name: string; uses: number; revenue: number }[];
};

/** Прогноз текущего месяца по факту поступлений и цели из настроек. */
export type MonthForecast = {
  month: string;
  earned: number;
  goal: number;
  daysInMonth: number;
  daysPassed: number;
  daysLeft: number;
  perDay: number;
  projected: number;
  planGap: number;
  neededPerDay: number;
};

/** Что уже стоит в календаре: ожидаемая выручка по прайсу записей. */
export type Upcoming = {
  tomorrowCount: number;
  tomorrowValue: number;
  weekCount: number;
  weekValue: number;
};

/** План-факт записи на текущую неделю: ёмкость окон против занятости. */
export type WeekPlanFact = {
  from: string;
  to: string;
  posts: number;
  slotMin: number;
  capacity: number;
  occupied: number;
  loadPct: number;
  bookings: number;
  canceled: number;
  noShow: number;
  underload: number;
  days: {
    date: string;
    label: string;
    isToday: boolean;
    capacity: number;
    occupied: number;
    loadPct: number;
    bookings: number;
    canceled: number;
    noShow: number;
    underload: number;
    underloadHours: number;
  }[];
};

const one = <T,>(sql: string, ...args: unknown[]) =>
  sqlite.prepare(sql).get(...(args as never[])) as T;

const SOURCE_LABELS: Record<string, string> = {
  manual: "Вручную",
  max: "MAX",
  phone: "Телефон",
  online: "Онлайн",
};

/** Суммы поступлений по способам оплаты за период. */
function revenueByMethod(from: string, to: string) {
  return sqlite
    .prepare(
      `SELECT method, COUNT(*) c, COALESCE(SUM(amount),0) s
         FROM payments WHERE date(created_at) BETWEEN ? AND ? GROUP BY method`
    )
    .all(from, to) as { method: string; c: number; s: number }[];
}

/** Ряд поступлений и закрытых нарядов по датам периода. */
function buildSeries(from: string, to: string) {
  const payRows = sqlite
    .prepare(
      `SELECT date(created_at) d, COALESCE(SUM(amount),0) total
         FROM payments WHERE date(created_at) BETWEEN ? AND ? GROUP BY d`
    )
    .all(from, to) as { d: string; total: number }[];
  if (payRows.length === 0) return [];

  const orderRows = sqlite
    .prepare(
      `SELECT date(closed_at) d, COUNT(*) c FROM orders
        WHERE status = 'closed' AND date(closed_at) BETWEEN ? AND ? GROUP BY d`
    )
    .all(from, to) as { d: string; c: number }[];
  const orderMap = new Map(orderRows.map((r) => [r.d, r.c]));

  const span = diffDays(from, to);
  const mode = span <= 31 ? "day" : span <= 140 ? "week" : "month";
  const first = payRows.reduce((min, r) => (r.d < min ? r.d : min), payRows[0].d);

  const buckets = new Map<string, { label: string; total: number; orders: number }>();
  const keyOf = (d: string) => {
    if (mode === "day") return d;
    if (mode === "week") return isoDate(startOfWeek(new Date(`${d}T12:00:00`)));
    return d.slice(0, 7);
  };
  const labelOf = (key: string) => {
    if (mode === "day") return `${key.slice(8, 10)}.${key.slice(5, 7)}`;
    if (mode === "week") return `${key.slice(8, 10)}.${key.slice(5, 7)}`;
    const [y, m] = key.split("-").map(Number);
    return `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}`;
  };

  for (let d = first; d <= to; d = addDaysISO(d, 1)) {
    const key = keyOf(d);
    if (!buckets.has(key)) buckets.set(key, { label: labelOf(key), total: 0, orders: 0 });
    const b = buckets.get(key)!;
    b.total += Number(payRows.find((r) => r.d === d)?.total ?? 0);
    b.orders += orderMap.get(d) ?? 0;
  }
  return [...buckets.values()];
}

export function analytics(from: string, to: string): Analytics {
  // Поступления: сначала платежи; если их нет (старые наряды) — оплаты закрытых.
  const methods = revenueByMethod(from, to);
  const methodTotal = methods.reduce((s, m) => s + Number(m.s), 0);
  const methodCount = methods.reduce((s, m) => s + Number(m.c), 0);
  const closedPaid = one<{ c: number; s: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(paid),0) s FROM orders
      WHERE status = 'closed' AND date(closed_at) BETWEEN ? AND ?`,
    from,
    to
  );
  const usePayments = methodCount > 0;
  const revenueTotal = usePayments ? methodTotal : Number(closedPaid.s);
  const revenueCount = usePayments ? methodCount : Number(closedPaid.c);
  const byMethod = (name: string) =>
    usePayments ? Number(methods.find((m) => m.method === name)?.s ?? 0) : 0;

  const ordersCreated = one<{ c: number }>(
    `SELECT COUNT(*) c FROM orders
      WHERE status <> 'canceled' AND date(created_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;
  const ordersCanceled = one<{ c: number }>(
    `SELECT COUNT(*) c FROM orders
      WHERE status = 'canceled' AND date(created_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;
  const closed = one<{ c: number; sum: number; hours: number | null }>(
    `SELECT COUNT(*) c, COALESCE(SUM(d.total),0) sum,
            ROUND(AVG((julianday(o.closed_at) - julianday(o.created_at)) * 24), 1) hours
       FROM orders o LEFT JOIN order_due d ON d.order_id = o.id
      WHERE o.status = 'closed' AND date(o.closed_at) BETWEEN ? AND ?`,
    from,
    to
  );

  const newClients = one<{ c: number }>(
    `SELECT COUNT(*) c FROM clients WHERE date(created_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;

  // LTV и доля повторных считаются по всей базе, а не за период.
  const clientTotal = one<{ c: number }>("SELECT COUNT(*) c FROM clients").c;
  const repeat = one<{ c: number }>(
    "SELECT COUNT(*) c FROM (SELECT client_id FROM orders WHERE client_id IS NOT NULL GROUP BY client_id HAVING COUNT(*) > 1)"
  ).c;
  const paidAll = one<{ s: number }>("SELECT COALESCE(SUM(paid),0) s FROM orders").s;

  const bookingsTotal = one<{ c: number }>(
    `SELECT COUNT(*) c FROM bookings
      WHERE status <> 'canceled' AND date(start_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;
  const bookingsConverted = one<{ c: number }>(
    `SELECT COUNT(DISTINCT b.id) c FROM bookings b
       JOIN orders o ON o.booking_id = b.id AND o.status <> 'canceled'
      WHERE date(b.start_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;
  const bookingSources = sqlite
    .prepare(
      `SELECT source, COUNT(*) count FROM bookings
        WHERE status <> 'canceled' AND date(start_at) BETWEEN ? AND ?
        GROUP BY source ORDER BY count DESC`
    )
    .all(from, to) as { source: string; count: number }[];

  const declined = one<{ c: number; s: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(i.qty * i.price),0) s
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.approval = 'declined' AND date(o.created_at) BETWEEN ? AND ?`,
    from,
    to
  );
  const approved = one<{ c: number; s: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(i.qty * i.price),0) s
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.approval = 'approved' AND date(o.created_at) BETWEEN ? AND ?`,
    from,
    to
  );
  const undecided = one<{ c: number }>(
    `SELECT COUNT(*) c FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.approval = 'pending' AND o.status IN ('new','in_progress','waiting','ready')`
  ).c;
  const topDeclined = sqlite
    .prepare(
      `SELECT i.name, COUNT(*) count, COALESCE(SUM(i.qty * i.price),0) sum
         FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE i.approval = 'declined' AND date(o.created_at) BETWEEN ? AND ?
        GROUP BY i.name ORDER BY count DESC, sum DESC LIMIT 6`
    )
    .all(from, to) as { name: string; count: number; sum: number }[];

  const masters = sqlite
    .prepare(
      `SELECT u.id, u.name, COUNT(o.id) AS closed,
              ROUND(COALESCE(AVG(d.total),0)) AS avg,
              ROUND(COALESCE(SUM(o.paid),0)) AS revenue
         FROM users u
         LEFT JOIN orders o ON o.master_id = u.id AND o.status = 'closed'
              AND date(o.closed_at) BETWEEN ? AND ?
         LEFT JOIN order_due d ON d.order_id = o.id
        WHERE u.active = 1 AND u.role = 'master'
        GROUP BY u.id ORDER BY revenue DESC`
    )
    .all(from, to) as { id: number; name: string; closed: number; avg: number; revenue: number }[];

  const topWorks = sqlite
    .prepare(
      `SELECT i.name, COUNT(*) uses, ROUND(AVG(i.price)) avg
         FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE i.kind = 'service' AND date(o.created_at) BETWEEN ? AND ?
        GROUP BY i.name ORDER BY uses DESC, avg DESC LIMIT 8`
    )
    .all(from, to) as { name: string; uses: number; avg: number }[];

  const topModels = sqlite
    .prepare(
      `SELECT TRIM(COALESCE(v.make,'') || ' ' || COALESCE(v.model,'')) AS model,
              COUNT(o.id) AS orders, ROUND(COALESCE(AVG(d.total),0)) AS avg
         FROM orders o JOIN vehicles v ON v.id = o.vehicle_id
         LEFT JOIN order_due d ON d.order_id = o.id
        WHERE date(o.created_at) BETWEEN ? AND ?
          AND TRIM(COALESCE(v.make,'') || COALESCE(v.model,'')) <> ''
        GROUP BY model ORDER BY orders DESC LIMIT 8`
    )
    .all(from, to) as { model: string; orders: number; avg: number }[];

  const topClients = sqlite
    .prepare(
      `SELECT c.name, COUNT(*) orders, COALESCE(SUM(p.amount),0) sum
         FROM payments p JOIN clients c ON c.id = p.client_id
        WHERE date(p.created_at) BETWEEN ? AND ?
        GROUP BY c.id ORDER BY sum DESC LIMIT 5`
    )
    .all(from, to) as { name: string; orders: number; sum: number }[];

  const warrantyOrders = one<{ c: number }>(
    `SELECT COUNT(*) c FROM orders
      WHERE warranty_of IS NOT NULL AND date(created_at) BETWEEN ? AND ?`,
    from,
    to
  ).c;
  const warrantyWorks = one<{ c: number; cost: number }>(
    `SELECT COUNT(*) c, COALESCE(SUM(i.qty * i.cost),0) cost
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.warranty_of IS NOT NULL AND date(o.created_at) BETWEEN ? AND ?`,
    from,
    to
  );
  const warrantyTop = sqlite
    .prepare(
      `SELECT i.name, COUNT(*) count FROM order_items i
         JOIN orders o ON o.id = i.order_id
        WHERE o.warranty_of IS NOT NULL AND date(o.created_at) BETWEEN ? AND ?
        GROUP BY i.name ORDER BY count DESC LIMIT 5`
    )
    .all(from, to) as { name: string; count: number }[];

  const ratings = one<{ count: number; avg: number }>(
    `SELECT COUNT(*) count, ROUND(COALESCE(AVG(score),0),1) avg FROM ratings
      WHERE score IS NOT NULL AND date(created_at) BETWEEN ? AND ?`,
    from,
    to
  );
  const debt = one<{ s: number }>(
    `SELECT COALESCE(SUM(d.due),0) s FROM order_due d JOIN orders o ON o.id = d.order_id
      WHERE o.status <> 'canceled' AND d.due > 0.5`
  ).s;
  const itemTotals = sqlite
    .prepare(
      `SELECT i.kind, COALESCE(SUM(i.qty * i.price),0) revenue, COALESCE(SUM(i.qty * i.cost),0) cost
         FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE o.status = 'closed' AND date(o.closed_at) BETWEEN ? AND ?
        GROUP BY i.kind`
    )
    .all(from, to) as { kind: string; revenue: number; cost: number }[];

  // Загрузка: записи по дню недели и часу + выручка по дню закрытия наряда.
  // SQLite считает воскресенье нулём — переставляем на понедельник.
  const weekdayBookings = sqlite
    .prepare(
      `SELECT CAST(strftime('%w', start_at) AS INTEGER) w, COUNT(*) c
         FROM bookings WHERE status <> 'canceled' AND date(start_at) BETWEEN ? AND ?
        GROUP BY w`
    )
    .all(from, to) as { w: number; c: number }[];
  const weekdayRevenue = sqlite
    .prepare(
      `SELECT CAST(strftime('%w', o.closed_at) AS INTEGER) w, COALESCE(SUM(d.total),0) s
         FROM orders o LEFT JOIN order_due d ON d.order_id = o.id
        WHERE o.status = 'closed' AND date(o.closed_at) BETWEEN ? AND ?
        GROUP BY w`
    )
    .all(from, to) as { w: number; s: number }[];
  const byWeekday = WEEKDAYS.map((label, day) => {
    const sqliteDay = (day + 1) % 7; // JS: 0 — понедельник; SQLite: 0 — воскресенье
    return {
      day,
      label,
      bookings: Number(weekdayBookings.find((r) => Number(r.w) === sqliteDay)?.c ?? 0),
      revenue: Number(weekdayRevenue.find((r) => Number(r.w) === sqliteDay)?.s ?? 0),
    };
  });
  const byHour = sqlite
    .prepare(
      `SELECT CAST(strftime('%H', start_at) AS INTEGER) h, COUNT(*) c
         FROM bookings WHERE status <> 'canceled' AND date(start_at) BETWEEN ? AND ?
        GROUP BY h ORDER BY h`
    )
    .all(from, to) as { h: number; c: number }[];
  const byHourRows = byHour.map((r) => ({ hour: Number(r.h), count: Number(r.c) }));
  const busiest = [...byWeekday].sort((x, y) => y.bookings - x.bookings)[0];
  const quietest = [...byWeekday].sort((x, y) => x.bookings - y.bookings)[0];
  const busiestHourRow = [...byHourRows].sort((x, y) => y.count - x.count)[0];

  // Долг по возрасту наряда: свежий обычно гасят, старый — уже риск.
  const debtRows = sqlite
    .prepare(
      `SELECT CASE
                WHEN julianday('now','localtime') - julianday(o.created_at) <= 7 THEN '0–7 дней'
                WHEN julianday('now','localtime') - julianday(o.created_at) <= 30 THEN '8–30 дней'
                WHEN julianday('now','localtime') - julianday(o.created_at) <= 60 THEN '31–60 дней'
                ELSE 'больше 60 дней'
              END bucket,
              COUNT(*) c, COALESCE(SUM(d.due),0) s
         FROM order_due d JOIN orders o ON o.id = d.order_id
        WHERE o.status <> 'canceled' AND d.due > 0.5
        GROUP BY bucket`
    )
    .all() as { bucket: string; c: number; s: number }[];
  const debtAging = ["0–7 дней", "8–30 дней", "31–60 дней", "больше 60 дней"].map((label) => {
    const row = debtRows.find((r) => r.bucket === label);
    return { label, amount: Number(row?.s ?? 0), count: Number(row?.c ?? 0) };
  });

  // Клиентская база: сколько не были 90/180/365+ дней — готовые сегменты для возврата.
  const recency = one<{
    active90: number;
    d91: number;
    d181: number;
    d365: number;
    never: number;
  }>(
    `SELECT
       SUM(CASE WHEN last_visit IS NOT NULL AND julianday('now','localtime') - julianday(last_visit) <= 90 THEN 1 ELSE 0 END) active90,
       SUM(CASE WHEN last_visit IS NOT NULL AND julianday('now','localtime') - julianday(last_visit) > 90
                 AND julianday('now','localtime') - julianday(last_visit) <= 180 THEN 1 ELSE 0 END) d91,
       SUM(CASE WHEN last_visit IS NOT NULL AND julianday('now','localtime') - julianday(last_visit) > 180
                 AND julianday('now','localtime') - julianday(last_visit) <= 365 THEN 1 ELSE 0 END) d181,
       SUM(CASE WHEN last_visit IS NOT NULL AND julianday('now','localtime') - julianday(last_visit) > 365 THEN 1 ELSE 0 END) d365,
       SUM(CASE WHEN last_visit IS NULL THEN 1 ELSE 0 END) never
     FROM (SELECT c.id,
             (SELECT MAX(date(COALESCE(o.closed_at, o.created_at))) FROM orders o
               WHERE o.client_id = c.id AND o.status <> 'canceled') last_visit
           FROM clients c)`
  );

  const topParts = sqlite
    .prepare(
      `SELECT i.name, COUNT(*) uses, COALESCE(SUM(i.qty * i.price),0) revenue
         FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE i.kind = 'part' AND date(o.created_at) BETWEEN ? AND ?
        GROUP BY i.name ORDER BY revenue DESC, uses DESC LIMIT 6`
    )
    .all(from, to) as { name: string; uses: number; revenue: number }[];
  const kindTotal = (kind: string) => {
    const row = itemTotals.find((r) => r.kind === kind);
    return { revenue: Number(row?.revenue ?? 0), cost: Number(row?.cost ?? 0) };
  };

  return {
    revenue: {
      total: Number(revenueTotal),
      count: Number(revenueCount),
      cash: byMethod("cash"),
      card: byMethod("card"),
      transfer: byMethod("transfer"),
    },
    orders: {
      created: Number(ordersCreated),
      closed: Number(closed.c),
      canceled: Number(ordersCanceled),
      avgCheck: closed.c ? Math.round(Number(closed.sum) / Number(closed.c)) : 0,
      avgHours: closed.hours == null ? null : Number(closed.hours),
    },
    clients: {
      newCount: Number(newClients),
      repeat: Number(repeat),
      repeatShare: clientTotal ? Math.round((Number(repeat) / clientTotal) * 100) : 0,
      ltv: clientTotal ? Math.round(Number(paidAll) / clientTotal) : 0,
    },
    bookings: {
      total: Number(bookingsTotal),
      converted: Number(bookingsConverted),
      conversion: bookingsTotal ? Math.round((Number(bookingsConverted) / Number(bookingsTotal)) * 100) : 0,
      bySource: bookingSources.map((s) => ({
        source: s.source,
        label: SOURCE_LABELS[s.source] ?? s.source,
        count: Number(s.count),
      })),
    },
    approvals: {
      declined: Number(declined.c),
      declinedSum: Number(declined.s),
      approved: Number(approved.c),
      approvedSum: Number(approved.s),
      undecided: Number(undecided),
      topDeclined,
    },
    masters,
    topWorks,
    topModels,
    topClients,
    warranty: {
      orders: Number(warrantyOrders),
      works: Number(warrantyWorks.c),
      cost: Number(warrantyWorks.cost),
      top: warrantyTop,
    },
    ratings: { count: Number(ratings.count), avg: Number(ratings.avg) },
    debt: Number(debt),
    parts: kindTotal("part"),
    works: kindTotal("service"),
    series: buildSeries(from, to),
    load: {
      byWeekday,
      byHour: byHourRows,
      busiestDay: busiest && busiest.bookings > 0 ? busiest.label : null,
      quietestDay: quietest ? quietest.label : null,
      busiestHour: busiestHourRow && busiestHourRow.count > 0 ? busiestHourRow.hour : null,
    },
    debtAging,
    clientBase: {
      active90: Number(recency?.active90 ?? 0),
      days91to180: Number(recency?.d91 ?? 0),
      days181to365: Number(recency?.d181 ?? 0),
      older365: Number(recency?.d365 ?? 0),
      never: Number(recency?.never ?? 0),
    },
    topParts: topParts.map((p) => ({
      name: p.name,
      uses: Number(p.uses),
      revenue: Number(p.revenue),
    })),
  };
}

/**
 * Прогноз месяца: факт поступлений делится на прошедшие дни и переносится
 * на весь месяц. Это арифметика по базе, а не догадка ИИ — цифры повторяемы.
 */
export function monthForecast(): MonthForecast {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const daysPassed = now.getDate();
  const daysLeft = Math.max(0, daysInMonth - daysPassed + 1);
  const month = `${y}-${String(m + 1).padStart(2, "0")}`;
  const earned = Number(
    one<{ s: number }>(
      "SELECT COALESCE(SUM(amount),0) s FROM payments WHERE strftime('%Y-%m', created_at) = ?",
      month
    ).s
  );
  const goal = Number(
    (sqlite.prepare("SELECT value FROM settings WHERE key = 'revenue_goal_month'").get() as
      | { value: string }
      | undefined)?.value ?? 0
  );
  const perDay = Math.round(earned / Math.max(1, daysPassed));
  const projected = Math.round(perDay * daysInMonth);
  const left = Math.max(0, goal - earned);
  return {
    month,
    earned,
    goal,
    daysInMonth,
    daysPassed,
    daysLeft,
    perDay,
    projected,
    planGap: Math.max(0, goal - projected),
    neededPerDay: goal > 0 && daysLeft > 0 ? Math.round(left / daysLeft) : 0,
  };
}

/** Часы работы из настроек: «09:00» → минуты от полуночи. */
function clockMinutes(value: string | undefined, fallback: number) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return fallback;
  return Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]));
}

/**
 * План-факт записи на неделю (пн–вс). Ёмкость — окна `slot_min` на каждом посту
 * в часы работы; занятость — длительность активных записей в этих же окнах.
 * Отменённые и неявившиеся окна не занимают, но видны отдельно.
 */
export function weekPlanFact(): WeekPlanFact {
  const s = readSettings(["work_start", "work_end", "slot_min", "posts"]);
  const startMin = clockMinutes(s.work_start, 9 * 60);
  const endMin = clockMinutes(s.work_end, 20 * 60);
  const slotMin = Math.min(60, Math.max(5, Number(s.slot_min) || 30));
  const postsList = (s.posts || "1,2")
    .split(/[,\s]+/)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 20);
  const posts = postsList.length ? new Set(postsList).size : 2;
  const windowsPerPost = Math.max(0, Math.floor((endMin - startMin) / slotMin));
  const perDay = windowsPerPost * posts;

  const monday = isoDate(startOfWeek(new Date()));
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
  const from = dates[0];
  const to = dates[dates.length - 1];
  const today = todayISO();

  const rows = sqlite
    .prepare(
      `SELECT substr(start_at, 1, 10) d, duration, status FROM bookings
        WHERE date(start_at) BETWEEN ? AND ?`
    )
    .all(from, to) as { d: string; duration: number; status: string }[];

  const activeStatuses = new Set(["new", "confirmed", "done"]);
  const byDay = new Map<
    string,
    { occupied: number; bookings: number; canceled: number; noShow: number }
  >();
  for (const r of rows) {
    const acc = byDay.get(r.d) ?? { occupied: 0, bookings: 0, canceled: 0, noShow: 0 };
    if (activeStatuses.has(r.status)) {
      // Запись на 90 минут при окне 30 минут занимает три окна.
      acc.occupied += Math.max(1, Math.ceil((Number(r.duration) || slotMin) / slotMin));
      acc.bookings += 1;
    } else if (r.status === "canceled") {
      acc.canceled += 1;
    } else if (r.status === "no_show") {
      acc.noShow += 1;
    }
    byDay.set(r.d, acc);
  }

  const days = dates.map((date, i) => {
    const acc = byDay.get(date) ?? { occupied: 0, bookings: 0, canceled: 0, noShow: 0 };
    const occupied = Math.min(perDay, acc.occupied);
    const underload = Math.max(0, perDay - occupied);
    const dd = date.slice(8, 10);
    const mm = date.slice(5, 7);
    return {
      date,
      label: `${WEEKDAYS[i]} ${dd}.${mm}`,
      isToday: date === today,
      capacity: perDay,
      occupied,
      loadPct: perDay ? Math.round((occupied / perDay) * 100) : 0,
      bookings: acc.bookings,
      canceled: acc.canceled,
      noShow: acc.noShow,
      underload,
      underloadHours: Math.round((underload * slotMin) / 60),
    };
  });

  const capacity = perDay * 7;
  const occupied = days.reduce((sum, d) => sum + d.occupied, 0);
  return {
    from,
    to,
    posts,
    slotMin,
    capacity,
    occupied,
    loadPct: capacity ? Math.round((occupied / capacity) * 100) : 0,
    bookings: days.reduce((sum, d) => sum + d.bookings, 0),
    canceled: days.reduce((sum, d) => sum + d.canceled, 0),
    noShow: days.reduce((sum, d) => sum + d.noShow, 0),
    underload: Math.max(0, capacity - occupied),
    days,
  };
}

/** Уже записанные визиты: сколько их и на какую сумму по прайсу. */
export function upcomingLoad(): Upcoming {
  const row = one<{
    tomorrowCount: number;
    tomorrowValue: number;
    weekCount: number;
    weekValue: number;
  }>(
    `SELECT
       SUM(CASE WHEN date(b.start_at) = date('now','localtime','+1 day') THEN 1 ELSE 0 END) tomorrowCount,
       COALESCE(SUM(CASE WHEN date(b.start_at) = date('now','localtime','+1 day')
                         THEN COALESCE(s.price,0) ELSE 0 END),0) tomorrowValue,
       COUNT(*) weekCount,
       COALESCE(SUM(COALESCE(s.price,0)),0) weekValue
     FROM bookings b LEFT JOIN services s ON s.id = b.service_id
     WHERE b.status <> 'canceled'
       AND date(b.start_at) BETWEEN date('now','localtime','+1 day') AND date('now','localtime','+7 day')`
  );
  return {
    tomorrowCount: Number(row?.tomorrowCount ?? 0),
    tomorrowValue: Number(row?.tomorrowValue ?? 0),
    weekCount: Number(row?.weekCount ?? 0),
    weekValue: Number(row?.weekValue ?? 0),
  };
}


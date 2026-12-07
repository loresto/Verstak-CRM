import "server-only";
import { sqlite } from "@/lib/db";
import { BROADCAST_KINDS, type BroadcastKind } from "@/lib/constants";
import type {
  BookingRow,
  ClientRow,
  MasterRow,
  OrderFull,
  OrderItemRow,
  OrderRow,
  VehicleRow,
} from "@/lib/types";

const ORDER_FIELDS = `
  o.id, o.number, o.status, o.complaint, o.note, o.mileage, o.discount, o.discount_pct, o.paid,
  o.payment, o.created_at, o.started_at, o.closed_at, o.client_id, o.vehicle_id, o.master_id, o.parts_eta,
  o.warranty_of, o.pay_claimed_at,
  (SELECT w.number FROM orders w WHERE w.id = o.warranty_of) AS warranty_number,
  c.name AS client_name, c.phone AS client_phone,
  v.plate, v.make, v.model,
  u.name AS master_name, u.color AS master_color,
  COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) AS subtotal,
  COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) - o.discount AS total,
  (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS items_count,
  (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.done = 1) AS done_count,
  (SELECT COUNT(*) FROM documents d WHERE d.order_id = o.id) AS docs_count
`;

export function listOrders(opts: {
  q?: string;
  status?: string;
  masterId?: number;
  noMaster?: boolean;
  clientId?: number;
  /** Только с непогашенным остатком. */
  unpaid?: boolean;
  /** Только полностью оплаченные. */
  paid?: boolean;
  /** Период по дате создания наряда, YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** Поиск по названию работы или запчасти в наряде. */
  item?: string;
  /** Ожидают запчасть: статус «ожидание» или указан срок поставки. */
  waitingParts?: boolean;
  /** Без единого документа (акт, счёт и т.д.). */
  noDocs?: boolean;
  limit?: number;
} = {}): OrderRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.status && opts.status !== "all") {
    if (opts.status === "active") where.push("o.status IN ('new','in_progress','waiting','ready')");
    else {
      where.push("o.status = ?");
      args.push(opts.status);
    }
  }
  if (opts.masterId) {
    where.push("o.master_id = ?");
    args.push(opts.masterId);
  }
  if (opts.noMaster) where.push("o.master_id IS NULL");
  if (opts.clientId) {
    where.push("o.client_id = ?");
    args.push(opts.clientId);
  }
  // Итог и долг считает вьюха order_due — в orders отдельных колонок total/paid нет.
  if (opts.unpaid) where.push("EXISTS (SELECT 1 FROM order_due d WHERE d.order_id = o.id AND d.due > 0)");
  if (opts.paid)
    where.push(
      "EXISTS (SELECT 1 FROM order_due d WHERE d.order_id = o.id AND d.total > 0) AND NOT EXISTS (SELECT 1 FROM order_due d WHERE d.order_id = o.id AND d.due > 0)"
    );
  if (opts.from) {
    where.push("date(o.created_at) >= date(?)");
    args.push(opts.from);
  }
  if (opts.to) {
    where.push("date(o.created_at) <= date(?)");
    args.push(opts.to);
  }
  if (opts.waitingParts) {
    where.push("(o.status = 'waiting' OR (o.parts_eta IS NOT NULL AND TRIM(o.parts_eta) <> ''))");
  }
  if (opts.noDocs) where.push("NOT EXISTS (SELECT 1 FROM documents d WHERE d.order_id = o.id)");
  if (opts.item?.trim()) {
    const like = `%${opts.item.trim()}%`;
    where.push("EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.name LIKE ?)");
    args.push(like);
  }
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim()}%`;
    where.push(
      "(o.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR v.plate LIKE ? OR v.make LIKE ? OR v.vin LIKE ?)"
    );
    args.push(like, like, like, like, like, like);
  }
  const sql = `SELECT ${ORDER_FIELDS}
    FROM orders o
    LEFT JOIN clients c ON c.id = o.client_id
    LEFT JOIN vehicles v ON v.id = o.vehicle_id
    LEFT JOIN users u ON u.id = o.master_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT ?`;
  args.push(opts.limit ?? 200);
  return sqlite.prepare(sql).all(...(args as never[])) as OrderRow[];
}

export function getOrder(id: number): OrderFull | null {
  const row = sqlite
    .prepare(
      `SELECT ${ORDER_FIELDS}
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE o.id = ?`
    )
    .get(id) as OrderRow | undefined;
  if (!row) return null;
  const items = sqlite
    .prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY sort, id")
    .all(id) as OrderItemRow[];
  return { ...row, items };
}

export function nextOrderNumber(): string {
  const year = new Date().getFullYear();
  // Считаем максимум по числу, а не по последней строке: удалённый наряд
  // не должен отдавать уже занятый номер.
  const last = sqlite
    .prepare("SELECT COALESCE(MAX(CAST(substr(number, 6) AS INTEGER)), 0) AS seq FROM orders WHERE number LIKE ?")
    .get(`${year}-%`) as { seq: number };
  return `${year}-${String(Number(last.seq) + 1).padStart(4, "0")}`;
}

export function listBookings(from: string, to: string, masterId?: number, post?: number): BookingRow[] {
  const args: unknown[] = [from, to];
  let extra = "";
  if (masterId) {
    extra += " AND b.master_id = ?";
    args.push(masterId);
  }
  if (post) {
    extra += " AND b.post = ?";
    args.push(post);
  }
  const rows = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.post, b.status, b.comment, b.source,
              b.client_id, b.vehicle_id, b.master_id, b.service_id,
              c.name AS client_name, c.phone AS client_phone,
              v.plate, v.make, v.model,
              s.name AS service_name, s.price AS service_price,
              u.name AS master_name, u.color AS master_color
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE b.start_at >= ? AND b.start_at < ? AND b.status NOT IN ('canceled')${extra}
       ORDER BY b.start_at`
    )
    .all(...(args as never[])) as BookingRow[];

  return withBookingWorks(rows);
}

/** Подмешивает работы из наряда, созданного по записи — для карточки на календаре. */
function withBookingWorks(rows: BookingRow[]): BookingRow[] {
  if (rows.length === 0) return rows;
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  const ordersByBooking = sqlite
    .prepare(
      `SELECT id, booking_id, number FROM orders
       WHERE booking_id IN (${marks}) AND status != 'canceled' ORDER BY id DESC`
    )
    .all(...(ids as never[])) as { id: number; booking_id: number; number: string }[];

  const byBooking = new Map<number, { id: number; number: string }>();
  for (const o of ordersByBooking) {
    if (!byBooking.has(o.booking_id)) byBooking.set(o.booking_id, { id: o.id, number: o.number });
  }

  const works = sqlite
    .prepare(
      `SELECT o.id AS order_id, o.booking_id, i.name, i.qty, i.done, i.kind
       FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.booking_id IN (${marks}) AND o.status != 'canceled'
       ORDER BY o.id DESC, i.sort, i.id`
    )
    .all(...(ids as never[])) as {
    order_id: number;
    booking_id: number;
    name: string;
    qty: number;
    done: number;
    kind: string;
  }[];

  const worksByBooking = new Map<number, { name: string; qty: number; done: number; kind: string }[]>();
  for (const w of works) {
    const order = byBooking.get(w.booking_id);
    if (!order || order.id !== w.order_id) continue;
    const list = worksByBooking.get(w.booking_id) ?? [];
    list.push({ name: w.name, qty: w.qty, done: w.done, kind: w.kind });
    worksByBooking.set(w.booking_id, list);
  }

  return rows.map((r) => {
    const order = byBooking.get(r.id);
    return {
      ...r,
      order_id: order?.id ?? null,
      order_number: order?.number ?? null,
      works: worksByBooking.get(r.id) ?? [],
    };
  });
}

export function listClients(
  q?: string,
  opts: {
    favorites?: boolean;
    /** Только клиенты с непогашенным долгом по нарядам. */
    debt?: boolean;
    /** Не приезжали столько дней (или не было визитов вовсе). */
    staleDays?: number;
    kind?: "person" | "company";
    /** Фильтр по тегу: такси, корпоративный и т.п. */
    tag?: string;
    sort?: "name" | "visit" | "paid" | "orders";
  } = {}
): ClientRow[] {
  const like = `%${(q || "").trim()}%`;
  const where: string[] = ["(? = 0 OR c.favorite = 1)", "(? = '' OR c.kind = ?)"];
  const args: unknown[] = [opts.favorites ? 1 : 0, opts.kind || "", opts.kind || ""];
  where.push(
    "(? = '%%' OR c.name LIKE ? OR c.phone LIKE ? OR c.tags LIKE ? OR\n           EXISTS (SELECT 1 FROM vehicles v WHERE v.client_id = c.id AND (v.plate LIKE ? OR v.vin LIKE ?)))"
  );
  args.push(like, like, like, like, like, like);
  if (opts.tag) {
    where.push("c.tags LIKE ?");
    args.push(`%${opts.tag}%`);
  }
  if (opts.debt) {
    where.push(
      "EXISTS (SELECT 1 FROM order_due d JOIN orders o ON o.id = d.order_id WHERE o.client_id = c.id AND d.due > 0)"
    );
  }
  if (opts.staleDays) {
    // Считаем по дате последнего наряда: «не были N дней» — повод позвонить и напомнить о ТО.
    const modifier = `-${Math.max(1, Math.round(opts.staleDays))} days`;
    where.push(
      "NOT EXISTS (SELECT 1 FROM orders o WHERE o.client_id = c.id AND date(o.created_at) >= date('now','localtime', ?))"
    );
    args.push(modifier);
  }
  const orderBy =
    opts.sort === "visit"
      ? "last_visit IS NULL, last_visit DESC, c.name"
      : opts.sort === "paid"
        ? "total_paid DESC, c.name"
        : opts.sort === "orders"
          ? "orders_count DESC, c.name"
          : "c.favorite DESC, c.name";
  return sqlite
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM vehicles v WHERE v.client_id = c.id) AS cars_count,
        (SELECT group_concat(v.plate, ' · ') FROM vehicles v WHERE v.client_id = c.id) AS cars,
        (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id) AS orders_count,
        (SELECT MAX(o.created_at) FROM orders o WHERE o.client_id = c.id) AS last_visit,
        (SELECT COALESCE(SUM(o.paid),0) FROM orders o WHERE o.client_id = c.id) AS total_paid,
        (SELECT COALESCE(SUM(d.due),0) FROM order_due d JOIN orders o ON o.id = d.order_id WHERE o.client_id = c.id) AS debt
       FROM clients c
       WHERE ${where.join(" AND ")}
       ORDER BY ${orderBy}`
    )
    .all(...(args as never[])) as ClientRow[];
}

export type AbsenceRow = {
  id: number;
  user_id: number;
  user_name: string;
  date_from: string;
  date_to: string;
  kind: "vacation" | "sick" | "off";
  note: string | null;
  created_at: string;
};

/** Отсутствия мастеров: будущие и текущие, сначала ближайшие. */
export function staffAbsences(limit = 100): AbsenceRow[] {
  return sqlite
    .prepare(
      `SELECT a.*, u.name AS user_name FROM staff_absences a
         JOIN users u ON u.id = a.user_id
        WHERE a.date_to >= date('now','localtime','-30 days')
        ORDER BY a.date_from, u.name LIMIT ?`
    )
    .all(limit) as AbsenceRow[];
}

/** Кого нет в указанный день — для записи и подбора мастера. */
export function mastersAbsentOn(dateIso: string): number[] {
  const rows = sqlite
    .prepare("SELECT user_id FROM staff_absences WHERE date_from <= ? AND date_to >= ?")
    .all(dateIso, dateIso) as { user_id: number }[];
  return rows.map((r) => r.user_id);
}

/**
 * Что обычно делают на такой машине: работы из прошлых нарядов по модели,
 * если по ней нет истории — по марке. Средняя цена и число случаев.
 */
export function historyWorks(
  make: string | null,
  model: string | null,
  limit = 6
): { name: string; price: number; uses: number }[] {
  const byModel = model?.trim() || "";
  const byMake = make?.trim() || "";
  if (!byModel && !byMake) return [];
  return sqlite
    .prepare(
      `SELECT i.name, ROUND(AVG(i.price)) AS price, COUNT(*) AS uses
         FROM order_items i
         JOIN orders o ON o.id = i.order_id
         JOIN vehicles v ON v.id = o.vehicle_id
        WHERE i.kind = 'service'
          AND ((? <> '' AND v.model LIKE ?) OR (? <> '' AND v.make LIKE ?))
        GROUP BY i.name
        ORDER BY uses DESC, price DESC LIMIT ?`
    )
    .all(byModel, `%${byModel}%`, byMake, `%${byMake}%`, limit) as {
    name: string;
    price: number;
    uses: number;
  }[];
}

/** Теги клиентов с количеством — для строки фильтров. */
export function clientTags(): { tag: string; count: number }[] {
  const rows = sqlite
    .prepare("SELECT tags FROM clients WHERE tags IS NOT NULL AND TRIM(tags) <> ''")
    .all() as { tags: string }[];
  const counts = new Map<string, number>();
  for (const r of rows) {
    for (const raw of r.tags.split(",")) {
      const tag = raw.trim();
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "ru"));
}

/** Сохранённые выборки для раздела (`/clients`, `/orders`). */
export function savedViews(prefix: string): { id: number; name: string; href: string; created_by: number | null }[] {
  return sqlite
    .prepare("SELECT id, name, href, created_by FROM saved_views WHERE href LIKE ? ORDER BY id DESC")
    .all(`${prefix}%`) as { id: number; name: string; href: string; created_by: number | null }[];
}

/** Сколько из выбранных клиентов привязаны к MAX — для адресной рассылки. */
export function clientsWithMax(ids: number[]): number {
  if (!ids.length) return 0;
  const mark = ids.map(() => "?").join(",");
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) AS c FROM clients c JOIN bot_links b ON b.phone = c.phone WHERE c.id IN (${mark})`
    )
    .get(...(ids as never[])) as { c: number };
  return row.c;
}

/** Получатели адресной рассылки — только выбранные клиенты с привязкой к MAX. */
export function broadcastRecipientsByIds(ids: number[]): BroadcastRecipient[] {
  if (!ids.length) return [];
  const mark = ids.map(() => "?").join(",");
  const carExpr = `trim(coalesce(v.plate,'') || ' ' || trim(coalesce(v.make,'') || ' ' || coalesce(v.model,'')))`;
  return sqlite
    .prepare(
      `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
              o.id AS order_id, o.number AS order_number, v.plate, ${carExpr} AS car,
              COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) - o.discount AS total,
              o.status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         LEFT JOIN orders o ON o.id = (
           SELECT o2.id FROM orders o2 WHERE o2.client_id = c.id ORDER BY o2.id DESC LIMIT 1
         )
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
        WHERE c.id IN (${mark})
        ORDER BY c.name`
    )
    .all(...(ids as never[])) as BroadcastRecipient[];
}

/** Счётчики для вкладок-фильтров: сколько клиентов с долгом, без визитов и компаний. */
export function clientFilterCounts(): { debt: number; stale: number; company: number } {
  return sqlite
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM clients c
          WHERE EXISTS (SELECT 1 FROM order_due d JOIN orders o ON o.id = d.order_id
            WHERE o.client_id = c.id AND d.due > 0)) AS debt,
        (SELECT COUNT(*) FROM clients c
          WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.client_id = c.id
            AND date(o.created_at) >= date('now','localtime','-90 days'))) AS stale,
        (SELECT COUNT(*) FROM clients WHERE kind = 'company') AS company`
    )
    .get() as { debt: number; stale: number; company: number };
}

export function getClient(id: number): ClientRow | null {
  const row = sqlite
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM vehicles v WHERE v.client_id = c.id) AS cars_count,
        (SELECT group_concat(v.plate, ' · ') FROM vehicles v WHERE v.client_id = c.id) AS cars,
        (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id) AS orders_count,
        (SELECT MAX(o.created_at) FROM orders o WHERE o.client_id = c.id) AS last_visit,
        (SELECT COALESCE(SUM(o.paid),0) FROM orders o WHERE o.client_id = c.id) AS total_paid,
        (SELECT COALESCE(SUM(d.due),0) FROM order_due d JOIN orders o ON o.id = d.order_id WHERE o.client_id = c.id) AS debt
       FROM clients c WHERE c.id = ?`
    )
    .get(id) as ClientRow | undefined;
  return row ?? null;
}

export function clientVehicles(clientId: number): VehicleRow[] {
  return sqlite
    .prepare("SELECT * FROM vehicles WHERE client_id = ? ORDER BY id")
    .all(clientId) as VehicleRow[];
}

export function listVehicles(q?: string): VehicleRow[] {
  const like = `%${(q || "").trim()}%`;
  return sqlite
    .prepare(
      `SELECT v.* FROM vehicles v
       LEFT JOIN clients c ON c.id = v.client_id
       WHERE ? = '%%' OR v.plate LIKE ? OR v.make LIKE ? OR v.model LIKE ? OR c.name LIKE ?
       ORDER BY v.plate`
    )
    .all(like, like, like, like, like) as VehicleRow[];
}

export function listMasters(): MasterRow[] {
  return sqlite
    .prepare(
      `SELECT u.id, u.name, u.role, u.phone, u.color, u.active, u.login,
        (SELECT COUNT(*) FROM orders o WHERE o.master_id = u.id AND o.status IN ('new','in_progress','waiting','ready')) AS active_orders,
        (SELECT COUNT(*) FROM orders o WHERE o.master_id = u.id AND o.status = 'closed'
           AND o.closed_at >= date('now','localtime','start of month')) AS closed_month,
        (SELECT COALESCE(SUM(o.paid),0) FROM orders o WHERE o.master_id = u.id AND o.status = 'closed'
           AND o.closed_at >= date('now','localtime','start of month')) AS revenue_month
       FROM users u WHERE u.active = 1 AND u.role = 'master' ORDER BY u.name`
    )
    .all() as MasterRow[];
}

export type Dashboard = {
  today: string;
  revenueToday: number;
  revenueMonth: number;
  activeOrders: number;
  bookingsToday: number;
  newClientsMonth: number;
  debt: number;
  week: { day: string; total: number }[];
  bookings: BookingRow[];
  recent: OrderRow[];
  masters: MasterRow[];
};

export function dashboard(): Dashboard {
  const one = <T,>(sql: string, ...args: unknown[]) =>
    sqlite.prepare(sql).get(...(args as never[])) as T;

  // Выручка — фактические поступления, как в кассе и итоге смены.
  const revenueToday = one<{ v: number }>(
    "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(created_at) = date('now','localtime')"
  ).v;
  const revenueMonth = one<{ v: number }>(
    "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(created_at) >= date('now','localtime','start of month')"
  ).v;
  const activeOrders = one<{ v: number }>(
    "SELECT COUNT(*) v FROM orders WHERE status IN ('new','in_progress','waiting','ready')"
  ).v;
  const bookingsToday = one<{ v: number }>(
    "SELECT COUNT(*) v FROM bookings WHERE date(start_at) = date('now','localtime') AND status NOT IN ('canceled')"
  ).v;
  const newClientsMonth = one<{ v: number }>(
    "SELECT COUNT(*) v FROM clients WHERE date(created_at) >= date('now','localtime','start of month')"
  ).v;
  const debt = one<{ v: number }>(
    `SELECT COALESCE(SUM(COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid),0) v
     FROM orders o WHERE o.status NOT IN ('canceled')`
  ).v;

  const week: { day: string; total: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const row = one<{ day: string; total: number }>(
      `SELECT date('now','localtime','-${i} day') AS day,
        COALESCE((SELECT SUM(amount) FROM payments WHERE date(created_at) = date('now','localtime','-${i} day')),0) AS total`
    );
    week.push(row);
  }

  const bookings = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.post, b.status, b.comment, b.source,
              b.client_id, b.vehicle_id, b.master_id, b.service_id,
              c.name AS client_name, c.phone AS client_phone,
              v.plate, v.make, v.model, s.name AS service_name, s.price AS service_price,
              u.name AS master_name, u.color AS master_color
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE date(b.start_at) = date('now','localtime') AND b.status NOT IN ('canceled')
       ORDER BY b.start_at`
    )
    .all() as BookingRow[];

  return {
    today: new Date().toISOString(),
    revenueToday,
    revenueMonth,
    activeOrders,
    bookingsToday,
    newClientsMonth,
    debt,
    week,
    bookings,
    recent: listOrders({ limit: 6 }),
    masters: listMasters(),
  };
}

export type DocRow = {
  id: number;
  kind: string;
  order_id: number | null;
  number: string;
  total: number;
  created_at: string;
  client_name: string | null;
  order_number: string | null;
  plate: string | null;
};

export function listDocuments(q?: string, itemKind?: "service" | "part"): DocRow[] {
  const like = `%${(q || "").trim()}%`;
  let where = "? = '%%' OR d.number LIKE ? OR c.name LIKE ? OR o.number LIKE ?";
  const args: unknown[] = [like, like, like, like];
  if (itemKind) {
    where += ` AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind = ?)`;
    args.push(itemKind);
  }
  return sqlite
    .prepare(
      `SELECT d.id, d.kind, d.order_id, d.number, d.total, d.created_at,
          c.name AS client_name, o.number AS order_number, v.plate
       FROM documents d
       LEFT JOIN orders o ON o.id = d.order_id
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE ${where}
       ORDER BY d.created_at DESC, d.id DESC`
    )
    .all(...(args as never[])) as DocRow[];
}

export function searchClientsLite(q: string) {
  const like = `%${q.trim()}%`;
  return sqlite
    .prepare(
      `SELECT c.id, c.name, c.phone, v.id AS vehicle_id, v.plate, v.make, v.model
       FROM clients c LEFT JOIN vehicles v ON v.client_id = c.id
       WHERE c.name LIKE ? OR c.phone LIKE ? OR v.plate LIKE ?
       ORDER BY c.name LIMIT 12`
    )
    .all(like, like, like) as {
    id: number;
    name: string;
    phone: string;
    vehicle_id: number | null;
    plate: string | null;
    make: string | null;
    model: string | null;
  }[];
}

export type ClientOption = {
  id: number;
  name: string;
  phone: string;
  discount_pct: number;
  cars: { id: number; plate: string; make: string | null; model: string | null }[];
};

/** Клиенты с автомобилями — для выпадающих списков в записях и нарядах. */
export function listClientOptions(): ClientOption[] {
  const rows = sqlite
    .prepare(
      `SELECT c.id, c.name, c.phone, c.discount_pct, v.id AS car_id, v.plate, v.make, v.model
       FROM clients c LEFT JOIN vehicles v ON v.client_id = c.id
       ORDER BY c.name, v.id`
    )
    .all() as {
    id: number;
    name: string;
    phone: string;
    discount_pct: number;
    car_id: number | null;
    plate: string | null;
    make: string | null;
    model: string | null;
  }[];
  const map = new Map<number, ClientOption>();
  for (const r of rows) {
    let c = map.get(r.id);
    if (!c) {
      c = { id: r.id, name: r.name, phone: r.phone, discount_pct: r.discount_pct || 0, cars: [] };
      map.set(r.id, c);
    }
    if (r.car_id) c.cars.push({ id: r.car_id, plate: r.plate || "", make: r.make, model: r.model });
  }
  return [...map.values()];
}

export function listServices(activeOnly = false) {
  const sql = activeOnly
    ? "SELECT * FROM services WHERE active = 1 ORDER BY category, subcategory, name"
    : "SELECT * FROM services ORDER BY category, subcategory, name";
  return sqlite.prepare(sql).all() as {
    id: number;
    name: string;
    category: string;
    subcategory: string;
    price: number;
    duration: number;
    active: number;
  }[];
}

export function listParts(activeOnly = false) {
  const sql = activeOnly
    ? "SELECT * FROM parts WHERE active = 1 ORDER BY name"
    : "SELECT * FROM parts ORDER BY name";
  return sqlite.prepare(sql).all() as {
    id: number;
    name: string;
    sku: string | null;
    price: number;
    cost: number;
    stock: number;
    min_qty: number;
    supplier: string | null;
    ordered_at: string | null;
    active: number;
  }[];
}

export function clientBookings(clientId: number): BookingRow[] {
  return sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.post, b.status, b.comment, b.source,
              b.client_id, b.vehicle_id, b.master_id, b.service_id,
              c.name AS client_name, c.phone AS client_phone,
              v.plate, v.make, v.model, s.name AS service_name, s.price AS service_price,
              u.name AS master_name, u.color AS master_color
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE b.client_id = ? ORDER BY b.start_at DESC LIMIT 20`
    )
    .all(clientId) as BookingRow[];
}

export type AuditRow = {
  id: number;
  action: string;
  entity: string | null;
  entity_id: number | null;
  meta: string | null;
  created_at: string;
  user_name: string | null;
};

/** Журнал действий с фильтрами: кто, что, по какой сущности и за какой период. */
export function auditFeed(opts: {
  userId?: number;
  entity?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
} = {}): AuditRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.userId) {
    where.push("a.user_id = ?");
    args.push(opts.userId);
  }
  if (opts.entity) {
    where.push("a.entity = ?");
    args.push(opts.entity);
  }
  if (opts.action) {
    where.push("a.action LIKE ?");
    args.push(`${opts.action}%`);
  }
  if (opts.from) {
    where.push("date(a.created_at) >= date(?)");
    args.push(opts.from);
  }
  if (opts.to) {
    where.push("date(a.created_at) <= date(?)");
    args.push(opts.to);
  }
  const sql = `SELECT a.*, u.name AS user_name FROM audit_log a
    LEFT JOIN users u ON u.id = a.user_id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY a.id DESC LIMIT ?`;
  args.push(Math.min(Math.max(opts.limit ?? 200, 1), 500));
  return sqlite.prepare(sql).all(...(args as never[])) as AuditRow[];
}

export function auditUsers() {
  return sqlite
    .prepare(
      `SELECT DISTINCT u.id, u.name FROM audit_log a JOIN users u ON u.id = a.user_id ORDER BY u.name`
    )
    .all() as { id: number; name: string }[];
}

export function auditTail(limit = 30): AuditRow[] {
  return sqlite
    .prepare(
      `SELECT a.*, u.name AS user_name FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?`
    )
    .all(limit) as AuditRow[];
}

/* ───────────────────────── Рассылки ───────────────────────── */

export { BROADCAST_KINDS };
export type { BroadcastKind };

export type BroadcastRecipient = {
  client_id: number;
  client_name: string;
  phone: string;
  max_user_id: string;
  order_id: number | null;
  order_number: string | null;
  plate: string | null;
  car: string | null;
  total: number | null;
  status: string | null;
};

/** Получатели рассылки: только клиенты с привязкой к MAX-боту. */
export function broadcastRecipients(kind: BroadcastKind): BroadcastRecipient[] {
  const carExpr = `trim(coalesce(v.plate,'') || ' ' || trim(coalesce(v.make,'') || ' ' || coalesce(v.model,'')))`;
  const orderCols = `o.id AS order_id, o.number AS order_number, v.plate AS plate, ${carExpr} AS car,
    COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) - o.discount AS total,
    o.status AS status`;

  if (kind === "ready" || kind === "active") {
    const statuses = kind === "ready" ? "('ready')" : "('new','in_progress','waiting','ready')";
    const rows = sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id, ${orderCols}
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         JOIN orders o ON o.client_id = c.id AND o.status IN ${statuses}
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
         ORDER BY c.id, o.id DESC`
      )
      .all() as BroadcastRecipient[];
    // Один клиент — одно сообщение: берём самый свежий наряд.
    const seen = new Set<number>();
    return rows.filter((r) => (seen.has(r.client_id) ? false : (seen.add(r.client_id), true)));
  }

  if (kind === "tires") {
    return sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
                NULL AS order_id, NULL AS order_number, NULL AS plate, NULL AS car, NULL AS total, NULL AS status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         WHERE EXISTS (
           SELECT 1 FROM orders o
           JOIN order_items i ON i.order_id = o.id
           JOIN services s ON s.id = i.ref_id
           WHERE o.client_id = c.id AND i.kind = 'service' AND s.category = 'Шиномонтаж'
         )
         ORDER BY c.name`
      )
      .all() as BroadcastRecipient[];
  }

  if (kind === "one_visit") {
    return sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
                NULL AS order_id, NULL AS order_number, NULL AS plate, NULL AS car, NULL AS total, NULL AS status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         WHERE (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id AND o.status <> 'canceled') = 1
         ORDER BY c.name`
      )
      .all() as BroadcastRecipient[];
  }

  if (kind === "vip") {
    return sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
                NULL AS order_id, NULL AS order_number, NULL AS plate, NULL AS car, NULL AS total, NULL AS status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         WHERE (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.client_id = c.id) >= 30000
         ORDER BY (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.client_id = c.id) DESC`
      )
      .all() as BroadcastRecipient[];
  }

  if (kind === "debt") {
    return sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
                (SELECT o2.id FROM orders o2 WHERE o2.client_id = c.id AND o2.status <> 'canceled'
                  ORDER BY o2.id DESC LIMIT 1) AS order_id,
                (SELECT o2.number FROM orders o2 WHERE o2.client_id = c.id AND o2.status <> 'canceled'
                  ORDER BY o2.id DESC LIMIT 1) AS order_number,
                NULL AS plate, NULL AS car,
                (SELECT COALESCE(SUM(d.due),0) FROM order_due d JOIN orders o2 ON o2.id = d.order_id
                  WHERE o2.client_id = c.id AND o2.status <> 'canceled') AS total,
                NULL AS status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         WHERE EXISTS (
           SELECT 1 FROM order_due d JOIN orders o2 ON o2.id = d.order_id
           WHERE o2.client_id = c.id AND o2.status <> 'canceled' AND d.due > 0
         )
         ORDER BY total DESC`
      )
      .all() as BroadcastRecipient[];
  }

  if (kind === "inactive") {
    return sqlite
      .prepare(
        `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
                NULL AS order_id, NULL AS order_number, NULL AS plate, NULL AS car, NULL AS total, NULL AS status
         FROM clients c
         JOIN bot_links b ON b.phone = c.phone
         WHERE EXISTS (SELECT 1 FROM orders o WHERE o.client_id = c.id)
           AND NOT EXISTS (
             SELECT 1 FROM orders o WHERE o.client_id = c.id
               AND date(COALESCE(o.closed_at, o.created_at)) >= date('now','localtime','-180 day')
           )
         ORDER BY c.name`
      )
      .all() as BroadcastRecipient[];
  }

  return sqlite
    .prepare(
      `SELECT c.id AS client_id, c.name AS client_name, c.phone, b.max_user_id,
              NULL AS order_id, NULL AS order_number, NULL AS plate, NULL AS car, NULL AS total, NULL AS status
       FROM clients c JOIN bot_links b ON b.phone = c.phone ORDER BY c.name`
    )
    .all() as BroadcastRecipient[];
}

/** Сколько всего клиентов реально доступно в MAX (без пересечений аудиторий). */
export function broadcastReach(): number {
  return (
    sqlite
      .prepare("SELECT COUNT(*) AS c FROM clients c JOIN bot_links b ON b.phone = c.phone")
      .get() as { c: number }
  ).c;
}

export function broadcastCounts(): Record<BroadcastKind, number> {
  const out = {} as Record<BroadcastKind, number>;
  for (const k of BROADCAST_KINDS) out[k.value] = broadcastRecipients(k.value).length;
  return out;
}

export type RatingEntry = {
  id: number;
  score: number;
  answered_at: string | null;
  client_id: number | null;
  client_name: string | null;
  order_id: number | null;
  order_number: string | null;
  master_name: string | null;
};

/** Последние оценки клиентов: низкий балл — это звонок, а не только статистика. */
export function recentRatings(limit = 8): RatingEntry[] {
  return sqlite
    .prepare(
      `SELECT r.id, r.score, r.answered_at, r.client_id, c.name AS client_name,
              r.order_id, o.number AS order_number, u.name AS master_name
       FROM ratings r
       LEFT JOIN clients c ON c.id = r.client_id
       LEFT JOIN orders o ON o.id = r.order_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE r.score IS NOT NULL
       ORDER BY r.id DESC
       LIMIT ?`
    )
    .all(Math.min(50, Math.max(1, limit))) as RatingEntry[];
}

export function broadcastHistory(limit = 20) {
  return sqlite
    .prepare(
      `SELECT b.*, u.name AS user_name FROM broadcasts b
       LEFT JOIN users u ON u.id = b.created_by ORDER BY b.id DESC LIMIT ?`
    )
    .all(limit) as {
    id: number;
    kind: string;
    template: string | null;
    text: string;
    total: number;
    sent: number;
    failed: number;
    created_at: string;
    user_name: string | null;
  }[];
}

/** Машины в работе — для отправки клиенту статуса его автомобиля. */
export function carsInWork() {
  return sqlite
    .prepare(
      `SELECT o.id AS order_id, o.number, o.status,
              c.id AS client_id, c.name AS client_name, c.phone,
              b.max_user_id,
              v.plate, trim(coalesce(v.make,'') || ' ' || coalesce(v.model,'')) AS car,
              COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0) - o.discount AS total
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       LEFT JOIN bot_links b ON b.phone = c.phone
       WHERE o.status IN ('new','in_progress','waiting','ready')
       ORDER BY CASE o.status WHEN 'ready' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'waiting' THEN 2 ELSE 3 END, o.id DESC
       LIMIT 40`
    )
    .all() as {
    order_id: number;
    number: string;
    status: string;
    client_id: number | null;
    client_name: string | null;
    phone: string | null;
    max_user_id: string | null;
    plate: string | null;
    car: string | null;
    total: number;
  }[];
}

/* ───────────────────────── Прибыль ───────────────────────── */

export type ProfitOrder = {
  id: number;
  number: string;
  client_name: string | null;
  master_name: string | null;
  status: string;
  created_at: string;
  closed_at: string | null;
  gross: number;
  discount: number;
  cost: number;
  salary: number;
  profit: number;
};

const PROFIT_SALARY = `COALESCE((SELECT SUM(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0)
  FROM order_items i WHERE i.order_id = o.id AND i.done = 1 AND i.kind = 'service'), 0)`;

const PROFIT_COST = `COALESCE((SELECT SUM(i.qty * i.cost) FROM order_items i WHERE i.order_id = o.id), 0)`;

const PROFIT_GROSS = `COALESCE((SELECT SUM(i.qty * i.price) FROM order_items i WHERE i.order_id = o.id), 0)`;

const PROFIT_WHERE = `o.status <> 'canceled'
  AND strftime('%Y-%m', COALESCE(o.closed_at, o.created_at)) = ?`;

export function profitOrders(month: string): ProfitOrder[] {
  return sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, o.created_at, o.closed_at,
              c.name AS client_name, u.name AS master_name,
              ${PROFIT_GROSS} AS gross, o.discount AS discount, ${PROFIT_COST} AS cost, ${PROFIT_SALARY} AS salary
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE ${PROFIT_WHERE}
       ORDER BY o.id DESC`
    )
    .all(month)
    .map((r) => {
      const row = r as Omit<ProfitOrder, "profit">;
      return { ...row, profit: row.gross - row.discount - row.cost - row.salary };
    });
}

export function profitByMaster(month: string) {
  return sqlite
    .prepare(
      `SELECT COALESCE(u.name, 'Без мастера') AS name,
              SUM(${PROFIT_GROSS}) AS gross, SUM(${PROFIT_COST}) AS cost, SUM(${PROFIT_SALARY}) AS salary
       FROM orders o
       LEFT JOIN users u ON u.id = o.master_id
       WHERE ${PROFIT_WHERE}
       GROUP BY COALESCE(u.name, 'Без мастера')
       ORDER BY gross DESC`
    )
    .all(month) as { name: string; gross: number; cost: number; salary: number }[];
}

/** Счётчики для бейджей нижнего меню: записи на сегодня и наряды в работе. */
export type NavCounts = { bookingsToday: number; ordersInProgress: number };

export function navCounts(): NavCounts {
  const bookingsToday = (
    sqlite
      .prepare(
        "SELECT COUNT(*) v FROM bookings WHERE date(start_at) = date('now','localtime') AND status NOT IN ('canceled')"
      )
      .get() as { v: number }
  ).v;
  const ordersInProgress = (
    sqlite.prepare("SELECT COUNT(*) v FROM orders WHERE status = 'in_progress'").get() as {
      v: number;
    }
  ).v;
  return { bookingsToday, ordersInProgress };
}

export function profitByCategory(month: string) {
  return sqlite
    .prepare(
      `SELECT CASE WHEN i.kind = 'part' THEN 'Запчасти'
                   ELSE COALESCE(NULLIF(s.category, ''), 'Прочее') END AS category,
              SUM(i.qty * i.price) AS gross,
              SUM(i.qty * i.cost) AS cost,
              SUM(CASE WHEN i.done = 1 AND i.kind = 'service' THEN i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0 ELSE 0 END) AS salary
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN services s ON s.id = i.ref_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE ${PROFIT_WHERE}
       GROUP BY category
       ORDER BY gross DESC`
    )
    .all(month) as { category: string; gross: number; cost: number; salary: number }[];
}

/* ── Зависшие наряды ──────────────────────────────────────────────────── */

export type StuckOrder = {
  id: number;
  number: string;
  status: string;
  client_name: string | null;
  plate: string | null;
  master_name: string | null;
  parts_eta: string | null;
  idle_days: number;
  reason: string;
};

/**
 * Наряды без движения: не начатые, застрявшие в работе, ждущие запчасть
 * или готовые, но не выданные. «Движение» — любая запись в журнале по наряду.
 */
export function stuckOrders(limit = 50): StuckOrder[] {
  const rows = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, o.parts_eta,
              c.name AS client_name, v.plate, u.name AS master_name,
              CAST(julianday('now','localtime') - julianday(COALESCE(
                (SELECT MAX(a.created_at) FROM audit_log a
                  WHERE a.entity = 'order' AND a.entity_id = o.id),
                o.created_at)) AS INTEGER) AS idle_days
         FROM orders o
         LEFT JOIN clients c ON c.id = o.client_id
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
         LEFT JOIN users u ON u.id = o.master_id
        WHERE o.status IN ('new', 'in_progress', 'waiting', 'ready')
        ORDER BY idle_days DESC, o.id DESC`
    )
    .all() as Omit<StuckOrder, "reason">[];

  const limits: Record<string, number> = { new: 2, in_progress: 5, waiting: 5, ready: 2 };
  const reasonOf = (r: (typeof rows)[number]): string => {
    if (r.status === "new") return "Не начат";
    if (r.status === "in_progress") return "В работе без движения";
    if (r.status === "ready") return "Готов, но не выдан";
    return r.parts_eta ? `Ждёт запчасть: ${r.parts_eta}` : "Ждёт запчасть без срока";
  };

  return rows
    .filter((r) => Number(r.idle_days) >= (limits[r.status] ?? 3))
    .slice(0, limit)
    .map((r) => ({ ...r, idle_days: Number(r.idle_days), reason: reasonOf(r) }));
}

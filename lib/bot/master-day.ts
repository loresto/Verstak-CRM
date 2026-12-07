/**
 * «Мой день» мастера в MAX — то, что раньше делалось только на сайте /shift:
 * записи на сегодня, приём машины (запись → наряд), неявка и статусы наряда.
 *
 * Логика намеренно повторяет сайт, но с проверками по MAX-профилю:
 *  - действовать можно только со своими записями и нарядами (master_id);
 *  - приём машины идемпотентен: повторное нажатие не создаёт второй наряд;
 *  - закрытый/отменённый наряд не меняется;
 *  - «Не приехал» доступен, только пока по записи нет наряда.
 */
import { sqlite } from "@/lib/db";
import { nextOrderNumber } from "@/lib/queries";
import { logAction } from "@/lib/audit";
import { fmtDayLong, todayISO } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";
import type { Staff } from "@/lib/bot/master";

const BOOKING_STATUS: Record<string, string> = {
  new: "новая",
  confirmed: "подтверждена",
  done: "принята",
  no_show: "не приехал",
};

const ORDER_STATUS: Record<string, string> = {
  new: "новый",
  in_progress: "в работе",
  waiting: "ждёт запчасти",
  ready: "готов к выдаче",
  closed: "закрыт",
  canceled: "отменён",
};

type DayBooking = {
  id: number;
  start_at: string;
  duration: number;
  post: number;
  status: string;
  client: string | null;
  phone: string | null;
  plate: string | null;
  service: string | null;
  order_id: number | null;
  order_number: string | null;
};

type DayOrder = {
  id: number;
  number: string;
  status: string;
  client: string | null;
  plate: string | null;
  done: number;
  total: number;
};

function dayBookings(staffId: number): DayBooking[] {
  return sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.post, b.status,
              c.name client, c.phone, v.plate, s.name service,
              (SELECT o.id FROM orders o WHERE o.booking_id = b.id AND o.status <> 'canceled'
                ORDER BY o.id DESC LIMIT 1) order_id,
              (SELECT o.number FROM orders o WHERE o.booking_id = b.id AND o.status <> 'canceled'
                ORDER BY o.id DESC LIMIT 1) order_number
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       WHERE b.master_id = ? AND b.status <> 'canceled'
         AND date(b.start_at) = date('now','localtime')
       ORDER BY b.start_at, b.id`
    )
    .all(staffId) as DayBooking[];
}

function activeOrders(staffId: number): DayOrder[] {
  return sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, c.name client, v.plate,
              (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.done = 1) done,
              (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) total
       FROM orders o
       LEFT JOIN clients c ON c.id = o.client_id
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.master_id = ? AND o.status IN ('new','in_progress','waiting','ready')
       ORDER BY CASE o.status WHEN 'in_progress' THEN 0 WHEN 'new' THEN 1 WHEN 'waiting' THEN 2 ELSE 3 END,
                o.id DESC
       LIMIT 3`
    )
    .all(staffId) as DayOrder[];
}

function tomorrowCount(staffId: number): number {
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) c FROM bookings
       WHERE master_id = ? AND status <> 'canceled'
         AND date(start_at) = date('now','localtime','+1 day')`
    )
    .get(staffId) as { c: number };
  return Number(row.c) || 0;
}

function short(text: string, limit = 28) {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** Главный экран мастера: записи на сегодня и активные наряды с действиями. */
export function masterDay(staffId: number, note?: string): { text: string; rows: MaxButton[][] } {
  const bookings = dayBookings(staffId);
  const orders = activeOrders(staffId);
  const tomorrow = tomorrowCount(staffId);

  const lines: string[] = [
    `📆 Мой день · ${fmtDayLong(todayISO())}`,
    `Записи: ${bookings.length} · в работе: ${orders.length}` +
      (tomorrow ? ` · завтра: ${tomorrow}` : ""),
  ];
  const rows: MaxButton[][] = [];

  if (bookings.length) {
    lines.push("", "Записи:");
    for (const b of bookings.slice(0, 4)) {
      const car = b.plate ? ` · ${b.plate}` : "";
      const service = b.service ? ` · ${b.service}` : "";
      lines.push(
        `${b.start_at.slice(11, 16)} · ${b.client || "клиент"}` +
          `${b.phone ? `, ${fmtPhone(b.phone)}` : ""}${car}${service} · пост ${b.post} · ` +
          `${BOOKING_STATUS[b.status] || b.status}` +
          (b.order_number ? ` · наряд № ${b.order_number}` : "")
      );

      if (b.order_id) {
        rows.push([
          {
            type: "callback",
            text: short(`🧰 Наряд № ${b.order_number || b.order_id}`),
            payload: "cmd:мои работы",
          },
        ]);
      } else if (b.status === "new" || b.status === "confirmed") {
        const time = b.start_at.slice(11, 16);
        rows.push([
          { type: "callback", text: short(`🚗 Принял ${time}`), payload: `mst:take:${b.id}` },
          { type: "callback", text: short(`🚫 Не приехал ${time}`), payload: `mst:miss:${b.id}` },
        ]);
      }
    }
    if (bookings.length > 4) {
      lines.push(`…и ещё ${bookings.length - 4} — в календаре CRM.`);
    }
  } else {
    lines.push("", "Записей на сегодня нет.");
  }

  if (orders.length) {
    lines.push("", "Наряды:");
    for (const o of orders) {
      const progress = o.total ? `${o.done}/${o.total}` : "без работ";
      lines.push(
        `№ ${o.number} · ${o.client || "клиент"}${o.plate ? `, ${o.plate}` : ""} · ` +
          `${ORDER_STATUS[o.status] || o.status} · ${progress}`
      );

      if (o.status === "new") {
        rows.push([
          { type: "callback", text: short(`▶️ Приступил № ${o.number}`), payload: `mst:start:${o.id}` },
          { type: "callback", text: short(`✅ Готово № ${o.number}`), payload: `mst:ready:${o.id}` },
        ]);
      } else if (o.status === "in_progress" || o.status === "waiting") {
        rows.push([
          { type: "callback", text: short(`✅ Готово № ${o.number}`), payload: `mst:ready:${o.id}` },
          { type: "callback", text: short(`🧰 Работы № ${o.number}`), payload: "cmd:мои работы" },
        ]);
      } else {
        rows.push([
          {
            type: "callback",
            text: short(`🧰 Работы № ${o.number}`),
            payload: "cmd:мои работы",
          },
        ]);
      }
    }
  }

  // MAX ограничивает клавиатуру 12 рядами, а меню мастера добавляет ещё два:
  // 4 записи + 3 наряда по два действия — ровно 10 своих рядов.

  if (note) lines.unshift(note, "");
  return { text: lines.join("\n").trim(), rows };
}

/** Запись → заказ-наряд: то же, что кнопка «Принял машину» на сайте /shift. */
export function masterTakeBooking(
  bookingId: number,
  staff: Staff
): { ok: boolean; error?: string; orderId?: number; number?: string; note?: string } {
  const b = sqlite
    .prepare(
      `SELECT id, client_id, vehicle_id, master_id, service_id, status, comment
       FROM bookings WHERE id = ?`
    )
    .get(bookingId) as
    | {
        id: number;
        client_id: number | null;
        vehicle_id: number | null;
        master_id: number | null;
        service_id: number | null;
        status: string;
        comment: string | null;
      }
    | undefined;
  if (!b) return { ok: false, error: "Запись не найдена." };
  if (b.master_id !== staff.id) return { ok: false, error: "Эта запись у другого мастера." };

  const existing = sqlite
    .prepare(
      `SELECT id, number FROM orders WHERE booking_id = ? AND status <> 'canceled'
       ORDER BY id DESC LIMIT 1`
    )
    .get(bookingId) as { id: number; number: string } | undefined;
  if (existing) {
    return {
      ok: true,
      orderId: existing.id,
      number: existing.number,
      note: `Машина уже принята: наряд № ${existing.number}.`,
    };
  }
  if (b.status !== "new" && b.status !== "confirmed") {
    return { ok: false, error: "Запись уже обработана: создать наряд по ней нельзя." };
  }

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  try {
    const created = sqlite.transaction(() => {
      const number = nextOrderNumber();
      const res = sqlite
        .prepare(
          `INSERT INTO orders (number, client_id, vehicle_id, master_id, booking_id, status, complaint, started_at)
           VALUES (?,?,?,?,?,'new',?,?)`
        )
        .run(number, b.client_id, b.vehicle_id, staff.id, b.id, b.comment, now);
      const orderId = Number(res.lastInsertRowid);

      if (b.service_id) {
        const s = sqlite
          .prepare("SELECT id, name, price FROM services WHERE id = ?")
          .get(b.service_id) as { id: number; name: string; price: number } | undefined;
        if (s) {
          sqlite
            .prepare(
              `INSERT INTO order_items (order_id, kind, ref_id, name, qty, price, sort)
               VALUES (?, 'service', ?, ?, 1, ?, 0)`
            )
            .run(orderId, s.id, s.name, Number(s.price) || 0);
        }
      }

      sqlite.prepare("UPDATE bookings SET status = 'done' WHERE id = ?").run(bookingId);
      return { orderId, number };
    })();
    logAction(staff.id, "booking.to_order", "order", created.orderId, {
      bookingId,
      via: "max",
    });
    return {
      ok: true,
      orderId: created.orderId,
      number: created.number,
      note: `🚗 Машина принята, наряд № ${created.number} создан.`,
    };
  } catch (error) {
    return {
      ok: false,
      error: `Не удалось создать наряд: ${error instanceof Error ? error.message : "ошибка базы"}`,
    };
  }
}

/** «Не приехал»: освобождает окно, наряд не создаётся. */
export function masterNoShow(
  bookingId: number,
  staff: Staff
): { ok: boolean; error?: string; note?: string } {
  const b = sqlite
    .prepare("SELECT id, master_id, status FROM bookings WHERE id = ?")
    .get(bookingId) as { id: number; master_id: number | null; status: string } | undefined;
  if (!b) return { ok: false, error: "Запись не найдена." };
  if (b.master_id !== staff.id) return { ok: false, error: "Эта запись у другого мастера." };
  if (b.status !== "new" && b.status !== "confirmed") {
    return { ok: false, error: "По записи уже есть решение — статус не меняем." };
  }
  const order = sqlite
    .prepare("SELECT 1 FROM orders WHERE booking_id = ? AND status <> 'canceled' LIMIT 1")
    .get(bookingId);
  if (order) return { ok: false, error: "Машина уже принята — отметьте неявку в CRM." };

  sqlite.prepare("UPDATE bookings SET status = 'no_show' WHERE id = ?").run(bookingId);
  logAction(staff.id, "booking.status", "booking", bookingId, { status: "no_show", via: "max" });
  return { ok: true, note: "🚫 Отмечено: клиент не приехал. Время освободилось." };
}

/** «Приступил» / «Готово» — те же статусы, что мастер меняет на сайте. */
export function masterSetOrderStatus(
  orderId: number,
  staff: Staff,
  status: "in_progress" | "ready"
): { ok: boolean; error?: string; note?: string } {
  const o = sqlite
    .prepare("SELECT id, number, status, master_id, started_at FROM orders WHERE id = ?")
    .get(orderId) as
    | { id: number; number: string; status: string; master_id: number | null; started_at: string | null }
    | undefined;
  if (!o) return { ok: false, error: "Наряд не найден." };
  if (o.master_id !== staff.id) return { ok: false, error: "Наряд назначен другому мастеру." };
  if (o.status === "closed" || o.status === "canceled") {
    return { ok: false, error: "Наряд закрыт — статус менять нельзя." };
  }

  if (status === "in_progress") {
    if (o.status === "ready") return { ok: false, error: "Наряд уже готов к выдаче." };
    if (o.status === "in_progress") {
      return { ok: true, note: `▶️ Наряд № ${o.number} уже в работе.` };
    }
    const now = new Date().toISOString().slice(0, 19).replace("T", " ");
    sqlite
      .prepare("UPDATE orders SET status = 'in_progress', started_at = COALESCE(started_at, ?) WHERE id = ?")
      .run(now, orderId);
    logAction(staff.id, "order.status", "order", orderId, { status, via: "max" });
    return { ok: true, note: `▶️ Наряд № ${o.number} в работе.` };
  }

  if (o.status === "ready") return { ok: true, note: `✅ Наряд № ${o.number} уже готов к выдаче.` };
  sqlite.prepare("UPDATE orders SET status = 'ready' WHERE id = ?").run(orderId);
  logAction(staff.id, "order.status", "order", orderId, { status, via: "max" });
  return {
    ok: true,
    note: `✅ Наряд № ${o.number} готов к выдаче. Администратор увидит его в CRM.`,
  };
}

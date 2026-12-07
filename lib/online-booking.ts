import "server-only";
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { findFreeSlots, postsFromSettings } from "@/lib/slots";
import { fmtDate, fmtDayLong, fmtTime } from "@/lib/date";
import { notifyAdminMax, sendClientMax } from "@/lib/notify";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { mastersAbsentOn } from "@/lib/queries";
import { digits, plate as normPlate } from "@/lib/utils";
import type { FreeSlot } from "@/lib/types";

/** Сколько заявок с одного адреса принимаем за час. */
export const ONLINE_MAX_PER_HOUR = 5;
const KEEP_DAYS = 2;

export type OnlineBookingInput = {
  name: string;
  phone: string;
  plate?: string;
  make?: string;
  model?: string;
  comment?: string;
  serviceId: number | null;
  date: string;
  time: string;
  ip: string;
  /** Клиент из кабинета (валидный токен) — запись идёт на него. */
  clientId?: number | null;
  /** Выбранный клиентом автомобиль из его списка. */
  vehicleId?: number | null;
};

export type OnlineBookingResult =
  | { ok: true; id: number; startAt: string; duration: number; service: string | null }
  | { ok: false; error: string };

export type OnlineService = {
  id: number;
  name: string;
  category: string;
  price: number;
  duration: number;
};

/** Услуги, которые можно выбрать на публичной странице. */
export function onlineServices(): OnlineService[] {
  return sqlite
    .prepare(
      `SELECT id, name, category, price, duration FROM services
       WHERE active = 1 ORDER BY category, name LIMIT 60`
    )
    .all() as OnlineService[];
}

export function serviceById(id: number | null): OnlineService | null {
  if (!id) return null;
  const row = sqlite
    .prepare("SELECT id, name, category, price, duration FROM services WHERE id = ? AND active = 1")
    .get(id) as OnlineService | undefined;
  return row ?? null;
}

/** Свободные окна на конкретный день под длительность услуги. */
export function slotsForDate(date: string, duration: number): FreeSlot[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  return findFreeSlots({ from: date, days: 1, duration, limit: 60 });
}

/**
 * Антиспам: не больше ONLINE_MAX_PER_HOUR заявок с одного адреса за час.
 * Журнал чистим, чтобы таблица не росла.
 */
export function allowOnlineRequest(ip: string): boolean {
  const key = ip.slice(0, 64);
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) AS n FROM booking_requests
       WHERE ip = ? AND created_at > datetime('now','localtime','-1 hour')`
    )
    .get(key) as { n: number };
  if (row.n >= ONLINE_MAX_PER_HOUR) return false;
  sqlite
    .prepare("INSERT INTO booking_requests (ip, phone) VALUES (?, '')")
    .run(key);
  sqlite
    .prepare("DELETE FROM booking_requests WHERE created_at < datetime('now','localtime', ?)")
    .run(`-${KEEP_DAYS} days`);
  return true;
}

export function normalizePhone(value: string): string | null {
  const d = digits(value).slice(-10);
  return d.length === 10 ? d : null;
}

function busy(
  column: "master_id" | "post",
  value: number,
  startAt: string,
  duration: number
): boolean {
  const row = sqlite
    .prepare(
      `SELECT id FROM bookings
       WHERE ${column} = ? AND status NOT IN ('canceled')
         AND datetime(replace(start_at,'T',' ')) < datetime(replace(?,'T',' '), '+' || ? || ' minutes')
         AND datetime(replace(start_at,'T',' '), '+' || duration || ' minutes') > datetime(replace(?,'T',' '))
       LIMIT 1`
    )
    .get(value, startAt, duration, startAt);
  return Boolean(row);
}

/** Первый свободный пост под запись. */
function freePost(startAt: string, duration: number): number | null {
  return postsFromSettings().find((p) => !busy("post", p, startAt, duration)) ?? null;
}

/** Активные мастера, которым можно поставить запись. */
function activeMasters(): { id: number }[] {
  return sqlite
    .prepare("SELECT id FROM users WHERE active = 1 AND role = 'master' ORDER BY id")
    .all() as { id: number }[];
}

/**
 * Создаёт онлайн-запись: проверяет, что время всё ещё свободно, подбирает
 * мастера и пост, находит или заводит клиента и автомобиль по номеру.
 * Возвращает понятную ошибку, если слот уже заняли.
 */
export function bookOnline(input: OnlineBookingInput): OnlineBookingResult {
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "Укажите телефон в формате +7 900 000-00-00" };

  const service = serviceById(input.serviceId);
  const s = readSettings(["default_duration", "online_booking"]);
  if (s.online_booking === "0") return { ok: false, error: "Онлайн-запись сейчас выключена — позвоните в сервис" };
  const duration = Math.min(600, Math.max(5, service?.duration || Number(s.default_duration) || 60));
  const startAt = `${input.date}T${input.time}`;

  const free = slotsForDate(input.date, duration).some((x) => x.time === input.time);
  if (!free) return { ok: false, error: "Это время уже занято. Выберите другое окно" };

  const post = freePost(startAt, duration);
  if (!post) return { ok: false, error: "На это время все посты заняты. Выберите другое окно" };

  const absent = mastersAbsentOn(input.date);
  const master = activeMasters().find(
    (m) => !absent.includes(m.id) && !busy("master_id", m.id, startAt, duration)
  );
  if (!master) return { ok: false, error: "На это время мастера заняты. Выберите другое окно" };

  // Клиент: из кабинета по токену, иначе по телефону (как раньше).
  const byToken = input.clientId
    ? (sqlite.prepare("SELECT id FROM clients WHERE id = ?").get(input.clientId) as
        | { id: number }
        | undefined)
    : undefined;
  const client =
    byToken ??
    (sqlite.prepare("SELECT id FROM clients WHERE phone = ?").get(phone) as
      | { id: number }
      | undefined) ??
    (() => {
      const r = sqlite
        .prepare("INSERT INTO clients (name, phone, note) VALUES (?,?,?)")
        .run(input.name, phone, "Онлайн-запись");
      return { id: Number(r.lastInsertRowid) };
    })();

  const make = (input.make || "").trim().slice(0, 40);
  const model = (input.model || "").trim().slice(0, 40);
  let vehicleId: number | null = null;

  // 1. Автомобиль выбранный из списка клиента — берём его, чужой не подставляем.
  const chosen = Number(input.vehicleId) || 0;
  if (chosen) {
    const own = sqlite
      .prepare("SELECT id FROM vehicles WHERE id = ? AND client_id = ?")
      .get(chosen, client.id) as { id: number } | undefined;
    if (own) vehicleId = own.id;
  }

  // 2. Номер: находим по номеру или заводим новую машину (с маркой и моделью).
  const plateValue = normPlate(input.plate || "");
  if (!vehicleId && plateValue) {
    const found = sqlite
      .prepare("SELECT id, client_id, make, model FROM vehicles WHERE plate = ?")
      .get(plateValue) as
      | { id: number; client_id: number; make: string | null; model: string | null }
      | undefined;
    if (found) {
      // Чужой автомобиль к клиенту не привязываем — только используем в записи.
      if (found.client_id === client.id) {
        vehicleId = found.id;
        // Дополняем марку/модель, если раньше карточку заполнили не полностью.
        if ((make || model) && (!found.make || !found.model)) {
          sqlite
            .prepare("UPDATE vehicles SET make = COALESCE(make, ?), model = COALESCE(model, ?) WHERE id = ?")
            .run(make || null, model || null, found.id);
        }
      }
    } else {
      const r = sqlite
        .prepare("INSERT INTO vehicles (client_id, plate, make, model) VALUES (?,?,?,?)")
        .run(client.id, plateValue, make || null, model || null);
      vehicleId = Number(r.lastInsertRowid);
    }
  }

  const comment = (input.comment || "").trim().slice(0, 400);
  const ins = sqlite
    .prepare(
      `INSERT INTO bookings (client_id, vehicle_id, master_id, service_id, start_at, duration, post, status, comment, source)
       VALUES (?,?,?,?,?,?,?,'new',?,'online')`
    )
    .run(
      client.id,
      vehicleId,
      master.id,
      service?.id ?? null,
      startAt,
      duration,
      post,
      comment || "Заявка с сайта"
    );

  return {
    ok: true,
    id: Number(ins.lastInsertRowid),
    startAt,
    duration,
    service: service?.name ?? null,
  };
}

/**
 * Уведомления о новой заявке: клиенту в MAX (если привязан) и администратору.
 * Ошибки отправки не должны ломать запись — только пишем в лог.
 */
export async function notifyOnlineBooking(bookingId: number): Promise<void> {
  // Мастеру — сразу, чтобы он увидел новую запись в MAX.
  void notifyMasterBooking(bookingId, "new");
  try {
    const s = readSettings(["org_name", "org_phone", "bot_admin_max_id", "bot_notify_admin", "public_url"]);
    const row = sqlite
      .prepare(
        `SELECT b.start_at, b.duration, b.comment, c.name AS client_name, c.phone,
                sv.name AS service, m.name AS master, l.max_user_id
         FROM bookings b
         LEFT JOIN clients c ON c.id = b.client_id
         LEFT JOIN services sv ON sv.id = b.service_id
         LEFT JOIN users m ON m.id = b.master_id
         LEFT JOIN bot_links l ON l.phone = c.phone
         WHERE b.id = ?`
      )
      .get(bookingId) as
      | {
          start_at: string;
          duration: number;
          comment: string | null;
          client_name: string | null;
          phone: string | null;
          service: string | null;
          master: string | null;
          max_user_id: string | null;
        }
      | undefined;
    if (!row) return;

    const when = `${fmtDate(row.start_at)}, ${fmtTime(row.start_at)}`;
    const what = row.service || "ремонт";
    const cabinet = s.public_url ? `\nЛичный кабинет: ${s.public_url.replace(/\/$/, "")}` : "";

    if (row.max_user_id) {
      const text = `Заявка принята: ${when} — ${what}, ${row.duration} мин.\nМастер: ${row.master || "уточним"}. Администратор подтвердит запись звонком.${cabinet}`;
      // Уходит через общую очередь: при сбое MAX сообщение повторится само.
      const ok = await sendClientMax({ userId: row.max_user_id }, text, {
        kind: "online_client",
        dedupeKey: `online:${bookingId}:client`,
      });
      if (!ok) console.error("online booking: клиент не уведомлён, сообщение в очереди");
    }

    if (s.bot_notify_admin === "1" && s.bot_admin_max_id) {
      const text = `Новая онлайн-запись: ${when}\n${row.client_name || "клиент"} · ${row.phone || ""}\n${what}, ${row.duration} мин, мастер ${row.master || "—"}\n${row.comment || ""}`.trim();
      const ok = await notifyAdminMax(text, `online:${bookingId}:admin`);
      if (!ok) console.error("online booking: админ не уведомлён, сообщение в очереди");
    }
  } catch (e) {
    console.error("online booking notify:", e);
  }
}

/** Ближайшие свободные окна одной строкой — подсказка на странице записи. */
export function nextFreeHint(duration: number): string {
  const [slot] = findFreeSlots({ duration, days: 14, limit: 1 });
  if (!slot) return "";
  return `Ближайшее окно: ${fmtDayLong(slot.date)}, ${slot.time}.`;
}

/**
 * Лист ожидания: клиент просит записать его, когда освободится окно.
 * При отмене записи бот предлагает освободившееся время первому в очереди.
 */
import { sqlite } from "@/lib/db";
import { maxSendButtons } from "@/lib/max";
import { fmtDate, fmtTime } from "@/lib/date";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";

export type WaitEntry = {
  id: number;
  client_id: number | null;
  name: string | null;
  phone: string | null;
  service_id: number | null;
  master_id: number | null;
  date_from: string | null;
  status: string;
  created_at: string;
};

export function addWaitlist(opts: {
  clientId: number | null;
  name: string | null;
  phone: string | null;
  serviceId: number | null;
  masterId?: number | null;
  dateFrom?: string | null;
}): number {
  const r = sqlite
    .prepare(
      `INSERT INTO booking_waitlist (client_id, name, phone, service_id, master_id, date_from)
       VALUES (?,?,?,?,?,?)`
    )
    .run(opts.clientId, opts.name, opts.phone, opts.serviceId, opts.masterId ?? null, opts.dateFrom ?? null);
  return Number(r.lastInsertRowid);
}

export function waitingCount(): number {
  return Number((sqlite.prepare("SELECT COUNT(*) c FROM booking_waitlist WHERE status = 'waiting'").get() as { c: number }).c);
}

export function waitlist(): WaitEntry[] {
  return sqlite
    .prepare("SELECT * FROM booking_waitlist WHERE status = 'waiting' ORDER BY id LIMIT 30")
    .all() as WaitEntry[];
}

/**
 * Отмена записи освободила время — предлагаем его первому ожидающему.
 * Если у клиента нет привязки к MAX, предложение просто не уходит, запись остаётся в очереди.
 */
export async function offerFreedSlot(startAt: string, serviceName?: string | null): Promise<boolean> {
  const date = startAt.slice(0, 10);
  const entry = sqlite
    .prepare(
      `SELECT w.* FROM booking_waitlist w
       JOIN clients c ON c.id = w.client_id
       JOIN bot_links l ON l.phone = c.phone
       WHERE w.status = 'waiting' AND (w.date_from IS NULL OR w.date_from <= ?)
       ORDER BY w.id LIMIT 1`
    )
    .get(date) as WaitEntry | undefined;
  if (!entry) return false;

  const link = sqlite
    .prepare(
      `SELECT l.max_user_id FROM bot_links l JOIN clients c ON c.phone = l.phone WHERE c.id = ?`
    )
    .get(entry.client_id) as { max_user_id: string } | undefined;
  if (!link) return false;

  const text =
    `Освободилось время: ${fmtDate(startAt)} в ${fmtTime(startAt)}${serviceName ? ` — ${serviceName}` : ""}. ` +
    `Вы были в листе ожидания — записать вас?`;
  const res = await maxSendButtons(link.max_user_id, null, text, [
    [{ type: "callback", text: "✅ Записаться", payload: `wlbook:${entry.id}:${startAt}` }],
    [{ type: "callback", text: "Не надо", payload: `wlcancel:${entry.id}` }],
  ]);
  return res.ok;
}

/** Запись по предложению из листа ожидания. */
export function bookFromWaitlist(entryId: number, startAt: string): { ok: boolean; error?: string; bookingId?: number } {
  const entry = sqlite
    .prepare("SELECT * FROM booking_waitlist WHERE id = ? AND status = 'waiting'")
    .get(entryId) as WaitEntry | undefined;
  if (!entry) return { ok: false, error: "Заявка уже неактуальна" };

  const service = entry.service_id
    ? (sqlite.prepare("SELECT duration FROM services WHERE id = ?").get(entry.service_id) as { duration: number } | undefined)
    : undefined;
  const duration = Number(service?.duration) || 60;

  const busy = sqlite
    .prepare(
      `SELECT b.post FROM bookings b
       WHERE b.start_at = ? AND b.status <> 'canceled'`
    )
    .all(startAt) as { post: number }[];
  const usedposts = new Set(busy.map((b) => b.post));
  const post = [1, 2].find((p) => !usedposts.has(p));
  if (!post) return { ok: false, error: "Это время уже заняли" };

  const r = sqlite
    .prepare(
      `INSERT INTO bookings (client_id, master_id, service_id, start_at, duration, status, comment, source, post)
       VALUES (?,?,?,?,?,'new','Запись из листа ожидания','max',?)`
    )
    .run(entry.client_id, entry.master_id, entry.service_id, startAt, duration, post);

  sqlite.prepare("UPDATE booking_waitlist SET status = 'booked' WHERE id = ?").run(entryId);
  const bookingId = Number(r.lastInsertRowid);
  void notifyMasterBooking(bookingId, "new");
  return { ok: true, bookingId };
}

export function dropWaitlist(entryId: number) {
  sqlite.prepare("UPDATE booking_waitlist SET status = 'canceled' WHERE id = ?").run(entryId);
}

"use server";

import { revalidatePath } from "next/cache";
import { sqlite } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { notifyAdminMax } from "@/lib/notify";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { alertLateCancel } from "@/lib/bot/alerts";
import { fmtDate, fmtTime } from "@/lib/date";

const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

export type CancelResult = { ok: true } | { ok: false; error: string };

/**
 * Отмена своей записи из клиентского кабинета.
 * Токен — пароль: запись трогаем только если она принадлежит клиенту этого токена
 * (никаких клиентских id из запроса).
 */
export async function cancelBookingByToken(
  token: string,
  bookingId: number
): Promise<CancelResult> {
  if (!TOKEN_RE.test(token) || !Number.isInteger(bookingId)) {
    return { ok: false, error: "Ссылка недействительна" };
  }
  const link = sqlite
    .prepare("SELECT client_id FROM client_tokens WHERE token = ?")
    .get(token) as { client_id: number } | undefined;
  if (!link) return { ok: false, error: "Ссылка недействительна" };

  const b = sqlite
    .prepare(
      `SELECT b.id, b.start_at, s.name AS service, c.name AS client_name, c.phone
       FROM bookings b
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN clients c ON c.id = b.client_id
       WHERE b.id = ? AND b.client_id = ?`
    )
    .get(bookingId, link.client_id) as
    | { id: number; start_at: string; service: string | null; client_name: string | null; phone: string | null }
    | undefined;
  if (!b) return { ok: false, error: "Запись не найдена" };

  const r = sqlite
    .prepare(
      `UPDATE bookings SET status = 'canceled'
       WHERE id = ? AND client_id = ? AND status NOT IN ('canceled','done','no_show')`
    )
    .run(bookingId, link.client_id);
  if (!r.changes) return { ok: false, error: "Эта запись уже отменена или закрыта" };

  const when = `${fmtDate(b.start_at)}, ${fmtTime(b.start_at)} — ${b.service || "ремонт"}`;
  logAction(null, "booking.cancel_client", "booking", bookingId, {
    client: b.client_name,
    start_at: b.start_at,
    via: "cabinet",
  });
  void notifyAdminMax(
    `Клиент отменил запись в кабинете: ${b.client_name || "клиент"} · ${b.phone || ""}\n${when}`
  );
  void notifyMasterBooking(bookingId, "canceled");
  void alertLateCancel(bookingId, "кабинет клиента");

  revalidatePath(`/my/${token}`);
  return { ok: true };
}
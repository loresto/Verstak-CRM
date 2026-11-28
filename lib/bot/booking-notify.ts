/**
 * Уведомления мастеру о его записях: новая, перенос, отмена.
 *
 * Мастер получает сообщение в MAX и отвечает кнопкой — заходить в CRM и
 * логиниться не нужно. Кто именно мастер, знает `bookings.master_id`, а его
 * MAX-аккаунт — `users.max_id` (привязка в Настройках → Команда или на
 * странице «MAX-бот»).
 */
import { sqlite } from "@/lib/db";
import { notifyStaffMax } from "@/lib/notify";
import { fmtDate, fmtTime } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";

export type BookingEvent = "new" | "moved" | "canceled";

type BookingRow = {
  id: number;
  start_at: string;
  post: number | null;
  master_id: number | null;
  client: string | null;
  phone: string | null;
  plate: string | null;
  service: string | null;
};

/** Сообщение мастеру о записи. false — нет привязки к MAX или нет токена бота. */
export async function notifyMasterBooking(
  bookingId: number,
  event: BookingEvent,
  note?: string
): Promise<boolean> {
  const row = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.post, b.master_id, c.name AS client, c.phone, v.plate, s.name AS service
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN services s ON s.id = b.service_id
       WHERE b.id = ?`
    )
    .get(bookingId) as BookingRow | undefined;
  if (!row || !row.master_id) return false;

  const title =
    event === "new" ? "📅 Новая запись" : event === "moved" ? "🔁 Запись перенесена" : "❌ Запись отменена";
  const when = `${fmtDate(row.start_at)}, ${fmtTime(row.start_at)}${row.service ? ` — ${row.service}` : ""}`;
  const whom = `${row.client || "клиент"}${row.plate ? `, ${row.plate}` : ""}${row.phone ? ` · ${fmtPhone(row.phone)}` : ""}`;
  const tail =
    event === "canceled"
      ? "Время освободилось."
      : event === "new"
        ? "Подтвердите кнопкой, что будете, или предупредите администратора."
        : "Проверьте, что новое время вам подходит.";

  const text = [title, when, `Пост ${row.post || "—"} · ${whom}`, note || "", tail]
    .filter(Boolean)
    .join("\n");

  const buttons: MaxButton[][] =
    event === "canceled"
      ? [[{ type: "callback", text: "📅 Мой приём", payload: "cmd:мои записи" }]]
      : [
          [{ type: "callback", text: "✅ В курсе", payload: `mst:ok:${row.id}` }],
          [
            { type: "callback", text: "📅 Мой приём", payload: "cmd:мои записи" },
            { type: "callback", text: "⚠️ Не смогу", payload: `mst:no:${row.id}` },
          ],
        ];

  return notifyStaffMax(row.master_id, text, {
    kind: `master_booking_${event}`,
    // Один и тот же перенос/отмена не должны приходить дважды.
    dedupeKey: `master-booking:${event}:${row.id}:${row.start_at}`,
    buttons,
  });
}

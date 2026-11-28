/**
 * Мгновенные алерты владельцу в MAX: события, где промедление стоит денег.
 *
 * Отправляются сразу на событие (отмена за пару часов, наряд закрыт с долгом),
 * с кнопкой действия — не нужно идти в CRM и вспоминать, что делать.
 */
import { sqlite } from "@/lib/db";
import { notifyAdminMax } from "@/lib/notify";
import { fmtDate, fmtTime } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";

/** Клиент отменил запись меньше чем за 2 часа — время ещё можно отдать другому. */
export async function alertLateCancel(bookingId: number, via?: string): Promise<boolean> {
  const b = sqlite
    .prepare(
      `SELECT b.start_at, b.status, c.name client, c.phone, s.name service
       FROM bookings b LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN services s ON s.id = b.service_id
       WHERE b.id = ?`
    )
    .get(bookingId) as
    | { start_at: string; status: string; client: string | null; phone: string | null; service: string | null }
    | undefined;
  if (!b || b.status !== "canceled") return false;

  const start = new Date(b.start_at.replace(" ", "T"));
  const minutes = Math.round((start.getTime() - Date.now()) / 60_000);
  if (minutes < 0 || minutes > 120) return false;

  const buttons: MaxButton[][] = [
    [{ type: "callback", text: "📨 Предложить окно листу ожидания", payload: `alert:wl:${b.start_at}` }],
  ];
  const text =
    `⚡ Отмена за ${minutes < 60 ? `${minutes} мин` : `${Math.round(minutes / 60)} ч`} до визита\n` +
    `${fmtDate(b.start_at)}, ${fmtTime(b.start_at)} — ${b.service || "ремонт"}\n` +
    `Клиент: ${b.client || "клиент"}${b.phone ? ` (${fmtPhone(b.phone)})` : ""}${via ? ` · ${via}` : ""}\n` +
    "Окно ещё можно отдать из листа ожидания — одной кнопкой.";
  return notifyAdminMax(text, `late-cancel:${bookingId}`, buttons);
}

/** Наряд закрыли с долгом — напоминание клиенту решает это быстрее всего. */
export async function alertClosedWithDebt(orderId: number): Promise<boolean> {
  const o = sqlite
    .prepare(
      `SELECT o.number, c.name client,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id WHERE o.id = ?`
    )
    .get(orderId) as { number: string; client: string | null; due: number } | undefined;
  if (!o || Number(o.due) <= 0.5) return false;

  const buttons: MaxButton[][] = [
    [{ type: "callback", text: "📨 Напомнить клиенту", payload: `alert:debt:${orderId}` }],
  ];
  return notifyAdminMax(
    `💳 Наряд № ${o.number} закрыт с долгом ${money(Number(o.due))}\n` +
      `Клиент: ${o.client || "—"}\n` +
      "Можно напомнить об оплате в MAX одной кнопкой.",
    `closed-debt:${orderId}`,
    buttons
  );
}

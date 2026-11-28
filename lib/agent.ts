/**
 * Агент: разбор команд администратора и выполнение действий.
 *
 * Разбор идёт правилами, а не моделью: команда вида «перенеси запись 3 на 24.11
 * в 14:00» должна срабатывать одинаково и предсказуемо. Само действие всегда
 * выполняется только после подтверждения в интерфейсе (см. assistant/actions.ts).
 */
import { sqlite } from "@/lib/db";
import { notifyClient } from "@/lib/notify";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { logAction } from "@/lib/audit";
import { fmtDate, fmtTime } from "@/lib/date";
import { money } from "@/lib/utils";

export type AgentProposal =
  | { tool: "move_booking"; bookingId: number; date: string; time: string; summary: string }
  | { tool: "remind_debtor"; orderId: number; number: string; summary: string };

type Debtor = { id: number; number: string; client_id: number | null; due: number };

function debtors(limit = 5): Debtor[] {
  return sqlite
    .prepare(
      `SELECT o.id, o.number, o.client_id,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o WHERE o.status <> 'canceled'
         AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5
       ORDER BY due DESC LIMIT ?`
    )
    .all(limit) as Debtor[];
}

function isoDate(input: { d: number; m: number; y?: number }): string | null {
  const now = new Date();
  const year = input.y && input.y > 2000 ? input.y : input.y ? 2000 + input.y : now.getFullYear();
  const p = (n: number) => String(n).padStart(2, "0");
  const date = new Date(year, input.m - 1, input.d);
  if (date.getMonth() !== input.m - 1) return null;
  return `${date.getFullYear()}-${p(input.m)}-${p(input.d)}`;
}

/** Понимает две команды: перенос записи и напоминание должнику. */
export function parseAgentCommand(text: string): AgentProposal | null {
  const t = text.trim();

  if (/(перенес|сдвин|перестав)/i.test(t) && /запис/i.test(t)) {
    // \w в JS знает только латиницу — русские буквы берём классом [а-яё].
    const id = /запис[а-яё]*\s*№?\s*(\d+)/i.exec(t)?.[1];
    const dateM = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(t);
    // Время — только через двоеточие: «на 24.11» — это дата, а не 24 часа.
    const timeM = /(?:в\s*)?(\d{1,2}):(\d{2})/.exec(t);
    if (!id || !dateM || !timeM) return null;
    const date = isoDate({ d: Number(dateM[1]), m: Number(dateM[2]), y: dateM[3] ? Number(dateM[3]) : undefined });
    const hh = Number(timeM[1]);
    const mm = Number(timeM[2]);
    if (!date || hh > 23 || mm > 59) return null;
    const time = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    return {
      tool: "move_booking",
      bookingId: Number(id),
      date,
      time,
      summary: `Перенести запись №${id} на ${fmtDate(`${date}T${time}`)}, ${time}`,
    };
  }

  if (/напомн/i.test(t) && /(долг|долж|оплат|задолж)/i.test(t)) {
    const number = /№?\s*(\d{4}-\d{3,4})/.exec(t)?.[1];
    const target = number ? debtors(20).find((d) => d.number === number) : debtors(1)[0];
    if (!target) return null;
    return {
      tool: "remind_debtor",
      orderId: target.id,
      number: target.number,
      summary: `Напомнить об оплате по наряду № ${target.number} (${money(Number(target.due))})`,
    };
  }
  return null;
}

/** Выполнение подтверждённого действия. Возвращает текст результата для чата. */
export async function runAgentAction(
  proposal: AgentProposal,
  actorId: number
): Promise<{ ok: boolean; text: string }> {
  if (proposal.tool === "move_booking") {
    const b = sqlite
      .prepare("SELECT id, start_at, status, master_id, post, duration, client_id FROM bookings WHERE id = ?")
      .get(proposal.bookingId) as
      | {
          id: number;
          start_at: string;
          status: string;
          master_id: number | null;
          post: number | null;
          duration: number;
          client_id: number | null;
        }
      | undefined;
    if (!b) return { ok: false, text: "Запись не найдена." };
    if (b.status === "canceled" || b.status === "done") return { ok: false, text: "Запись уже закрыта или отменена." };

    const startAt = `${proposal.date}T${proposal.time}`;
    const clash = sqlite
      .prepare(
        `SELECT b.id, b.start_at, c.name client FROM bookings b LEFT JOIN clients c ON c.id=b.client_id
         WHERE b.id != ? AND b.status <> 'canceled'
           AND (b.master_id = ? OR b.post = ?)
           AND datetime(replace(b.start_at,'T',' ')) < datetime(replace(?,'T',' '), '+' || ? || ' minutes')
           AND datetime(replace(b.start_at,'T',' '), '+' || b.duration || ' minutes') > datetime(replace(?,'T',' '))
         LIMIT 1`
      )
      .get(b.id, b.master_id ?? 0, b.post ?? 0, startAt, b.duration, startAt) as
      | { id: number; start_at: string; client: string | null }
      | undefined;
    if (clash) {
      return {
        ok: false,
        text: `На это время занято: ${clash.start_at.slice(11, 16)}${clash.client ? `, ${clash.client}` : ""}. Выберите другое окно.`,
      };
    }

    const old = b.start_at;
    sqlite.prepare("UPDATE bookings SET start_at = ? WHERE id = ?").run(startAt, b.id);
    logAction(actorId, "assistant.move_booking", "booking", b.id, { from: old, to: startAt });
    await notifyClient(
      b.client_id,
      `Ваша запись перенесена: было ${fmtDate(old)}, ${fmtTime(old)}, стало ${fmtDate(startAt)}, ${fmtTime(startAt)}.\n` +
        "Если это время не подходит — напишите боту «перенос 1».",
      { kind: "move-notice", dedupeKey: `move-notice:${b.id}:${startAt}` }
    );
    void notifyMasterBooking(b.id, "moved", `Было: ${fmtDate(old)}, ${fmtTime(old)}`);
    return {
      ok: true,
      text: `Готово: запись №${b.id} перенесена на ${fmtDate(startAt)}, ${fmtTime(startAt)}. Клиент и мастер уведомлены.`,
    };
  }

  const o = sqlite
    .prepare(
      `SELECT o.id, o.number, o.client_id,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o WHERE o.id = ?`
    )
    .get(proposal.orderId) as { id: number; number: string; client_id: number | null; due: number } | undefined;
  if (!o) return { ok: false, text: "Наряд не найден." };
  const sent = await notifyClient(
    o.client_id,
    `Здравствуйте! Напоминаем: по наряду № ${o.number} осталось оплатить ${money(Number(o.due))}.\n` +
      "Оплатить можно в сервисе. Если оплата уже прошла — просто проигнорируйте сообщение.",
    { kind: "debt-reminder", dedupeKey: `debt-reminder:${o.id}:${new Date().toISOString().slice(0, 10)}` }
  );
  logAction(actorId, "assistant.remind_debtor", "order", o.id, { sent });
  return {
    ok: sent,
    text: sent
      ? `Напоминание по наряду № ${o.number} отправлено клиенту в MAX.`
      : "Клиент не привязан к MAX — сообщение не ушло, позвоните ему.",
  };
}

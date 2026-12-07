// Модуль используется и в Next, и в отдельном процессе бота (npm run bot),
// поэтому без директивы server-only.
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { maxSendButtons } from "@/lib/max";
import { payButtons } from "@/lib/pay";
import { buttonsFor } from "@/lib/bot/menu";
import { fmtDate, fmtTime } from "@/lib/date";
import { money } from "@/lib/utils";

export type ReminderResult = {
  sent: number;
  skipped: number;
  failed: number;
  messages: string[];
};

function logMessage(chatId: string, text: string) {
  try {
    sqlite
      .prepare("INSERT INTO bot_messages (chat_id, direction, text) VALUES (?,?,?)")
      .run(chatId, "out", text.slice(0, 2000));
  } catch {
    /* журнал не должен ломать рассылку */
  }
}

function claim(kind: string, entityId: number): boolean {
  const r = sqlite
    .prepare(
      `INSERT OR IGNORE INTO notification_log (kind, entity_id, status) VALUES (?, ?, 'sending')`
    )
    .run(kind, entityId);
  return r.changes > 0;
}

function finish(kind: string, entityId: number, ok: boolean, error?: string) {
  sqlite
    .prepare("UPDATE notification_log SET status = ?, error = ? WHERE kind = ? AND entity_id = ?")
    .run(ok ? "sent" : "error", ok ? null : (error || "error").slice(0, 300), kind, entityId);
}

/** Сетевые сбои и 5xx пробуем повторить позже, отказ авторизации — нет. */
function isTransient(status?: number) {
  return status === undefined || status >= 500 || status === 429;
}

function release(kind: string, entityId: number) {
  sqlite
    .prepare("DELETE FROM notification_log WHERE kind = ? AND entity_id = ?")
    .run(kind, entityId);
}

/**
 * Напоминания клиентам за N часов до записи и просьба оценить ремонт после выдачи.
 * Каждое событие отправляется один раз — журнал notification_log защищает от повторов.
 */
export async function runReminders(): Promise<ReminderResult> {
  const s = readSettings([
    "bot_token",
    "bot_reminder_hours",
    "bot_rating",
    "org_name",
    "org_phone",
    "org_address",
    "work_start",
    "work_end",
  ]);
  const hasToken = Boolean(process.env.MAX_BOT_TOKEN || s.bot_token);
  const result: ReminderResult = { sent: 0, skipped: 0, failed: 0, messages: [] };
  if (!hasToken) {
    result.messages.push("Не задан токен MAX — сообщения не отправлялись.");
    return result;
  }

  const hours = Math.min(48, Math.max(1, Number(s.bot_reminder_hours) || 2));
  const org = s.org_name || "Автосервис";
  const phone = s.org_phone ? ` Телефон: ${s.org_phone}.` : "";
  const address = s.org_address ? ` Адрес: ${s.org_address}.` : "";

  // 1. Клиенты, которые приедут в ближайшие N часов.
  const bookings = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, c.name AS client_name, l.max_user_id,
              sv.name AS service_name
       FROM bookings b
       JOIN clients c ON c.id = b.client_id
       JOIN bot_links l ON l.phone = c.phone
       LEFT JOIN services sv ON sv.id = b.service_id
       WHERE b.status IN ('new','confirmed')
         AND datetime(replace(b.start_at,'T',' ')) >= datetime('now','localtime')
         AND datetime(replace(b.start_at,'T',' ')) <= datetime('now','localtime','+${hours} hours')
       ORDER BY b.start_at`
    )
    .all() as {
    id: number;
    start_at: string;
    duration: number;
    client_name: string | null;
    max_user_id: string;
    service_name: string | null;
  }[];

  for (const b of bookings) {
    if (!claim("reminder", b.id)) {
      result.skipped++;
      continue;
    }
    const name = (b.client_name || "").split(" ")[0];
    const text =
      `${name ? `${name}, здравствуйте! ` : "Здравствуйте! "}Напоминаем: ${fmtDate(b.start_at)} в ${fmtTime(b.start_at)} ` +
      `ждём вас в «${org}»${b.service_name ? ` — ${b.service_name}` : ""}.` +
      `${address}${phone}\nПодтвердите, пожалуйста: придёте? Если планы изменились — перенесите или отмените кнопкой.`;
    // Кнопки — явные: ответ «да/нет» уходит в кабинет записей, а для подтверждения,
    // переноса и отмены нужен отдельный payload с id записи.
    const confirmRows = [
      [
        { type: "callback" as const, text: "✅ Приеду", payload: `conf:${b.id}:y` },
        { type: "callback" as const, text: "🔁 Перенести", payload: `conf:${b.id}:m` },
      ],
      [{ type: "callback" as const, text: "❌ Не смогу", payload: `conf:${b.id}:n` }],
    ];
    const res = await maxSendButtons(b.max_user_id, null, text, confirmRows);
    if (res.ok) {
      finish("reminder", b.id, true);
      logMessage(b.max_user_id, text);
      result.sent++;
    } else if (isTransient(res.status)) {
      release("reminder", b.id);
      result.failed++;
      result.messages.push(`Напоминание по записи #${b.id}: ${res.error || `HTTP ${res.status}`} — повторим позже`);
    } else {
      finish("reminder", b.id, false, res.error || `HTTP ${res.status}`);
      result.failed++;
      result.messages.push(`Напоминание по записи #${b.id}: ${res.error || `HTTP ${res.status}`}`);
    }
  }

  // 2. Оценка после выдачи: просим один раз по закрытому наряду.
  if (s.bot_rating !== "0") {
    const orders = sqlite
      .prepare(
        `SELECT o.id, o.number, c.id AS client_id, c.name AS client_name, l.max_user_id, v.plate
         FROM orders o
         JOIN clients c ON c.id = o.client_id
         JOIN bot_links l ON l.phone = c.phone
         LEFT JOIN vehicles v ON v.id = o.vehicle_id
         WHERE o.status = 'closed' AND o.closed_at IS NOT NULL
           AND datetime(o.closed_at) >= datetime('now','localtime','-1 day')
           AND NOT EXISTS (SELECT 1 FROM notification_log n WHERE n.kind = 'rating' AND n.entity_id = o.id)
         ORDER BY o.closed_at`
      )
      .all() as {
      id: number;
      number: string;
      client_id: number;
      client_name: string | null;
      max_user_id: string;
      plate: string | null;
    }[];

    for (const o of orders) {
      if (!claim("rating", o.id)) {
        result.skipped++;
        continue;
      }
      sqlite
        .prepare("INSERT INTO ratings (order_id, client_id, max_user_id) VALUES (?,?,?)")
        .run(o.id, o.client_id, o.max_user_id);
      const name = (o.client_name || "").split(" ")[0];
      const text =
        `${name ? `${name}, ` : ""}спасибо, что приехали!${o.plate ? ` Оцените работу по ${o.plate}` : " Оцените работу"}` +
        ` от 1 до 5 — просто ответьте цифрой. Это помогает нам держать качество. «${org}»`;
      const res = await maxSendButtons(o.max_user_id, null, text, buttonsFor(text));
      if (res.ok) {
        finish("rating", o.id, true);
        logMessage(o.max_user_id, text);
        result.sent++;
      } else if (isTransient(res.status)) {
        sqlite.prepare("DELETE FROM ratings WHERE order_id = ? AND score IS NULL").run(o.id);
        release("rating", o.id);
        result.failed++;
        result.messages.push(`Оценка по наряду №${o.number}: ${res.error || `HTTP ${res.status}`} — повторим позже`);
      } else {
        finish("rating", o.id, false, res.error || `HTTP ${res.status}`);
        result.failed++;
        result.messages.push(`Оценка по наряду №${o.number}: ${res.error || `HTTP ${res.status}`}`);
      }
    }
  }

  // 3. Машина готова и стоит больше 3 дней — напоминаем забрать.
  const ready = sqlite
    .prepare(
      `       SELECT o.id, o.number, o.client_id, v.plate, l.max_user_id,
              COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
       FROM orders o
       JOIN clients c ON c.id = o.client_id
       JOIN bot_links l ON l.phone = c.phone
       LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.status = 'ready' AND o.closed_at IS NULL
         AND date(o.created_at) <= date('now','localtime','-3 day')
         AND NOT EXISTS (SELECT 1 FROM notification_log n WHERE n.kind = 'pickup' AND n.entity_id = o.id)
       LIMIT 20`
    )
    .all() as { id: number; number: string; client_id: number; plate: string | null; max_user_id: string; due: number }[];

  for (const o of ready) {
    if (!claim("pickup", o.id)) continue;
    const text =
      `Ваш автомобиль${o.plate ? ` ${o.plate}` : ""} готов и ждёт выдачи (наряд № ${o.number}). ` +
      `Заберите его в рабочее время «${org}».${phone}`;
    const res = await maxSendButtons(o.max_user_id, null, text, [...payButtons(o.due), ...buttonsFor(text)]);
    if (res.ok) {
      finish("pickup", o.id, true);
      logMessage(o.max_user_id, text);
      result.sent++;
    } else if (isTransient(res.status)) {
      release("pickup", o.id);
      result.failed++;
    } else {
      finish("pickup", o.id, false, res.error || `HTTP ${res.status}`);
    }
  }

  // 4. По понедельникам — вежливое напоминание о долге (не чаще раза в неделю).
  if (new Date().getDay() === 1) {
    sqlite.prepare("DELETE FROM notification_log WHERE kind = 'debt' AND created_at < datetime('now','localtime','-7 day')").run();
    const debtors = sqlite
      .prepare(
        `SELECT o.id, o.number, o.client_id, l.max_user_id,
                COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid AS due
         FROM orders o
         JOIN clients c ON c.id = o.client_id
         JOIN bot_links l ON l.phone = c.phone
         WHERE o.status <> 'canceled'
           AND COALESCE((SELECT SUM(i.qty*i.price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount - o.paid > 0.5
         LIMIT 20`
      )
      .all() as { id: number; number: string; client_id: number; max_user_id: string; due: number }[];

    for (const d of debtors) {
      if (!claim("debt", d.id)) continue;
      const text =
        `Напоминаем о задолженности по наряду № ${d.number}: ${money(d.due)}. ` +
        `Оплатить можно в «${org}» или по кнопке ниже — перевод через СБП.${phone} Если оплата уже прошла — просто проигнорируйте сообщение.`;
      const res = await maxSendButtons(d.max_user_id, null, text, [...payButtons(d.due), ...buttonsFor(text)]);
      if (res.ok) {
        finish("debt", d.id, true);
        logMessage(d.max_user_id, text);
        result.sent++;
      } else if (isTransient(res.status)) {
        release("debt", d.id);
        result.failed++;
      } else {
        finish("debt", d.id, false, res.error || `HTTP ${res.status}`);
      }
    }
  }

  return result;
}

export type SavedRating = {
  orderId: number;
  orderNumber: string | null;
  clientId: number | null;
  clientName: string | null;
  phone: string | null;
  score: number;
};

/** Сохранить оценку клиента (ответ цифрой в MAX) и вернуть, к какому наряду она относится. */
export function saveRating(maxUserId: string, score: number): SavedRating | null {
  const pending = sqlite
    .prepare(
      `SELECT r.id, r.order_id, r.client_id, c.name AS client_name, c.phone, o.number AS order_number
       FROM ratings r
       JOIN clients c ON c.id = r.client_id
       JOIN bot_links l ON l.phone = c.phone
       LEFT JOIN orders o ON o.id = r.order_id
       WHERE l.max_user_id = ? AND r.score IS NULL
         AND r.created_at >= datetime('now','localtime','-7 day')
       ORDER BY r.id DESC LIMIT 1`
    )
    .get(maxUserId) as
    | {
        id: number;
        order_id: number | null;
        client_id: number | null;
        client_name: string | null;
        phone: string | null;
        order_number: string | null;
      }
    | undefined;
  if (!pending) return null;
  sqlite
    .prepare("UPDATE ratings SET score = ?, answered_at = datetime('now','localtime') WHERE id = ?")
    .run(score, pending.id);
  return {
    orderId: Number(pending.order_id) || 0,
    orderNumber: pending.order_number,
    clientId: pending.client_id,
    clientName: pending.client_name,
    phone: pending.phone,
    score,
  };
}

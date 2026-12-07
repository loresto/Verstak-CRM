/**
 * Мастер в MAX-боте: привязка профиля по коду с сайта, свои работы, зарплата
 * и расписание приёма. Все данные берутся из той же базы, что и CRM.
 */
import { sqlite } from "@/lib/db";
import { fmtTime, monthStart, todayISO } from "@/lib/date";
import { fmtPhone, money } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";

export type Staff = { id: number; name: string; role: string; payPercent: number };

export function staffByMaxId(maxId: string): Staff | undefined {
  return sqlite
    .prepare("SELECT id, name, role, pay_percent payPercent FROM users WHERE max_id = ? AND active = 1")
    .get(String(maxId)) as Staff | undefined;
}

const MAX_ATTEMPTS = 5;

function attemptsLeft(maxId: string): boolean {
  const row = sqlite
    .prepare(
      "SELECT COUNT(*) c FROM staff_link_attempts WHERE max_user_id = ? AND created_at >= datetime('now','localtime','-1 hour')"
    )
    .get(String(maxId)) as { c: number };
  return Number(row.c) < MAX_ATTEMPTS;
}

function noteAttempt(maxId: string) {
  sqlite.prepare("INSERT INTO staff_link_attempts (max_user_id) VALUES (?)").run(String(maxId));
}

type CodeRow = {
  code: string;
  user_id: number;
  expires_at: string;
  name: string;
  role: string;
  payPercent: number;
  expired: number;
};

function codeRow(code: string): CodeRow | undefined {
  return sqlite
    .prepare(
      `SELECT c.code, c.user_id, c.expires_at, u.name, u.role, u.pay_percent payPercent,
              (datetime('now','localtime') > c.expires_at) AS expired
       FROM staff_link_codes c JOIN users u ON u.id = c.user_id
       WHERE c.code = ?`
    )
    .get(code.trim().toUpperCase()) as CodeRow | undefined;
}

/** Почему нельзя привязать этот MAX к этому сотруднику (null — можно). */
function bindConflict(maxId: string, userId: number): string | null {
  const current = sqlite.prepare("SELECT id, name FROM users WHERE max_id = ?").get(String(maxId)) as
    | { id: number; name: string }
    | undefined;
  if (current && current.id !== userId) {
    return `Ваш MAX уже привязан к профилю «${current.name}». Чтобы перепривязать, администратор должен отвязать его в CRM: Настройки → Команда.`;
  }
  const target = sqlite.prepare("SELECT max_id, name FROM users WHERE id = ?").get(userId) as
    | { max_id: string | null; name: string }
    | undefined;
  if (target?.max_id && target.max_id !== String(maxId)) {
    return `Профиль «${target.name}» уже привязан к другому MAX-аккаунту. Администратор может отвязать его в CRM: Настройки → Команда.`;
  }
  return null;
}

/**
 * Первый шаг привязки: код проверяется и запоминается, но профиль ещё НЕ привязан.
 * Бот спросит «Это вы, Имя?» — только после «Да» запишется max_id.
 */
export function requestStaffBind(code: string, maxId: string): { ok: boolean; error?: string; staff?: Staff } {
  if (!attemptsLeft(maxId)) {
    return { ok: false, error: "Слишком много попыток ввода кода. Попробуйте через час или возьмите новый код." };
  }

  const row = codeRow(code);
  if (!row) {
    noteAttempt(maxId);
    return { ok: false, error: "Код не найден. Возьмите новый код в CRM: Настройки → Команда." };
  }
  if (Number(row.expired)) {
    noteAttempt(maxId);
    return { ok: false, error: "Код устарел. Возьмите новый код в CRM: Настройки → Команда." };
  }

  const conflict = bindConflict(maxId, row.user_id);
  if (conflict) return { ok: false, error: conflict };

  sqlite
    .prepare(
      `INSERT INTO staff_link_pending (max_user_id, code) VALUES (?,?)
       ON CONFLICT(max_user_id) DO UPDATE SET code = excluded.code, created_at = datetime('now','localtime')`
    )
    .run(String(maxId), row.code);

  return {
    ok: true,
    staff: { id: row.user_id, name: row.name, role: row.role, payPercent: Number(row.payPercent) || 0 },
  };
}

/** Второй шаг: человек подтвердил, что профиль его. */
export function confirmStaffBind(maxId: string): { ok: boolean; error?: string; staff?: Staff } {
  const pending = sqlite
    .prepare("SELECT code FROM staff_link_pending WHERE max_user_id = ?")
    .get(String(maxId)) as { code: string } | undefined;
  if (!pending) return { ok: false, error: "Нет кода для подтверждения — начните заново со ссылки или кода." };

  const row = codeRow(pending.code);
  if (!row || Number(row.expired)) {
    sqlite.prepare("DELETE FROM staff_link_pending WHERE max_user_id = ?").run(String(maxId));
    return { ok: false, error: "Код устарел. Возьмите новый код в CRM: Настройки → Команда." };
  }

  const conflict = bindConflict(maxId, row.user_id);
  if (conflict) return { ok: false, error: conflict };

  sqlite.prepare("UPDATE users SET max_id = ? WHERE id = ?").run(String(maxId), row.user_id);
  sqlite.prepare("DELETE FROM staff_link_codes WHERE user_id = ?").run(row.user_id);
  sqlite.prepare("DELETE FROM staff_link_pending WHERE max_user_id = ?").run(String(maxId));
  sqlite.prepare("DELETE FROM staff_link_attempts WHERE max_user_id = ?").run(String(maxId));

  return {
    ok: true,
    staff: { id: row.user_id, name: row.name, role: row.role, payPercent: Number(row.payPercent) || 0 },
  };
}

export function cancelStaffBind(maxId: string) {
  sqlite.prepare("DELETE FROM staff_link_pending WHERE max_user_id = ?").run(String(maxId));
}

export function pendingStaff(maxId: string): Staff | undefined {
  const pending = sqlite
    .prepare("SELECT code FROM staff_link_pending WHERE max_user_id = ?")
    .get(String(maxId)) as { code: string } | undefined;
  if (!pending) return undefined;
  const row = codeRow(pending.code);
  return row ? { id: row.user_id, name: row.name, role: row.role, payPercent: Number(row.payPercent) || 0 } : undefined;
}

export function unbindStaff(maxId: string): string | null {
  const user = sqlite.prepare("SELECT id, name FROM users WHERE max_id = ?").get(String(maxId)) as
    | { id: number; name: string }
    | undefined;
  if (!user) return null;
  sqlite.prepare("UPDATE users SET max_id = NULL WHERE id = ?").run(user.id);
  return user.name;
}

type OrderRow = { id: number; number: string; status: string; client: string | null; plate: string | null };
type ItemRow = { id: number; order_id: number; name: string; kind: string; done: number };

const STATUS: Record<string, string> = {
  new: "новый",
  in_progress: "в работе",
  waiting: "ждёт запчасти",
  ready: "готов к выдаче",
};

/** «Мои работы»: активные наряды мастера с кнопками отметки по позициям. */
export function masterWorks(staffId: number, note?: string): { text: string; rows: MaxButton[][] } {
  const orders = sqlite
    .prepare(
      `SELECT o.id, o.number, o.status, c.name client, v.plate
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id LEFT JOIN vehicles v ON v.id = o.vehicle_id
       WHERE o.master_id = ? AND o.status IN ('new','in_progress','waiting','ready')
       ORDER BY o.id DESC LIMIT 4`
    )
    .all(staffId) as OrderRow[];

  if (!orders.length) {
    return {
      text: [note, "Активных нарядов нет — можно отдохнуть."].filter(Boolean).join("\n\n"),
      rows: [],
    };
  }

  const items = sqlite
    .prepare(
      `SELECT id, order_id, name, kind, done FROM order_items
       WHERE order_id IN (${orders.map(() => "?").join(",")})
       ORDER BY order_id DESC, sort, id`
    )
    .all(...orders.map((o) => o.id)) as ItemRow[];

  const lines: string[] = [];
  const rows: MaxButton[][] = [];
  // По два пункта в ряд: на телефоне так меньше листать, а весь наряд виден сразу.
  let freeButtons = 6;

  for (const o of orders) {
    const list = items.filter((i) => i.order_id === o.id);
    const done = list.filter((i) => i.done).length;
    lines.push(
      `№ ${o.number} · ${STATUS[o.status] || o.status} · ${o.client || "клиент"}${o.plate ? `, ${o.plate}` : ""} — ${done}/${list.length}`
    );
    const itemButtons: MaxButton[] = [];
    for (const i of list) {
      lines.push(`  ${i.done ? "✓" : "○"} ${i.name}${i.kind === "part" ? " (запчасть)" : ""}`);
      if (freeButtons > 0) {
        const label = `${i.done ? "↩️" : "✓"} ${i.name}`.slice(0, 28);
        itemButtons.push({ type: "callback", text: label, payload: `work:item:${i.id}` });
        freeButtons -= 1;
      }
    }
    for (let k = 0; k < itemButtons.length; k += 2) rows.push(itemButtons.slice(k, k + 2));
    // Одной кнопкой закрыть весь наряд — не заходя в CRM.
    if (done < list.length) {
      rows.push([{ type: "callback", text: `✅ Всё готово · № ${o.number}`, payload: `work:all:${o.id}` }]);
    }
    lines.push("");
  }

  if (note) lines.unshift(note, "");
  // MAX режет клавиатуру после 12 рядов: лишние пункты не теряем молча —
  // говорим, что остальное есть в CRM. «Обновить» оставляем всегда.
  if (rows.length > 11) {
    rows.splice(10);
    lines.push("(часть работ не влезла в кнопки — откройте «Выполнение работ» в CRM)");
  }
  rows.push([{ type: "callback", text: "🔄 Обновить", payload: "cmd:мои работы" }]);

  return {
    text: ["🧰 Мои работы", "", ...lines].join("\n").trim(),
    rows,
  };
}

/** «Моя зарплата»: только работы, процент фиксируется на момент отметки. */
export function masterSalary(staffId: number): string {
  const from = monthStart();

  const row = sqlite
    .prepare(
      `SELECT COUNT(*) works,
              COALESCE(SUM(i.qty * i.price * COALESCE(i.done_percent, u.pay_percent, 0) / 100.0), 0) amount,
              COALESCE(SUM(i.qty * i.price), 0) total
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN users u ON u.id = o.master_id
       WHERE o.master_id = ? AND i.kind = 'service' AND i.done = 1
         AND date(i.done_at) >= ?`
    )
    .get(staffId, from) as { works: number; amount: number; total: number };

  const user = sqlite.prepare("SELECT pay_percent v FROM users WHERE id = ?").get(staffId) as { v: number } | undefined;
  const NOM = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
  const month = `${NOM[Number(from.slice(5, 7)) - 1] || ""} ${from.slice(0, 4)}`.trim();

  if (!row.works) {
    return `💰 Зарплата · ${month}: пока нет отмеченных работ.\nПроцент: ${Number(user?.v) || 0}%. Как только отмечаете работы, сумма появляется здесь.`;
  }

  return [
    `💰 Зарплата · ${month}`,
    "",
    `Начислено: ${money(row.amount)}`,
    `Работ отмечено: ${row.works} на сумму ${money(row.total)}`,
    `Ваш процент: ${Number(user?.v) || 0}%`,
    "",
    salaryStatus(staffId, from.slice(0, 7)),
    "Запчасти не оплачиваются — процент только за работы.",
  ].join("\n");
}

/** Статус утверждения и выплаты за месяц — важно мастеру. */
function salaryStatus(staffId: number, period: string): string {
  const row = sqlite
    .prepare("SELECT status, approved_at, paid_at FROM payrolls WHERE master_id = ? AND period = ?")
    .get(staffId, period) as { status: string; approved_at: string | null; paid_at: string | null } | undefined;
  if (!row) return "Статус: ждёт утверждения администратором.";
  if (row.status === "approved") return `Статус: утверждено${row.approved_at ? ` ${row.approved_at.slice(0, 10)}` : ""}, ждёт выплаты.`;
  if (row.status === "paid") return `Статус: выплачено${row.paid_at ? ` ${row.paid_at.slice(0, 10)}` : ""}.`;
  return "Статус: начислено.";
}

/** «Мои записи»: приём на сегодня и завтра по этому мастеру. */
export function masterBookings(staffId: number): string {
  const rows = sqlite
    .prepare(
      `SELECT b.start_at, b.post, b.status, c.name client, c.phone, s.name service
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
       LEFT JOIN services s ON s.id = b.service_id
       WHERE b.master_id = ? AND b.status <> 'canceled'
         AND date(b.start_at) IN (date('now','localtime'), date('now','localtime','+1 day'))
       ORDER BY b.start_at`
    )
    .all(staffId) as {
    start_at: string;
    post: number;
    status: string;
    client: string | null;
    phone: string | null;
    service: string | null;
  }[];

  if (!rows.length) return "📅 На сегодня и завтра записей к вам нет.";

  const today = todayISO();
  const lines = rows.map((r) => {
    const day = r.start_at.slice(0, 10) === today ? "сегодня" : "завтра";
    return `${fmtTime(r.start_at)} (${day}) · пост ${r.post} · ${r.client || "клиент"}${r.phone ? ` (${fmtPhone(r.phone)})` : ""} — ${r.service || "ремонт"}`;
  });

  return [`📅 Мои записи (${rows.length}):`, "", ...lines].join("\n");
}

/** Подпись количества работ на сегодня — для приветствия мастера. */
export function masterTodayCount(staffId: number): number {
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) c FROM bookings WHERE master_id = ? AND status <> 'canceled'
       AND date(start_at) = date('now','localtime')`
    )
    .get(staffId) as { c: number };
  return Number(row.c) || 0;
}

export function masterGreeting(staff: Staff): string {
  const today = masterTodayCount(staff.id);
  return [
    `Здравствуйте, ${staff.name.split(" ")[0]}! MAX привязан к вашему профилю мастера.`,
    today ? `На сегодня у вас ${today} ${today === 1 ? "запись" : today < 5 ? "записи" : "записей"}.` : "На сегодня записей нет.",
    "В «📆 Мой день» — записи, приём машины и статусы нарядов. Отмечайте работы кнопками: администратор увидит прогресс, зарплата посчитается автоматически.",
  ].join("\n");
}


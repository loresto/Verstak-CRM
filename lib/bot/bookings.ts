/**
 * Кабинет клиента в MAX: свои записи — посмотреть, отменить, перенести.
 *
 * Работает без ИИ: короткие команды («мои записи», «отмена 1», «перенос»)
 * и состояния диалога в таблице bot_state (выбор записи → подтверждение →
 * действие). Модуль читает и бот (процесс вне Next), поэтому без
 * `server-only` и без импорта lib/slots (он с директивой) — слоты
 * считаем здесь тем же алгоритмом, что и в lib/slots.ts.
 */
import { sqlite } from "@/lib/db";
import { readSettings } from "@/lib/settings";
import { notifyAdminMax } from "@/lib/notify";
import { logAction } from "@/lib/audit";
import { addDays, fmtDate, fmtTime, isoDate, minutesOf } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import type { MaxButton } from "@/lib/max";
import { notifyMasterBooking } from "@/lib/bot/booking-notify";
import { alertLateCancel } from "@/lib/bot/alerts";

type Client = { id: number; name: string; phone: string };

type Upcoming = {
  id: number;
  start_at: string;
  duration: number;
  status: string;
  post: number;
  service: string | null;
  master: string | null;
};

type Slot = { date: string; time: string; post: number };

type State = {
  action: "pick_cancel" | "pick_move" | "cancel" | "move";
  booking_id: number;
  payload: string;
};

/** Посты, как в lib/slots.ts (там POSTS = [1, 2]). */
const POSTS = [1, 2];
/** Через сколько минут забываем незавершённый диалог. */
const STATE_TTL = 30;

const STATUS_LABELS: Record<string, string> = {
  new: "новая",
  confirmed: "подтверждена",
};

// ── Состояние диалога ────────────────────────────────────────────────────────

function getState(userId: string): State | null {
  const row = sqlite
    .prepare(
      `SELECT action, booking_id, payload FROM bot_state
       WHERE max_user_id = ?
         AND datetime(created_at) >= datetime('now','localtime', ?)`
    )
    .get(userId, `-${STATE_TTL} minutes`) as State | undefined;
  return row ?? null;
}

function setState(userId: string, action: State["action"], bookingId: number, payload = "") {
  sqlite
    .prepare(
      `INSERT INTO bot_state (max_user_id, action, booking_id, payload, created_at)
       VALUES (?,?,?,?,datetime('now','localtime'))
       ON CONFLICT(max_user_id) DO UPDATE SET action = excluded.action,
         booking_id = excluded.booking_id, payload = excluded.payload,
         created_at = excluded.created_at`
    )
    .run(userId, action, bookingId, payload);
}

function clearState(userId: string) {
  sqlite.prepare("DELETE FROM bot_state WHERE max_user_id = ?").run(userId);
}

// ── Данные ───────────────────────────────────────────────────────────────────

function upcoming(clientId: number): Upcoming[] {
  return sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.status, b.post,
              s.name AS service, u.name AS master
       FROM bookings b
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE b.client_id = ?
         AND b.start_at >= datetime('now','localtime')
         AND b.status NOT IN ('canceled','done','no_show')
       ORDER BY b.start_at LIMIT 5`
    )
    .all(clientId) as Upcoming[];
}

function itemText(b: Upcoming): string {
  const st = STATUS_LABELS[b.status] ?? "";
  return `${fmtDate(b.start_at)}, ${fmtTime(b.start_at)} — ${b.service || "ремонт"}, пост ${b.post}${
    b.master ? `, мастер ${b.master}` : ""
  }${st ? ` (${st})` : ""}`;
}

function listText(list: Upcoming[]): string {
  return list.map((b, i) => `${i + 1}) ${itemText(b)}`).join("\n");
}

function parseTime(value: string, fallback: number) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!m) return fallback;
  return Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]));
}

function overlaps(aStart: number, aDur: number, bStart: number, bDur: number) {
  return aStart < bStart + bDur && aStart + aDur > bStart;
}

/** Свободные окна для переноса: часы работы, свободный пост, без прошедших. */
function freeSlots(duration: number, limit: number): Slot[] {
  const s = readSettings(["work_start", "work_end", "slot_min"]);
  const step = Math.min(60, Math.max(5, Number(s.slot_min) || 30));
  const workStart = parseTime(s.work_start, 9 * 60);
  const workEnd = parseTime(s.work_end, 20 * 60);
  const now = new Date();
  const todayIso = isoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const out: Slot[] = [];

  for (let d = 0; d < 10 && out.length < limit; d++) {
    const date = isoDate(addDays(now, d));
    const busy = sqlite
      .prepare(
        `SELECT start_at, duration, post FROM bookings
         WHERE start_at >= ? AND start_at < ? AND status NOT IN ('canceled')`
      )
      .all(`${date}T00:00`, `${date}T23:59`) as { start_at: string; duration: number; post: number }[];
    const earliest = date === todayIso ? Math.max(workStart, nowMinutes + 15) : workStart;

    for (let m = workStart; m + duration <= workEnd && out.length < limit; m += step) {
      if (m < earliest) continue;
      const post = POSTS.find(
        (p) => !busy.some((b) => b.post === p && overlaps(m, duration, minutesOf(b.start_at), b.duration))
      );
      if (post) {
        out.push({
          date,
          time: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
          post,
        });
      }
    }
  }
  return out;
}

function slotsText(slots: Slot[]): string {
  return slots
    .map((s, i) => `${i + 1}) ${fmtDate(s.date)}, ${s.time} (пост ${s.post})`)
    .join("\n");
}

/** Номер из сообщения: только если сообщение — одно число («1», «2.)»). */
function strictIndex(text: string): number | null {
  const m = /^(\d{1,2})\s*[.)]?$/.exec(text.trim());
  return m ? Number(m[1]) : null;
}

/** Номер внутри фразы («отмена 2»). */
function looseIndex(text: string): number | null {
  const m = text.match(/\b(\d{1,2})\b/);
  return m ? Number(m[1]) : null;
}

function isYes(text: string) {
  // \b в JS считает только латиницу, поэтому граница слова — через (?![а-яё]).
  return /^(да|ага|ок|окей|хорошо|конечно|подтверждаю|давай|отменяй)(?![а-яё])/i.test(text.trim());
}

function isNo(text: string) {
  return /^(нет|не(?![а-яё])|оставь|отбой)/i.test(text.trim());
}

// ── Действия ─────────────────────────────────────────────────────────────────

function performCancel(client: Client, b: Upcoming): string {
  const r = sqlite
    .prepare(
      `UPDATE bookings SET status = 'canceled'
       WHERE id = ? AND client_id = ? AND status NOT IN ('canceled','done','no_show')`
    )
    .run(b.id, client.id);
  if (!r.changes) return "Эту запись уже закрыли или отменили. Позвоните нам — уточним.";

  logAction(null, "booking.cancel_client", "booking", b.id, {
    client: client.name,
    start_at: b.start_at,
  });
  void notifyAdminMax(
    `Клиент отменил запись в MAX: ${client.name} · ${fmtPhone(client.phone)}\n${itemText(b)}`
  );
  void notifyMasterBooking(b.id, "canceled");
  void alertLateCancel(b.id, "кабинет MAX");
  return `Запись отменена: ${itemText(b)}.\nЕсли передумаете — напишите «записаться», подберём время.`;
}

function performMove(client: Client, b: Upcoming, slot: Slot): string {
  const startAt = `${slot.date}T${slot.time}`;
  const old = `${fmtDate(b.start_at)}, ${fmtTime(b.start_at)}`;

  // Окно могли занять, пока клиент выбирал — проверяем по посту и мастеру.
  const clash = sqlite
    .prepare(
      `SELECT id FROM bookings
       WHERE id != ? AND status NOT IN ('canceled')
         AND (post = ? OR master_id = (SELECT master_id FROM bookings WHERE id = ?))
         AND datetime(replace(start_at,'T',' ')) < datetime(replace(?,'T',' '), '+' || ? || ' minutes')
         AND datetime(replace(start_at,'T',' '), '+' || duration || ' minutes') > datetime(replace(?,'T',' '))
       LIMIT 1`
    )
    .get(b.id, slot.post, b.id, startAt, b.duration, startAt) as { id: number } | undefined;
  if (clash) {
    const fresh = freeSlots(b.duration, 6);
    if (fresh.length) {
      return `Это время уже заняли. Вот свободные окна сейчас:\n${slotsText(fresh)}\n\nОтветьте номером окна.`;
    }
    return "Свободных окон пока нет — позвоните, подберём время вручную.";
  }

  const r = sqlite
    .prepare(
      `UPDATE bookings SET start_at = ?
       WHERE id = ? AND client_id = ? AND status NOT IN ('canceled','done','no_show')`
    )
    .run(startAt, b.id, client.id);
  if (!r.changes) return "Запись уже закрыли. Позвоните нам — уточним.";

  logAction(null, "booking.move_client", "booking", b.id, {
    client: client.name,
    from: b.start_at,
    to: startAt,
  });
  void notifyAdminMax(
    `Клиент перенёс запись в MAX: ${client.name} · ${fmtPhone(client.phone)}\nБыло: ${old}\nСтало: ${fmtDate(startAt)}, ${fmtTime(startAt)} (пост ${slot.post})`
  );
  void notifyMasterBooking(b.id, "moved", `Было: ${old}`);
  return `Запись перенесена: было ${old}, стало ${fmtDate(startAt)}, ${fmtTime(startAt)} (пост ${slot.post}).\nЖдём вас вовремя — если планы изменятся, напишите здесь.`;
}

// ── Шаги диалога ─────────────────────────────────────────────────────────────

function pickFlow(userId: string, client: Client, st: State, text: string): string | null {
  const n = strictIndex(text);
  if (n === null) return null; // не число — даём отвечать ИИ, состояние живёт дальше

  const list = upcoming(client.id);
  const b = list[n - 1];
  if (!b) return `Записи с номером ${n} нет. Актуальный список:\n${listText(list)}`;

  if (st.action === "pick_cancel") {
    setState(userId, "cancel", b.id);
    return `Отменить запись?\n${itemText(b)}\n\nОтветьте «да» или «нет».`;
  }

  const slots = freeSlots(b.duration, 6);
  if (!slots.length) return "В ближайшие дни свободных окон нет — позвоните, подберём время.";
  setState(userId, "move", b.id, JSON.stringify(slots));
  return `Куда перенести запись?\n${itemText(b)}\n\nСвободные окна:\n${slotsText(slots)}\n\nОтветьте номером окна (например, 2) или «нет», чтобы оставить как есть.`;
}

async function continueFlow(
  userId: string,
  client: Client | null,
  st: State,
  text: string
): Promise<string | null> {
  if (!client) {
    clearState(userId);
    return "Чтобы я нашёл ваши записи, пришлите номер телефона.";
  }

  if (st.action === "pick_cancel" || st.action === "pick_move") {
    return pickFlow(userId, client, st, text);
  }

  const b = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.status, b.post,
              s.name AS service, u.name AS master
       FROM bookings b
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE b.id = ? AND b.client_id = ?`
    )
    .get(st.booking_id, client.id) as Upcoming | undefined;
  if (!b || b.status === "canceled" || b.status === "done") {
    clearState(userId);
    return "Эта запись уже закрыта или отменена. Напишите «мои записи» — покажу актуальные.";
  }

  if (st.action === "cancel") {
    if (isYes(text)) {
      clearState(userId);
      return performCancel(client, b);
    }
    if (isNo(text)) {
      clearState(userId);
      return "Хорошо, запись остаётся.";
    }
    return null; // не «да» и не «нет» — пускаем дальше, состояние не трогаем
  }

  // st.action === "move"
  if (isNo(text)) {
    clearState(userId);
    return "Хорошо, время не меняем.";
  }
  const n = strictIndex(text);
  if (n === null) return null;
  let slots: Slot[] = [];
  try {
    slots = JSON.parse(st.payload) as Slot[];
  } catch {
    slots = [];
  }
  const slot = slots[n - 1];
  if (!slot) {
    return slots.length
      ? `Окон с номером ${n} нет. Выберите из списка:\n${slotsText(slots)}`
      : "Список окон устарел — напишите «перенос» ещё раз.";
  }
  clearState(userId);
  return performMove(client, b, slot);
}

/**
 * Кнопки под записью: подтвердить приезд, перенести или отменить.
 * Payload `conf:` разбирает core.ts — клиенту не нужно печатать «да»/«нет»
 * и ждать, пока бот спросит.
 */
export function bookingActionRows(bookingId: number): MaxButton[][] {
  return [
    [
      { type: "callback", text: "✅ Приеду", payload: `conf:${bookingId}:y` },
      { type: "callback", text: "🔁 Перенести", payload: `conf:${bookingId}:m` },
    ],
    [{ type: "callback", text: "❌ Отменить", payload: `conf:${bookingId}:n` }],
  ];
}

/** Кнопки к списку «мои записи»: цифра в кнопке — номер записи в списке. */
export function upcomingActionRows(client: Client): MaxButton[][] {
  return upcoming(client.id)
    .slice(0, 4)
    .map((b, i) => [
      { type: "callback" as const, text: `✅ ${i + 1}`, payload: `conf:${b.id}:y` },
      { type: "callback" as const, text: `🔁 ${i + 1}`, payload: `conf:${b.id}:m` },
      { type: "callback" as const, text: `❌ ${i + 1}`, payload: `conf:${b.id}:n` },
    ]);
}

/**
 * «Перенести» из напоминания или списка записей: сразу показываем свободные
 * окна и ждём номер окна — без печати дат и без промежуточных вопросов.
 */
export function startMoveFromButton(userId: string, bookingId: number): string {
  const b = sqlite
    .prepare(
      `SELECT b.id, b.start_at, b.duration, b.status, b.post,
              s.name AS service, u.name AS master
       FROM bot_links l
       JOIN clients c ON c.phone = l.phone
       JOIN bookings b ON b.client_id = c.id
       LEFT JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.master_id
       WHERE l.max_user_id = ? AND b.id = ?`
    )
    .get(userId, bookingId) as Upcoming | undefined;
  if (!b || b.status === "canceled" || b.status === "done") {
    clearState(userId);
    return "Эта запись уже неактуальна. Напишите «мои записи» — покажу актуальные.";
  }

  const slots = freeSlots(b.duration, 6);
  if (!slots.length) {
    clearState(userId);
    return "В ближайшие дни свободных окон нет — позвоните, подберём время вручную.";
  }
  setState(userId, "move", b.id, JSON.stringify(slots));
  return `Куда перенести запись?\n${itemText(b)}\n\nСвободные окна:\n${slotsText(slots)}\n\nОтветьте номером окна (например, 2) или «нет», чтобы оставить как есть.`;
}

// ── Команды ──────────────────────────────────────────────────────────────────

function noClientReply(): string {
  return "Чтобы я нашёл ваши записи, пришлите номер телефона — так я найду вашу карточку.";
}

function listReply(client: Client): string {
  const list = upcoming(client.id);
  if (!list.length) {
    return "Записей на будущее нет. Хочу записаться — напишите «записаться», подберём время.";
  }
  return (
    `Ваши записи:\n${listText(list)}\n\n` +
    "Кнопки под сообщением: ✅ приеду, 🔁 перенести, ❌ отменить — цифра в кнопке = номер записи.\n" +
    "Можно и словами: «отмена 1», «перенос 1»."
  );
}

function cabinetReply(client: Client): string {
  const list = upcoming(client.id);
  const cars = sqlite
    .prepare("SELECT plate, make, model FROM vehicles WHERE client_id = ?")
    .all(client.id) as { plate: string; make: string | null; model: string | null }[];
  const orders = sqlite
    .prepare(
      `SELECT o.number, o.status,
              COALESCE((SELECT SUM(qty*price) FROM order_items i WHERE i.order_id=o.id),0) - o.discount AS total,
              o.paid
       FROM orders o WHERE o.client_id = ? ORDER BY o.id DESC LIMIT 3`
    )
    .all(client.id) as { number: string; status: string; total: number; paid: number }[];
  const debt = orders.reduce((sum, o) => sum + Math.max(0, o.total - o.paid), 0);

  const lines = [
    `${client.name} · ${fmtPhone(client.phone)}`,
    cars.length
      ? "Машины: " + cars.map((c) => `${c.plate} ${[c.make, c.model].filter(Boolean).join(" ")}`.trim()).join("; ")
      : "Машины не указаны.",
    list.length ? `Записи:\n${listText(list)}` : "Записей на будущее нет.",
    orders.length
      ? "Наряды: " + orders.map((o) => `№${o.number} — ${money(o.total)}, оплачено ${money(o.paid)}`).join("; ")
      : "Нарядов пока нет.",
    debt > 0 ? `К оплате: ${money(debt)} — можно на месте.` : "Долга нет.",
    "",
    "Команды: «мои записи», «отмена 1», «перенос 1», «записаться».",
  ];
  return lines.join("\n");
}

function money(v: number) {
  return `${Math.round(v).toLocaleString("ru-RU")} ₽`;
}

// ── Вход ─────────────────────────────────────────────────────────────────────

/**
 * Обрабатывает сообщение клиента о своей записи.
 * Возвращает текст ответа или null, если сообщение не про записи
 * (тогда его разбирает статус-хендлер или ИИ в core.ts).
 */
export async function bookingFlow(opts: {
  client: Client | null;
  userId: string;
  text: string;
}): Promise<string | null> {
  const { client, userId, text } = opts;
  const lower = text.toLowerCase();

  // Открытый диалог (выбор записи, подтверждение, выбор окна) — приоритет.
  const st = getState(userId);
  if (st) {
    const answer = await continueFlow(userId, client, st, text);
    if (answer !== null) return answer;
  }

  const wantsCancel = /отмен/.test(lower);
  const wantsMove = /(перенест|перенос|другое\s+время|сменить\s+время|подвин)/.test(lower);
  const wantsList = /(мои\s+записи|покажи\s+записи|когда\s+я\s+записан|все\s+мои\s+записи|список\s+записей)/.test(lower);
  const wantsCabinet = /(кабинет|мои\s+данные|что\s+у\s+меня|моя\s+карточка)/.test(lower);

  if (!wantsCancel && !wantsMove && !wantsList && !wantsCabinet) return null;
  if (!client) return noClientReply();

  if (wantsCancel) {
    const list = upcoming(client.id);
    if (!list.length) return "Записей на будущее нет — отменять нечего.";
    const n = looseIndex(text);
    const b = n ? list[n - 1] : list.length === 1 ? list[0] : undefined;
    if (b) {
      setState(userId, "cancel", b.id);
      return `Отменить запись?\n${itemText(b)}\n\nОтветьте «да» или «нет».`;
    }
    setState(userId, "pick_cancel", 0);
    return `Ваши записи:\n${listText(list)}\n\nНапишите номер записи, которую отменить (например, 1).`;
  }

  if (wantsMove) {
    const list = upcoming(client.id);
    if (!list.length) return "Записей на будущее нет — переносить нечего.";
    const n = looseIndex(text);
    const b = n ? list[n - 1] : list.length === 1 ? list[0] : undefined;
    if (b) {
      const slots = freeSlots(b.duration, 6);
      if (!slots.length) return "В ближайшие дни свободных окон нет — позвоните, подберём время.";
      setState(userId, "move", b.id, JSON.stringify(slots));
      return `Куда перенести запись?\n${itemText(b)}\n\nСвободные окна:\n${slotsText(slots)}\n\nОтветьте номером окна (например, 2) или «нет», чтобы оставить как есть.`;
    }
    setState(userId, "pick_move", 0);
    return `Ваши записи:\n${listText(list)}\n\nНапишите номер записи, которую перенести (например, 1).`;
  }

  if (wantsList) return listReply(client);
  return cabinetReply(client);
}